// What each event does, what order effects apply in, and what cannot happen.

import { isFree, isLink, places } from "./board.ts";
import type {
  Event, EventOf, Face, Facts, Game, Id, Player, Program, Rulebook, State, Zone,
} from "./types.ts";
import { after, before } from "./shown.ts";
import { other } from "./types.ts";

/** A card and what it does. `program` is missing only if nobody has written one. */
export interface Entry {
  readonly facts: Facts;
  readonly program?: Program;
}
export type Library = ReadonlyMap<string, Entry>;

export const isMonster = (f: Facts): boolean => f.kinds.includes("Monster");
export const isSpell = (f: Facts): boolean => f.kinds.includes("Spell");
export const isTrap = (f: Facts): boolean => f.kinds.includes("Trap");

export const isPendulum = (f: Facts): boolean => f.scale !== undefined;

/** Whether a card is in a Pendulum Zone. */
export const inScale = ({ zone, state }: { zone: string; state: State }): boolean =>
  zone === "spell" && !!state.as?.includes("Pendulum");

/** Whether what one card does has any effect on another, which some monsters prevent. */
export function reaches(g: Game, source: Id, id: Id, face = g.face(id)): boolean {
  const thing = g.known(id);
  if (thing.zone !== "monster") return true;
  const by = { kinds: g.known(source).state.as ?? printed(g, source).kinds };
  return !face.abilities.some((a) => a.kind === "unaffected" && a.by({ g, self: id, you: thing.controller }, by));
}

/** Whether this is a face-up monster that can be turned face-down. */
export const canTurnDown = (g: Game, id: Id): boolean => {
  const thing = g.thing(id);
  return thing?.zone === "monster" && !thing.state.down && !isLink(g.face(id)) && !g.face(id).kinds.includes("Token");
};

/** Whether a card starts in the extra deck. */
export const isExtra = (f: Facts): boolean =>
  ["Fusion", "Synchro", "Xyz", "Link"].some((kind) => f.kinds.includes(kind));

export const onField = (zone: string | undefined): zone is "monster" | "spell" => zone === "monster" || zone === "spell";

export const controlled = (g: Game, player: Player, zone: Zone): Id[] =>
  g.all(zone).filter((id) => g.thing(id)!.controller === player);

/** What a card is, even if it is face-down. */
export const printed = (g: Game, id: Id): Face => {
  const thing = g.known(id);
  const { token } = thing.state;
  return g.rulebook.base({ ...thing, state: token ? { token } : {} });
};

const NO_MONSTER = { attribute: null, race: null, level: null, atk: null, def: null, arrows: [] };
const NOTHING: Face = { ...NO_MONSTER, name: "", kinds: [], abilities: [] };
const HIDDEN: Face = { ...NOTHING, name: "face-down card" };

/** Negation first, because a negated card's other effects never apply. */
const LAYERS = ["negate", "name", "control", "kind", "set", "adjust"];

