// What each event does, what order effects apply in, and what cannot happen.

import type * as Core from "../core/core.ts";
import type {
  Event, EventOf, Face, Facts, Fow, Game, Id, Player, Program, Rulebook, Side, State, Static,
} from "./types.ts";
import { other, playerOf } from "./types.ts";

export const isResonator = (f: Side): boolean => f.types.includes("Resonator");
export const isJRuler = (f: Side): boolean => f.types.includes("J-Ruler");
export const isJResonator = (f: Side): boolean => isResonator(f) || isJRuler(f);
export const isChant = (f: Side): boolean => f.types.includes("Chant");
export const totalCost = (f: Side): number =>
  f.cost ? f.cost.colours.length + f.cost.generic : 0;
export const has = (f: Face, keyword: string): boolean =>
  f.abilities.some((a) => a.kind === "keyword" && a.name === keyword);

/** Whether a player's Solo Mode text counts [1308]: one ruler or J-ruler at most. */
export const isSolo = (g: Game, player: Player): boolean =>
  [...g.all("ruler"), ...g.all("field")].filter((id) => {
    const { types } = g.face(id);
    return g.thing(id)!.controller === player && !types.includes("Arcana") &&
      (types.includes("Ruler") || types.includes("J-Ruler"));
  }).length <= 1;

/** A card and what it does. `program` is missing only if the card has no text. */
export interface Entry {
  readonly facts: Facts;
  readonly program?: Program;
}
export type Library = ReadonlyMap<string, Entry>;

type Writer = Core.Writer<Fow>;

const NOTHING: Face = {
  name: "", types: [], races: [], attributes: [], cost: null, atk: null, def: null, abilities: [],
};

/** [909.3], in order. */
const LAYERS = ["grant", "kind", "abilities", "other", "adjust", "counters", "dependent"];

const counters: Static = {
  kind: "static",
  layer: "counters",
  affects: (s, id, face) => face.atk !== null && bonus(s.g, id) !== 0,
  change: (s, face, id) => ({
    ...face,
    atk: face.atk! + bonus(s.g, id),
    def: face.def === null ? null : face.def + bonus(s.g, id),
  }),
};
const bonus = (g: Game, id: Id): number => {
  const c = g.known(id).state.counters ?? {};
  return 100 * ((c["+100/+100"] ?? 0) - (c["-100/-100"] ?? 0));
};

/** Damage is edited in this order, after the source's side has raised it [910]. */
const DAMAGE = ["prevent", "redirect", "convert", "limit", "nullify"];

/** What a ruler keeps when it goes to the field or back: it is still the same card [302.3, 1022.2]. */
function kept({ zone, state: { rested, counters } }: { zone: string; state: State }, to: string): State {
  if (!(zone === "ruler" && to === "field") && !(zone === "field" && to === "ruler")) return {};
  return { ...(rested === undefined ? {} : { rested }), ...(counters ? { counters } : {}) };
}

/** The state a card starts with where it arrives. */
function arriving(g: Game, e: EventOf<"move">): State {
  const same = kept(g.thing(e.id)!, e.to);
  if (e.to !== "field" && e.to !== "stones") return { ...same, ...e.state };
  const state: State = { rested: false, damage: 0, arrived: g.table.turn, ...same, ...e.state };
  const { abilities } = g.rulebook.base({ ...g.thing(e.id)!, state });
  return abilities.reduce((s, a) => (a.kind === "enters" ? a.change(s) : s), state);
}

/** Everything that puts a card in its owner's graveyard, however it is said. */
const toGraveyard = (_: Game, e: { id: Id }): Event[] => [
  { type: "move", id: e.id, to: "graveyard" },
];