export function rulebook(library: Library): Rulebook {
  const faces = new Map<string, Face>();
  const faceOf = (card: string): Face => {
    let face = faces.get(card);
    if (!face) {
      const entry = library.get(card);
      if (!entry) throw new Error(`no such card: ${card}`);
      faces.set(card, (face = { ...entry.facts, abilities: entry.program ?? [] }));
    }
    return face;
  };

  const book: Rulebook = {
    layers: LAYERS,
    always: [],
    base: ({ card, state: { down, as, token } }) => {
      if (token) return { ...token, abilities: [] };
      if (!card) return NOTHING;
      if (down) return HIDDEN;
      return as ? { ...faceOf(card), ...NO_MONSTER, kinds: as } : faceOf(card);
    },
    reached: (zone) => zone !== "deck" && zone !== "extra" && zone !== "chain" && zone !== "material" &&
      zone !== "nowhere",
    works: (thing, ability) => {
      const zones = "zones" in ability ? ability.zones : undefined;
      if (inScale(thing)) return thing.state.live === true && !!zones?.includes("scale");
      if (zones) return zones.includes(thing.zone);
      return thing.zone === "monster" || (thing.zone === "spell" && thing.state.live === true && !thing.state.as);
    },

    impossible: (g, e) => {
      const { cause } = g.table;
      const used = e.type === "move" && (e.how === "material" || e.how === "rule");
      if (cause && "id" in e && !used && g.thing(e.id) && !reaches(g, cause.id, e.id)) return true;
      switch (e.type) {
        case "move":
          // A token cannot be sent anywhere to pay for something.
          return !g.thing(e.id) || (e.how === "cost" && g.thing(e.id)!.state.token !== undefined);
        case "doom":
        case "mark":
        case "counter":
        case "keep":
          return !g.thing(e.id);
        case "turn over":
          return !g.thing(e.id) || isLink(g.face(e.id));
        case "turn down":
          return !canTurnDown(g, e.id);
        case "destroy":
          // One in the hand is destroyed only when its own effect is negated.
          return !onField(g.thing(e.id)?.zone) && g.thing(e.id)?.zone !== "hand";
        case "attempt":
          return ((e.how === "normal" || e.how === "set") && !["normal", undefined].includes(only(g, e.id))) ||
            (e.how !== "set" && another(g, e.id, e.player));
        case "summon":
          return !g.thing(e.id) || !fits(g, e) || !places(g, e.as, "monster", e.id).length ||
            (!e.down && e.how !== "set" && another(g, e.id, e.as)) ||
            (e.pos === "defence" && isLink(printed(g, e.id))) ||
            ((g.thing(e.id)!.zone !== "extra" || g.thing(e.id)!.state.up === true) &&
              !g.thing(e.id)!.state.proper && isExtra(printed(g, e.id)));
        case "flip":
        case "open":
          return !g.thing(e.id)?.state.down;
        case "link":
          return !g.thing(e.id) || !g.thing(e.to);
        case "shift": {
          const { zone, controller } = g.thing(e.id) ?? {};
          return !onField(zone) || !isFree(g, controller!, zone, e.place);
        }
        case "control":
          return !g.thing(e.id) || !places(g, e.player, "monster").length;
        case "damage":
          return e.amount <= 0;
        case "negate":
          return !g.thing(e.link);
        case "negate summon":
          return !g.table.attempt;
        case "negate attack":
          return !g.table.battle || g.table.battle.negated === true;
        default:
          return false;
      }
    },

    // Nothing in the rules orders these, so the player it happens to does.
    *pick(g, e, edits) {
      const player = "player" in e ? e.player : "id" in e ? g.known(e.id).controller : g.table.active;
      const options = edits.map((f) => ({
        kind: "effect", label: g.face(f.scope.self).name, data: { id: f.scope.self },
      }));
      const [chosen] = yield { player, kind: "which effect first", options, least: 1, most: 1 };
      return edits[chosen!]!;
    },

    events: {
      setup: {
        commit: (w, e) => {
          for (const player of [0, 1] as const) {
            for (const name of e.decks[player]!.main) w.create(name, player, "deck", {});
            for (const name of e.decks[player]!.extra) w.create(name, player, "extra", {});
            if (e.shuffle) w.shuffle("deck", player);
          }
          const names = e.decks.flatMap((deck) => [...deck.main, ...deck.extra]);
          w.table({ placed: names.some((name) => {
            const face = faceOf(name);
            return !!face.arrows?.length || isPendulum(face) || face.abilities.some((a) => a.kind === "columns");
          }) });
          if (e.shuffle) w.table({ active: w.random(2) as Player });
        },
      },
      turn: {
        commit: (w, _, g) => {
          const { turn, active } = g.table;
          w.table({ turn: turn + 1, active: turn === 0 ? active : other(active), spent: [] });
        },
      },
      phase: { commit: (w, e) => w.table({ phase: e.name, fresh: true }) },
      moment: { commit: (w, e) => w.table({ moment: e.name }) },
      forget: { commit: (w) => w.table({ recent: [] }) },
      move: {
        commit: (w, e, g) => {
          const { zone, state: { proper, token } } = g.thing(e.id)!;
          if (token && !onField(e.to)) {
            w.remove(e.id);
            return { ...e, from: zone as Zone, to: "nowhere" };
          }
          // A Pendulum card goes face-up to the extra deck, unless it never got to the field.
          const up = e.to === "grave" && onField(zone) && isPendulum(printed(g, e.id)) && !refused(g, e.id);
          const back = (e.to === "hand" || e.to === "deck") && isExtra(printed(g, e.id));
          const to = up || back ? "extra" : e.to;
          const from = zone as Zone;
          const controller = e.as ?? g.thing(e.id)!.owner;
          const made = ["synchro", "xyz", "link", "fusion"].includes(e.summon ?? "");
          const state: State = {
            arrived: g.table.turn,
            ...(token ? { token } : {}),
            ...(up ? { up } : {}),
            ...(onField(e.to) ? { home: controller, came: { how: e.summon, from } } : {}),
            ...(made || (proper && (onField(e.to) || e.to === "grave" || e.to === "banished"))
              ? { proper: true } : {}),
            ...e.state,
            ...(onField(e.to) ? placed(g, e.to, controller, e.id, e.state?.place) : {}),
          };
          const how = { controller, ...(e.at ? { at: e.at } : {}) };
          const now = w.move(e.id, to, state, how);
          if (e.to === "banished") w.table({ banished: g.table.turn });
          if (e.summon !== undefined && !["normal", "set"].includes(e.summon)) {
            const specials: [number, number] = [...g.table.specials];
            specials[e.by ?? controller] = g.table.turn;
            w.table({ specials });
          }
          if (e.summon === "xyz") {
            for (const m of g.all("material")) {
              if (g.thing(m)!.state.linked === e.id) w.state(m, { linked: now });
            }
          }
          return { ...e, to, from, now };
        },
      },
      token: {
        commit: (w, e) => ({ ...e, id: w.create(e.what.name, e.player, "nowhere", { token: e.what }) }),
      },
      draw: {
        split: (g, e) => {
          const top = g.zone("deck", e.player).at(-1);
          return top === undefined
            ? [{ type: "lose", player: e.player, reason: "no card left to draw" }]
            : [{ type: "move", id: top, to: "hand", how: "draw" }];
        },
      },
      cause: { commit: (w, e) => w.table({ cause: e.by }) },
      lose: {
        commit: (w, e, g) =>
          w.table({ lost: [...g.table.lost, { player: e.player, reason: e.reason }] }),
      },
      "destroy all": {
        split: (_, { ids, battle }) =>
          ids.map((id) => ({ type: "destroy", id, ...(battle ? { battle } : {}) }) as const),
      },
      destroy: {
        split: (_, e) => [{
          type: "move", id: e.id, to: e.to ?? "grave", how: "destroy",
          ...(e.battle ? { battle: true } : {}),
        }],
      },
      doom: { commit: (w, e) => w.state(e.id, { doomed: !e.saved }) },
      mark: {
        commit: (w, e, g) => {
          const { marks = {} } = g.thing(e.id)!.state;
          w.state(e.id, { marks: { ...marks, [e.by]: (marks[e.by] ?? 0) + e.change } });
        },
      },
      counter: {
        commit: (w, e, g) => {
          const { counters = {} } = g.thing(e.id)!.state;
          w.state(e.id, { counters: { ...counters, [e.what]: (counters[e.what] ?? 0) + e.change } });
        },
      },
      keep: {
        commit: (w, e, g) => {
          const keeps = [...(g.thing(e.id)!.state.keeps ?? [null, null])];
          keeps[e.player] = e.what;
          w.state(e.id, { keeps });
        },
      },
      damage: { commit: (w, e, g) => w.table({ life: lifeAfter(g, e.player, -e.amount) }) },
      life: { commit: (w, e, g) => w.table({ life: lifeAfter(g, e.player, e.change) }) },
      attempt: {
        commit: (w, e, g) => {
          const ids = [...(g.table.attempt?.ids ?? []), e.id];
          const tried: [number, number] = [...g.table.tried];
          tried[e.player] = g.table.turn;
          w.table({ attempt: { ids, how: e.how, player: e.player, negated: false }, tried });
        },
      },
      "negate summon": {
        commit: (w, _, g) => w.table({ attempt: { ...g.table.attempt!, negated: true } }),
      },
      "attempt over": { commit: (w) => w.table({ attempt: null }) },
      summon: {
        split: (_, e) => [{
          type: "move", id: e.id, to: "monster", as: e.as, summon: e.how, ...(e.by === undefined ? {} : { by: e.by }),
          state: { pos: e.pos, ...(e.place === undefined ? {} : { place: e.place }), ...(e.how === "set" || e.down ? { down: true } : {}), ...(e.own ? { proper: true } : {}) },
        }],
      },
      flip: {
        commit: (w, e, g) =>
          w.state(e.id, { down: false, pos: e.pos, ...(e.summon ? { turned: g.table.turn } : {}) }),
      },
      "turn over": {
        commit: (w, e, g) =>
          w.state(e.id, { pos: e.pos, ...(e.effect ? {} : { turned: g.table.turn }) }),
      },
      "turn down": {
        commit: (w, e) => {
          w.state(e.id, { down: true, pos: "defence", marks: {}, counters: {} });
          // What was done to it for a while no longer applies, even if it is turned back up.
          w.renew(e.id);
        },
      },
      open: { commit: (w, e, g) => w.state(e.id, { down: false, arrived: g.table.turn, opened: true }) },
      live: {
        commit: (w, e) => {
          w.state(e.id, { live: true });
          w.renew(e.id);
        },
      },
      link: { commit: (w, e) => w.state(e.id, { linked: e.to }) },
      shift: {
        commit: (w, e) => w.state(e.id, { place: e.place, ...(e.as ? { as: e.as } : {}) }),
      },
      control: {
        commit: (w, e, g) => {
          w.state(e.id, placed(g, "monster", e.player, e.id, e.place));
          w.control(e.id, e.player);
        },
      },
      activate: {},
      target: {},
      chain: {
        commit: (w, e, g) => {
          w.create("", e.player, "chain", { item: e.item });
          const activated: [number, number] = [...g.table.activated];
          activated[e.player]++;
          w.table({ activated });
        },
      },
      negate: {
        commit: (w, e, g) => {
          const item = g.thing(e.link)!.state.item!;
          w.state(e.link, { item: { ...item, negated: true, ...(e.effect ? {} : { refused: true }) } });
          if (!e.effect && item.effect.once === "activation") w.table({ spent: g.table.spent.filter((key) => key !== item.spent) });
        },
      },
      fade: { commit: (w, e) => w.remove(e.id) },
      attack: {
        commit: (w, e, g) => {
          const { turn } = g.table;
          const { attacked } = g.thing(e.id)!.state;
          const before = attacked?.turn === turn ? attacked.targets : [];
          w.state(e.id, { attacked: { turn, targets: [...before, e.target] } });
          w.table({ battle: { attacker: e.id, target: e.target } });
        },
      },
      aim: {
        commit: (w, e, g) => {
          const battle = g.table.battle!;
          const { turn, targets } = g.thing(battle.attacker)!.state.attacked!;
          w.state(battle.attacker, { attacked: { turn, targets: [...targets.slice(0, -1), e.target] } });
          w.table({ battle: { ...battle, target: e.target } });
        },
      },
      "negate attack": {
        commit: (w, e, g) =>
          w.table({ battle: { ...g.table.battle!, negated: true, ...(e.last ? { last: true } : {}) } }),
      },
      "damage step": { commit: (w, _, g) => w.table({ battle: { ...g.table.battle!, stepped: true } }) },
      fought: { commit: (w, _, g) => w.table({ battle: { ...g.table.battle!, fought: true } }) },
      "battle over": {
        commit: (w) => {
          w.table({ battle: null });
          w.expire("battle");
        },
      },
      lasting: { commit: (w, e) => w.last(e.effect) },
      expire: { commit: (w, e) => w.expire(e.until) },
      spend: { commit: (w, e, g) => w.table({ spent: [...g.table.spent, e.what] }) },
      chance: { commit: (w, e) => ({ ...e, result: w.random(e.below) }) },
      shuffle: { commit: (w, e) => w.shuffle(e.zone, e.player) },
    },
  };

  // Players respond to what has just happened, so the events that cards talk
  // about are kept until the next chance to respond has passed.
  for (const type of ["move", "attack", "flip"] as const) {
    const rule = book.events[type] as { commit(w: unknown, e: Event, g: Game): Event | void };
    const { commit } = rule;
    (book.events as Record<string, object>)[type] = {
      commit: (w: { table(change: object): void }, e: EventOf<typeof type>, g: Game) => {
        const after = commit(w, e, g) ?? e;
        w.table({ recent: [...g.table.recent, after] });
        return after;
      },
    };
  }
  for (const type of ["move", "attack", "flip", "turn over", "attempt", "chain", "shift"] as const) {
    const rule = book.events[type] as { commit(w: unknown, e: Event, g: Game): Event | void };
    const { commit } = rule;
    (book.events as Record<string, object>)[type] = {
      commit: (w: { table(change: object): void }, e: EventOf<typeof type>, g: Game) => {
        if (g.table.fresh) w.table({ fresh: false });
        return commit(w, e, g);
      },
    };
  }
  // Whatever moves or turns a card over can show it, or hide one that has been seen.
  for (const type of ["move", "flip", "open", "turn down", "control"] as const) {
    const rule = book.events[type] as { commit(w: unknown, e: Event, g: Game): Event | void };
    const { commit } = rule;
    (book.events as Record<string, object>)[type] = {
      commit: (w: { table(change: object): void }, e: EventOf<typeof type>, g: Game) => {
        const was = before(g, e.id, printed(g, e.id).name);
        const done = commit(w, e, g);
        const now = done?.type === "move" ? done.now : g.thing(e.id) ? e.id : undefined;
        const shown = after(g, was, now, e.type === "move" && e.how === "draw");
        if (shown !== g.table.shown) w.table({ shown });
        return done;
      },
    };
  }
  return book;
}

/** The cards in play that let each player have one kind of monster, and what each goes by. */
export const limits = (g: Game): { id: Id; by: (face: Facts) => string | null }[] =>
  // A card that is face-down shows no abilities.
  g.all("spell").flatMap((id) => g.face(id).abilities.flatMap((a) =>
    (a.kind === "one of" && g.rulebook.works(g.thing(id)!, a) ? [{ id, by: a.by }] : [])));

/** Whether this monster is of another kind than those this player has face-up. */
const another = (g: Game, id: Id, player: Player): boolean => limits(g).some(({ by }) => {
  const kind = g.thing(id) && by(printed(g, id));
  return !!kind && controlled(g, player, "monster")
    .some((other) => other !== id && !g.thing(other)!.state.down && by(g.face(other)) !== kind);
});

/** The only way a monster can be summoned, if its text limits that. */
export const only = (g: Game, id: Id): "normal" | "effect" | "procedure" | "procedure first" | undefined =>
  printed(g, id).abilities.flatMap((a) => (a.kind === "only" ? [a.by] : []))[0];

/** Whether a monster's own text lets it be summoned like this. */
const fits = (g: Game, { id, how, own }: EventOf<"summon">): boolean => {
  if (how === "normal" || how === "set") return true;
  const by = only(g, id);
  return by === undefined || by === "effect" || own === true ||
    (by === "procedure first" && g.thing(id)!.state.proper === true);
};

/** Whether this is a spell or trap whose activation has been negated. */
const refused = (g: Game, id: Id): boolean => g.all("chain").some((link) => {
  const { source, card, refused: negated } = g.thing(link)!.state.item!;
  return source === id && card && negated === true;
});

/** The place asked for, or the first free one if that is taken. */
function placed(
  g: Game, zone: "monster" | "spell", player: Player, id: Id, wanted: number | undefined,
): { place?: number } {
  const place = wanted !== undefined && isFree(g, player, zone, wanted) ? wanted : places(g, player, zone, id)[0];
  return place === undefined ? {} : { place };
}

function lifeAfter(g: Game, player: Player, change: number): readonly [number, number] {
  const life: [number, number] = [...g.table.life];
  life[player] = Math.max(0, life[player] + change);
  return life;
}