export function rulebook(library: Library): Rulebook {
  const faces = new Map<string, Face>();
  const faceOf = (card: string, side: 0 | 1): Face => {
    const key = `${side}${card}`;
    const known = faces.get(key);
    if (known) return known;
    const entry = library.get(card);
    if (!entry) throw new Error(`no such card: ${card}`);
    const printed = side ? entry.facts.back : entry.facts.front;
    if (!printed) throw new Error(`${card} has no other side`);
    const face = { ...printed, abilities: entry.program?.[side ? "back" : "front"] ?? [] };
    faces.set(key, face);
    return face;
  };

  return {
    layers: LAYERS,
    always: [counters],
    base: (thing) => {
      if (thing.state.made) return thing.state.made;
      if (!thing.card) return NOTHING;
      const face = faceOf(thing.card, thing.state.side ?? 0);
      return thing.state.token ? { ...face, cost: { colours: [], generic: 0, x: 0 } } : face;
    },
    reached: (zone) => !["deck", "stone deck", "removed", "nowhere", "outside"].includes(zone),
    works: (thing, ability) => {
      const zones = "zones" in ability ? ability.zones : undefined;
      return (zones ?? ["field", "stones"]).includes(thing.zone);
    },

    impossible: (g, e) => {
      switch (e.type) {
        case "move":
        case "banish":
        case "discard":
        case "cancel":
        case "recover":
          return !g.thing(e.id);
        case "rest":
          return !g.thing(e.id) || g.thing(e.id)!.state.rested === true;
        case "destroy":
          return g.thing(e.id)?.zone !== "field";
        case "counters":
          return !g.thing(e.id) || e.change === 0;
        case "control": {
          const thing = g.thing(e.id);
          // Nobody can take a J-ruler [1051.1b].
          if (!thing || isJRuler(g.face(e.id))) return true;
          return thing.controller === e.player && !thing.state.claims;
        }
        case "damage": {
          if (e.amount <= 0) return true;
          if (playerOf(e.target) !== null) return false;
          const thing = g.thing(e.target as Id);
          return !thing || thing.zone !== "field" || g.face(thing.id).def === null; // [1007.4]
        }
        default:
          return false;
      }
    },

    // The source's side raises damage first, then the affected side edits in a
    // fixed order. Otherwise the affected player chooses.
    *pick(g, e, edits) {
      let open = edits;
      if (e.type === "damage") {
        const raises = edits.filter((f) => f.ability.rank === "increase");
        const rank = DAMAGE.find((r) => edits.some((f) => f.ability.rank === r));
        if (raises.length) open = raises;
        else if (rank) open = edits.filter((f) => f.ability.rank === rank);
      }
      if (open.length === 1) return open[0]!;
      const player =
        e.type === "damage" && open[0]!.ability.rank === "increase"
          ? g.known(e.source).controller
          : affected(g, e);
      const options = open.map((f) => ({
        kind: "effect", label: g.face(f.scope.self).name, data: { id: f.scope.self },
      }));
      const [chosen] = yield { player, kind: "which effect first", options, least: 1, most: 1 };
      return open[chosen!]!;
    },

    events: {
      setup: {
        commit: (w, e) => {
          for (const player of [0, 1] as const) {
            const deck = e.decks[player]!;
            for (const name of deck.rulers) w.create(name, player, "ruler", { side: 0 });
            for (const name of deck.main) w.create(name, player, "deck", {});
            for (const name of deck.stones) w.create(name, player, "stone deck", {});
            for (const name of deck.outside ?? []) w.create(name, player, "outside", {});
            if (e.shuffle) {
              w.shuffle("deck", player);
              w.shuffle("stone deck", player);
            }
          }
          if (e.shuffle) w.table({ active: w.random(2) as 0 | 1 });
        },
      },
      phase: { commit: (w, e) => w.table({ phase: e.name }) },
      turn: {
        commit: (w, _, g) => {
          const { turn, active } = g.table;
          const next = turn === 0 ? active : other(active);
          w.table({ turn: turn + 1, active: next, spent: [] });
        },
      },
      move: {
        commit: (w, e, g) => {
          const thing = g.thing(e.id)!;
          const state = arriving(g, e);
          const how = {
            controller: e.as ?? thing.owner,
            ...(e.at ? { at: e.at } : {}),
          };
          const now = w.move(e.id, e.to, state, how);
          if (thing.zone === "field") {
            for (const id of g.all("field")) {
              const claims = g.thing(id)!.state.claims;
              if (claims?.some((c) => c.by === e.id)) claim(w, g, id, claims.filter((c) => c.by !== e.id));
            }
          }
          if (state.astral) {
            const names: [readonly string[], readonly string[]] = [...g.table.astral];
            names[thing.owner] = [...names[thing.owner], g.rulebook.base(g.thing(now)!).name];
            w.table({ astral: names });
          }
          if (thing.state.token && thing.zone !== "nowhere") w.remove(now); // [1303.5]
          return { ...e, now };
        },
      },
      draw: {
        split: (g, e) => {
          const top = g.zone("deck", e.player).at(-1);
          if (top !== undefined) return [{ type: "move", id: top, to: "hand" }];
          // Only a player's own draw phase makes an empty deck fatal [1202.2].
          const fatal = g.table.phase === "draw" && g.table.active === e.player;
          return fatal ? [{ type: "lose", player: e.player, reason: "no card left to draw" }] : [];
        },
      },
      lose: {
        commit: (w, e, g) =>
          w.table({ lost: [...g.table.lost, { player: e.player, reason: e.reason }] }),
      },
      destroy: { split: leaveField },
      banish: { split: leaveField },
      discard: { split: toGraveyard },
      cancel: {
        split: (g, e) =>
          g.thing(e.id)!.state.item?.what === "spell"
            ? toGraveyard(g, e)
            : [{ type: "fade", id: e.id }],
      },
      damage: {
        commit: (w, e, g) => {
          const player = playerOf(e.target);
          if (player !== null) {
            const change = e.leaves === undefined ? -e.amount : e.leaves - g.table.life[player];
            return w.table({ life: lifeAfter(g, player, change) });
          }
          const id = e.target as Id;
          w.state(id, { damage: (g.thing(id)!.state.damage ?? 0) + e.amount });
        },
      },
      life: { commit: (w, e, g) => w.table({ life: lifeAfter(g, e.player, e.change) }) },
      counters: {
        commit: (w, e, g) => {
          const had = g.thing(e.id)!.state.counters ?? {};
          const n = Math.max(0, (had[e.name] ?? 0) + e.change);
          w.state(e.id, { counters: { ...had, [e.name]: n } });
        },
      },
      rest: { commit: (w, e) => w.state(e.id, { rested: true }) },
      recover: { commit: (w, e) => w.state(e.id, { rested: false }) },
      control: {
        commit: (w, e, g) => {
          const { controller, state } = g.thing(e.id)!;
          const claims = state.claims ?? [{ player: controller, by: null }];
          claim(w, g, e.id, [...claims, { player: e.player, by: e.by ?? null }]);
        },
      },
      lasting: { commit: (w, e) => w.last(e.effect) },
      expire: { commit: (w, e) => w.expire(e.until) },
      clean: {
        commit: (w, _, g) => {
          for (const id of g.all("field")) w.state(id, { damage: 0 });
          w.expire("turn");
        },
      },
      shuffle: { commit: (w, e) => w.shuffle(e.zone, e.player) },
      stone: {
        split: (g, e) => {
          const top = g.zone("stone deck", e.player).at(-1);
          const call: Event[] = [{ type: "rest", id: e.ruler }];
          if (top !== undefined) call.push({ type: "move", id: top, to: "stones" });
          return call;
        },
      },
      spend: {
        commit: (w, e, g) => w.table(
          e.game ? { used: [...g.table.used, e.what] } : { spent: [...g.table.spent, e.what] }),
      },
      play: {},
      target: {},
      answer: {},
      token: {
        commit: (w, e) => ({ ...e, now: w.create(e.card, e.player, e.to ?? "nowhere", e.state) }),
      },
      chase: {
        commit: (w, e, g) => {
          if (e.player !== g.table.active) w.table({ answered: true });
          // A spell is already there as a card. An ability gets a stand-in.
          if (e.item.what === "spell") return w.state(e.source, { item: e.item });
          w.create("", e.player, "chase", { item: e.item });
        },
      },
      fade: { commit: (w, e) => w.remove(e.id) },
      resolve: {},
      attack: {
        commit: (w, e) => {
          w.state(e.id, { rested: true });
          w.table({ battle: { attacker: e.id, target: e.target, blocker: null, struck: false } });
        },
      },
      block: {
        commit: (w, e, g) => {
          w.state(e.id, { rested: true });
          w.table({ battle: { ...g.table.battle!, blocker: e.id } });
        },
      },
      strike: { commit: (w, _, g) => w.table({ battle: { ...g.table.battle!, struck: true } }) },
      battle: {
        commit: (w, e) => {
          w.table(e.begins ? { answered: false } : { battle: null });
          if (!e.begins) w.expire("battle");
        },
      },
    },
  };

  /** A J-ruler goes back to being a ruler, and cannot do judgment again [1010, 1024]. */
  function leaveField(g: Game, e: { id: Id }): Event[] {
    if (!isJRuler(g.face(e.id))) return toGraveyard(g, e);
    return [{ type: "move", id: e.id, to: "ruler", state: { side: 0, astral: true } }];
  }
}

/** Gives a card to whoever has the last claim on it. */
function claim(w: Writer, g: Game, id: Id, claims: NonNullable<State["claims"]>): void {
  const { player } = claims.at(-1)!;
  if (g.thing(id)!.controller !== player) {
    w.control(id, player);
    w.state(id, { arrived: g.table.turn });
  }
  w.state(id, { claims });
}

function lifeAfter(g: Game, player: 0 | 1, change: number): readonly [number, number] {
  const life: [number, number] = [...g.table.life];
  life[player] += change;
  return life;
}

/** The player an event happens to, who orders its edits [910]. */
function affected(g: Game, e: Event): 0 | 1 {
  if ("player" in e) return e.player;
  if (e.type === "damage") {
    return playerOf(e.target) ?? g.known(e.target as Id).controller;
  }
  return "id" in e ? g.known(e.id).controller : g.table.active;
}
