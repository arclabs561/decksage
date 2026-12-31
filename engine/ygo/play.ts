// The order things happen in: turns, summons, chains, battle.

import type { Decision, Option } from "../core/core.ts";
import { FIELD, freeScales, isLink, places } from "./board.ts";
import {
  controlled, inScale, isMonster, isPendulum, isSpell, isTrap, limits, onField, printed,
} from "./rules.ts";
import type {
  Ability, Act, Effect, Event, EventOf, Fired, Game, How, Id, Item, Made, Moment, Phase, Play, Player, Position,
  Scope, Speed, State, Target, Zone,
} from "./types.ts";
import { other } from "./types.ts";

export class Over extends Error {}

const LARGEST_HAND = 6;
const LASTING = ["Continuous", "Equip", "Field"];
/** Putting a Pendulum card in its zone, which is activating it as a spell. */
const SCALE: Effect = { run: function* () {} };

export const pick = function* (
  player: Player, kind: string, options: readonly Option[], least = 1, most = 1,
): Play<readonly number[]> {
  const decision: Decision = { player, kind, options, least, most };
  return yield decision;
};

/** A card as an option for this player, who may not know what it is. */
export const card = (g: Game, id: Id, viewer: Player, kind = "card"): Option => {
  const { controller, zone } = g.known(id);
  const face = controller === viewer && onField(zone) ? printed(g, id) : g.face(id);
  return { kind, label: face.name, data: { id, controller } };
};

export function* yes(player: Player, label: string): Play<boolean> {
  const options = [
    { kind: "yes", label, data: {} },
    { kind: "no", label: "no", data: {} },
  ];
  return (yield* pick(player, "may", options))[0] === 0;
}

export function* position(player: Player): Play<Position> {
  const all = ["attack", "defence"] as const;
  const options = all.map((pos) => ({ kind: "position", label: pos, data: {} }));
  return all[(yield* pick(player, "position", options))[0]!]!;
}

/** Has a player pick one of these places for a card, if it matters to anything in this duel. */
export function* place(
  g: Game, player: Player, zone: "monster" | "spell", id: Id, free: readonly number[] = places(g, player, zone, id),
): Play<{ place?: number }> {
  if (!free.length) return {};
  const options = free.map((n) => ({ kind: "place", label: `${zone} ${n}`, data: { place: n } }));
  const at = g.table.placed && free.length > 1 ? (yield* pick(player, "place", options))[0]! : 0;
  return { place: free[at]! };
}

/** Puts a spell or trap on the field, and returns what it is there. An older Field Spell makes way. */
export function* toSpells(
  g: Game, player: Player, id: Id, state: State, free?: readonly number[],
): Play<Id | undefined> {
  const where = yield* place(g, player, "spell", id, free);
  if (where.place === FIELD) {
    const old = controlled(g, player, "spell").filter((i) => g.thing(i)!.state.place === FIELD);
    yield* g.do(...old.map((i) => ({ type: "move", id: i, to: "grave", how: "rule" }) as const));
  }
  const done = yield* g.do({ type: "move", id, to: "spell", as: player, state: { ...state, ...where } });
  return done.flatMap((e) => (e.type === "move" ? [e.now!] : []))[0];
}

/** Has a player pick some of these cards, and returns them. */
export function* choose(
  g: Game, player: Player, kind: string, ids: readonly Id[], least = 1, most = least,
): Play<Id[]> {
  if (ids.length <= least) return [...ids];
  const options = ids.map((id) => card(g, id, player));
  const at = yield* pick(player, kind, options, least, Math.min(most, ids.length));
  return at.map((i) => ids[i]!);
}

// Turns ----------------------------------------------------------------------

export function* turn(g: Game): Play {
  yield* g.do({ type: "turn" });
  const me = g.table.active;
  yield* phase(g, "draw");
  if (g.table.turn > 1) yield* g.do({ type: "draw", player: me });
  yield* window(g);
  yield* phase(g, "standby");
  yield* window(g);
  yield* phase(g, "main 1");
  if ((yield* main(g)) === "battle") {
    yield* battlePhase(g);
    yield* phase(g, "main 2");
    yield* main(g);
  }
  yield* phase(g, "end");
  yield* g.do({ type: "expire", until: "end phase" });
  yield* window(g);
  // What is discarded can bring a card back, so this is asked again.
  for (;;) {
    const hand = g.zone("hand", me);
    if (hand.length <= LARGEST_HAND) break;
    const gone = yield* choose(g, me, "discard", hand, hand.length - LARGEST_HAND);
    yield* g.do(...gone.map((id) => ({ type: "move", id, to: "grave", how: "discard" }) as const));
    yield* window(g);
  }
  yield* g.do({ type: "expire", until: "turn" }, { type: "expire", until: `turn ${g.table.turn}` });
  // What lasted for the turn is over, so nobody may still act in it unless that set something off.
  const late = yield* settle(g);
  if (late.length) yield* window(g, "open", late);
}

function* phase(g: Game, name: Phase): Play {
  yield* g.do({ type: "phase", name });
}

// Responding and chains ------------------------------------------------------

/**
 * Lets everything respond to what has just happened, chain by chain, until
 * nobody wants to. Returns triggered effects that have to wait longer.
 */
function* window(g: Game, moment: Moment = "open", held: readonly Fired[] = []): Play<Fired[]> {
  yield* g.do({ type: "moment", name: moment });
  let waiting = [...held];
  for (;;) {
    waiting.push(...(yield* settle(g)));
    // Effects set off while a chain is being built wait until it is done.
    if (moment !== "summon" && !g.all("chain").length) {
      yield* chainTriggers(g, waiting);
      waiting = [];
    }
    yield* respond(g);
    if (!g.all("chain").length) break;
    if (moment !== "summon") yield* g.do({ type: "forget" });
    waiting.push(...(yield* resolveChain(g)));
    // A summon can be answered by one chain only, even if what tried to negate it was negated.
    if (moment === "summon") break;
  }
  // What was paid for a summon can only be responded to once the summon is over.
  if (moment !== "summon") yield* g.do({ type: "forget" });
  yield* g.do({ type: "moment", name: "open" });
  return waiting;
}

/** What needs no chain: rules, and texts that just happen. Returns the rest. */
function* settle(g: Game): Play<Fired[]> {
  const waiting: Fired[] = [];
  for (;;) {
    const fixes: Event[] = [];
    for (const e of broken(g)) {
      fixes.push(e.type === "control" ? { ...e, ...(yield* place(g, e.player, "monster", e.id)) } : e);
    }
    fixes.push(...(yield* crowded(g)));
    const done = yield* g.do(...fixes);
    if (g.table.lost.length) throw new Over();
    if (!done.length && !g.anyFired) return waiting;
    for (const f of g.takeFired()) {
      // Several cards moving at once set an effect off only once.
      const again = waiting.some((w) => w.source === f.source && w.ability === f.ability &&
        (f.ability.optional || f.ability.together));
      if (again) continue;
      if (!f.ability.quiet) waiting.push(f);
      else {
        const act: Act = { g, self: f.source, you: f.you, event: f.event, targets: [], declared: null };
        yield* carryOut(act, f.ability.effect);
      }
    }
  }
}

function* carryOut(act: Act, effect: Effect): Play {
  const { g, self: id, you: player } = act;
  yield* g.do({ type: "cause", by: { id, player } });
  yield* effect.run(act);
  yield* g.do({ type: "cause", by: null });
}

/** What the rules put right on their own. */
function broken(g: Game): Event[] {
  const fixes: Event[] = [];
  for (const player of [0, 1] as const) {
    if (g.table.life[player] <= 0) fixes.push({ type: "lose", player, reason: "no life left" });
  }
  for (const id of g.all("monster")) {
    const thing = g.thing(id)!;
    const player = g.face(id).claimed ?? thing.state.home ?? thing.owner;
    if (player === thing.controller) continue;
    const room = places(g, player, "monster").length > 0;
    fixes.push(room ? { type: "control", id, player } : { type: "move", id, to: "grave", how: "rule" });
  }
  for (const id of g.all("material")) {
    const { linked } = g.thing(id)!.state;
    if (g.thing(linked!)?.zone === "monster" || g.table.attempt?.ids.includes(linked!)) continue;
    fixes.push({ type: "move", id, to: "grave", how: "rule" });
  }
  for (const id of g.all("spell")) {
    const thing = g.thing(id)!;
    const { state: { linked, live }, controller: you } = thing;
    const equip = g.face(id).abilities.find((a) => a.kind === "equip" && g.rulebook.works(thing, a)) as
      Extract<Ability, { kind: "equip" }> | undefined;
    if (!live || !equip) continue;
    const on = linked === undefined ? undefined : g.thing(linked);
    const fits = on?.zone === "monster" && !on.state.down &&
      (!equip.to || equip.to.ok({ g, self: id, you }, on.id));
    if (!fits) fixes.push({ type: "destroy", id });
  }
  return fixes;
}

/**
 * What leaves where a player may have one kind of monster only. They go on with the
 * kind they had, and pick one if that does not say.
 */
function* crowded(g: Game): Play<Event[]> {
  const { battle, active } = g.table;
  // A monster turned face-up by an attack stays until the damage has been worked out.
  if (battle?.stepped && !battle.fought) return [];
  const events: Event[] = [];
  for (const { id, by } of limits(g)) {
    for (const player of [active, other(active)]) {
      const up = controlled(g, player, "monster").filter((m) => !g.thing(m)!.state.down);
      const kinds = [...new Set(up.map((m) => by(g.face(m))!))];
      const had = g.thing(id)!.state.keeps?.[player] ?? null;
      let what = kinds.length > 1 ? had : kinds[0] ?? null;
      if (kinds.length > 1 && (had === null || !kinds.includes(had))) {
        const options = kinds.map((label) => ({ kind: "keep", label, data: {} }));
        what = kinds[(yield* pick(player, "keep", options))[0]!]!;
      }
      if (what !== had) events.push({ type: "keep", id, player, what });
      events.push(...up.filter((m) => by(g.face(m)) !== what && !events.some((e) => e.type === "move" && e.id === m))
        .map((m) => ({ type: "move", id: m, to: "grave", how: "rule" }) as const));
    }
  }
  return events;
}

/** Puts triggered effects on a new chain, in the order the rules give them. */
function* chainTriggers(g: Game, fired: readonly Fired[]): Play {
  const { active } = g.table;
  for (const optional of [false, true]) {
    for (const player of [active, other(active)]) {
      const left = fired.filter((f) => f.you === player && !!f.ability.optional === optional);
      while (left.length) {
        let next = 0;
        if (left.length > 1) {
          const options = left.map((f) => card(g, f.source, player, "trigger"));
          next = (yield* pick(player, "which effect first", options))[0]!;
        }
        const [f] = left.splice(next, 1) as [Fired];
        const use: Use = {
          id: f.source, effect: f.ability.effect, card: false, stays: false, event: f.event,
          speed: f.ability.effect.speed ?? 1,
        };
        if (!usable(g, player, use)) continue;
        if (optional && !(yield* yes(player, `use ${g.face(f.source).name}`))) continue;
        yield* activate(g, player, use);
      }
    }
  }
}

/** Players take turns adding to the chain until both pass. */
function* respond(g: Game): Play {
  const top = g.all("chain").at(-1);
  let player = top === undefined ? g.table.active : other(g.thing(top)!.controller);
  for (let passes = 0; passes < 2; player = other(player)) {
    let added = false;
    // What has to be activated goes first, before anyone chooses to respond.
    const must = [g.table.active, other(g.table.active)].flatMap((p) =>
      responses(g, p).filter((u) => u.effect.forced).map((use) => ({ p, use })))[0];
    if (must && (yield* activate(g, must.p, must.use))) {
      player = must.p;
      passes = 0;
      continue;
    }
    const uses = responses(g, player).filter((u) => !u.effect.forced);
    if (uses.length) {
      const pass = { kind: "pass", label: "pass", data: {} };
      const options = [pass, ...uses.map((u) => card(g, u.id, player, "activate"))];
      const [at] = yield* pick(player, "respond", options);
      if (at! > 0) added = yield* activate(g, player, uses[at! - 1]!);
    }
    passes = added ? 0 : passes + 1;
  }
}

function* resolveChain(g: Game): Play<Fired[]> {
  const waiting: Fired[] = [];
  const used: Id[] = [];
  for (let link = g.all("chain").at(-1); link !== undefined; link = g.all("chain").at(-1)) {
    const { state, controller: you } = g.thing(link)!;
    const item = state.item!;
    const done = !item.refused && (yield* resolve(g, item, you));
    // A card whose effect alone was negated was still activated, so one that stays does.
    if (item.card && (item.refused || !item.stays)) used.push(item.source);
    yield* g.do({ type: "fade", id: link });
    waiting.push(...(yield* settle(g)));
    const last = !g.all("chain").length;
    if (last) {
      // Used spells and traps stay where they are until the whole chain is done.
      const left = used.filter((id) => g.thing(id));
      yield* g.do(...left.map((id) => ({ type: "move", id, to: "grave", how: "rule" }) as const));
    }
    if (done && item.effect.afterwards) {
      const ways = makeable(g, you).filter(({ how }) => how === item.effect.afterwards);
      if (!ways.length) continue;
      const options = ways.map(({ id, how }) => card(g, id, you, how));
      const way = ways[ways.length > 1 ? (yield* pick(you, "summon", options))[0]! : 0]!;
      // Nobody can respond in the middle of a chain, so not to negate this either.
      const sure = !last || g.table.attempt !== null;
      waiting.push(...(yield* make(g, you, way, sure)));
    }
  }
  return waiting;
}

/** Carries out one link, and says whether its effect was. */
function* resolve(g: Game, item: Item, you: Player): Play<boolean> {
  const self = item.source;
  const here = onField(g.thing(self)?.zone);
  if (item.stays && here) yield* g.do({ type: "live", id: self });
  if (item.negated) return false;
  // These do nothing once they are gone. Another spell that stays, like Swords, still does.
  const gone = item.there && !here;
  if (gone && (inScale(g.known(self)) || printed(g, self).kinds.some((k) => LASTING.includes(k)))) return false;
  if (here && g.face(self).negated) return false;
  const s: Scope = { g, self, you };
  const targets = item.targets.map((ids, i) => ids.filter((id) => legal(s, item.effect.targets![i]!, id)));
  const act: Act = { ...s, event: item.event, targets, declared: item.declared };
  yield* carryOut(act, item.effect);
  return true;
}

// Activating -----------------------------------------------------------------

/** One effect a player could activate. */
interface Use {
  readonly id: Id;
  readonly effect: Effect;
  readonly card: boolean;
  readonly stays: boolean;
  readonly speed: Speed;
  readonly event: Event | null;
}

const legal = (s: Scope, target: Target, id: Id): boolean => {
  const thing = s.g.thing(id);
  return thing !== undefined && target.zones.includes(thing.zone as Zone) && !thing.state.doomed && target.ok(s, id);
};

const candidates = (s: Scope, target: Target): Id[] =>
  target.zones.flatMap((zone) => s.g.all(zone))
    .filter((id) => legal(s, target, id) && (!target.now || target.now(s, id)) &&
      (target.every || s.g.allows({ type: "target", id, player: s.you })));

const onceKey = (g: Game, player: Player, { id, effect }: Use): string | null => {
  if (!effect.once) return null;
  const { name, abilities } = printed(g, id);
  const which = abilities.findIndex((a) => "effect" in a && a.effect === effect);
  // Turned face-down and up again, a card counts as another one.
  return `${player} ${effect.once === "card" ? `${id} ${g.known(id).since}` : name} ${which}`;
};

function usable(g: Game, player: Player, use: Use): boolean {
  const { id, effect } = use;
  const { moment, spent } = g.table;
  const during = effect.during ?? ["open"];
  const s: Scope = { g, self: id, you: player };
  const key = onceKey(g, player, use);
  return (
    g.allows({ type: "activate", id, player, card: use.card }) &&
    (use.event !== null || during.includes(moment) ||
      (use.speed === 3 && moment === "damage") ||
      (moment === "battle end" && during.includes("open")) ||
      // Once something has responded to a summon, that can be responded to as usual.
      (moment === "summon" && during.includes("open") && g.all("chain").length > 0)) &&
    (key === null || !spent.includes(key)) &&
    (!effect.if || effect.if(s)) &&
    (!effect.cost || effect.cost.can(s)) &&
    (effect.targets ?? []).every((t) =>
      candidates(s, t).filter((c) => !(use.card && c === id)).length >= (t.least ?? 1))
  );
}

const speedOf = (kinds: readonly string[]): Speed =>
  kinds.includes("Counter") ? 3 : kinds.includes("Trap") || kinds.includes("Quick-Play") ? 2 : 1;

/** Everything this player has that could be activated at some time. */
function uses(g: Game, player: Player): Use[] {
  const found: Use[] = [];
  const { turn, active } = g.table;
  /** Of the other player's cards, only what `either` player can use. */
  const add = (id: Id, theirs = false): void => {
    const thing = g.thing(id)!;
    const set = thing.zone === "spell" && thing.state.down === true;
    const face = set ? printed(g, id) : g.face(id);
    if (!theirs && thing.zone === "hand" && isPendulum(face) && active === player && freeScales(g, player).length) {
      found.push({ id, effect: SCALE, card: true, stays: true, speed: 1, event: null });
    }
    for (const a of face.abilities as readonly Ability[]) {
      if (theirs && !(a.kind === "use" && a.either)) continue;
      if (a.kind === "card") {
        const speed = speedOf(face.kinds);
        const waited = set && (thing.state.arrived! < turn || speed === 1);
        const fromHand = thing.zone === "hand" && places(g, player, "spell", id).length > 0 &&
          ((isSpell(face) && active === player) || a.fromHand?.({ g, self: id, you: player }));
        if (waited || fromHand) {
          found.push({ id, effect: a.effect, card: true, stays: a.stays, speed, event: null });
        }
      } else if (a.kind === "use" && !set && g.rulebook.works(thing, a)) {
        const speed = a.effect.speed ?? 1;
        found.push({ id, effect: a.effect, card: false, stays: false, speed, event: null });
      }
    }
  };
  for (const zone of ["spell", "monster"] as const) controlled(g, player, zone).forEach((id) => add(id));
  for (const id of controlled(g, other(player), "spell")) add(id, true);
  for (const zone of ["hand", "grave"] as const) g.zone(zone, player).forEach((id) => add(id));
  return found;
}

function responses(g: Game, player: Player): Use[] {
  const top = g.all("chain").at(-1);
  const item = top === undefined ? undefined : g.thing(top)!.state.item!;
  const least = Math.max(2, item?.speed ?? 2);
  const silenced = ({ id, card }: Use): boolean =>
    !!item?.effect.silences?.(
      { g, self: item.source, you: g.thing(top!)!.controller }, { id, player, card });
  return uses(g, player).filter((u) => u.speed >= least && !silenced(u) && usable(g, player, u));
}

function* declare(g: Game, player: Player): Play<string> {
  const { names } = g.table;
  const options = names.map((name) => ({ kind: "name", label: name, data: {} }));
  return names[(yield* pick(player, "declare", options))[0]!]!;
}

function* activate(g: Game, player: Player, use: Use): Play<boolean> {
  const { effect, event, stays, speed } = use;
  return yield* g.attempt(function* () {
    let source = use.id;
    const key = onceKey(g, player, use);
    if (use.card && g.thing(source)!.zone === "hand") {
      const put = effect === SCALE
        ? toSpells(g, player, source, { as: ["Spell", "Pendulum"] }, freeScales(g, player))
        : toSpells(g, player, source, {});
      source = (yield* put) ?? source;
    } else if (use.card) yield* g.do({ type: "open", id: source });
    const s: Scope = { g, self: source, you: player };
    if (key !== null) yield* g.do({ type: "spend", what: key });
    if (effect.cost) yield* effect.cost.pay(s);
    const targets: Id[][] = [];
    for (const t of effect.targets ?? []) {
      const ids = candidates(s, t).filter((id) => !(use.card && id === source));
      const least = t.count?.(s) ?? t.least ?? 1;
      if (ids.length < least) return false;
      targets.push(t.every ? ids : yield* choose(g, player, "target", ids, least, t.most ?? least));
    }
    const declared = effect.declares ? yield* declare(g, player) : null;
    const there = onField(g.thing(source)?.zone);
    const item: Item = {
      effect, source, card: use.card, stays, there, speed, targets, event, negated: false, spent: key, declared,
    };
    yield* g.do({ type: "chain", player, item });
    return true;
  });
}

// Main phase -----------------------------------------------------------------

interface Action {
  readonly option: Option;
  /** Returns triggered effects that waited for a summon to go through. */
  readonly run: () => Play<Fired[]>;
}

const plain = (play: () => Play<unknown>) => function* (): Play<Fired[]> {
  yield* play();
  return [];
};

function* main(g: Game): Play<"battle" | "end"> {
  yield* window(g);
  const me = g.table.active;
  for (;;) {
    const actions = available(g, me);
    const leave: Option[] = [{ kind: "end", label: "end turn", data: {} }];
    if (g.table.phase === "main 1" && g.table.turn > 1 && g.allows({ type: "phase", name: "battle" })) {
      leave.unshift({ kind: "battle", label: "battle phase", data: {} });
    }
    const [at] = yield* pick(me, "main", [...actions.map((a) => a.option), ...leave]);
    const action = actions[at!];
    if (!action) {
      const { activated } = g.table;
      yield* window(g);
      // If anybody responds to that, the phase goes on.
      if (g.table.activated !== activated) continue;
      return leave[at! - actions.length]!.kind as "battle" | "end";
    }
    yield* window(g, "open", yield* action.run());
  }
}

const canTribute = (g: Game, id: Id): boolean =>
  g.allows({ type: "move", id, to: "grave", how: "tribute", forSummon: true });

/** How many tributes this monster can count as. */
const worth = (g: Game, id: Id): number =>
  Math.max(1, ...g.face(id).abilities.map((a) => (a.kind === "tribute" ? a.worth : 1)));

const tributes = (level: number): number => (level < 5 ? 0 : level < 7 ? 1 : 2);

function available(g: Game, me: Player): Action[] {
  const actions: Action[] = [];
  const { turn, spent } = g.table;
  const add = (kind: string, id: Id, run: () => Play<Fired[]>) =>
    actions.push({ option: card(g, id, me, kind), run });
  const mine = controlled(g, me, "monster");
  const given = mine.filter((id) => canTribute(g, id));

  for (const id of g.zone("hand", me)) {
    const face = g.face(id);
    if (isMonster(face) && face.level !== null && !spent.includes("summon")) {
      const usual = tributes(face.level);
      const can = (need: number) =>
        need ? given.reduce((n, m) => n + worth(g, m), 0) >= need : places(g, me, "monster").length > 0;
      const offer = (kind: string, how: "normal" | "set", need: number) => {
        if (can(need) && g.allows({ type: "attempt", id, how, player: me })) add(kind, id, () => fromHand(g, me, id, how, need));
      };
      for (const [kind, how] of [["summon", "normal"], ["set", "set"]] as const) {
        const free = face.abilities.some((a) =>
          a.kind === "no tributes" && (how === "normal" || a.sets) && a.if({ g, self: id, you: me }));
        offer(kind, how, free ? 0 : usual);
        // Its player may use tributes even so.
        if (free && usual) offer(`tribute ${kind}`, how, usual);
      }
    } else if ((isSpell(face) || isTrap(face)) && places(g, me, "spell", id).length &&
      g.allows({ type: "move", id, to: "spell", as: me, state: { down: true } })) {
      add("set", id, plain(() => toSpells(g, me, id, { down: true })));
    }
  }
  for (const id of mine) {
    const { down, pos, arrived, turned, attacked } = g.thing(id)!.state;
    if ([arrived, turned, attacked?.turn].includes(turn)) continue;
    if (!down) {
      if (isLink(g.face(id))) continue;
      const to: Position = pos === "attack" ? "defence" : "attack";
      add(`to ${to}`, id, plain(() => g.do({ type: "turn over", id, pos: to })));
    } else if (g.allows({ type: "attempt", id, how: "flip", player: me })) {
      add("flip", id, () => trySummon(g, me, "flip",
        { type: "flip", id, pos: "attack", summon: true }));
    }
  }
  for (const id of g.zone("hand", me)) {
    const s: Scope = { g, self: id, you: me };
    const way = g.face(id).abilities.find((a) => a.kind === "procedure" && a.if(s) && a.cost?.can(s) !== false) as
      Extract<Ability, { kind: "procedure" }> | undefined;
    if (!way) continue;
    if (!g.allows({ type: "attempt", id, how: "special", player: me })) continue;
    if (!g.allows({ type: "summon", id, how: "special", as: me, pos: "attack", own: true })) continue;
    add("special summon", id, function* () {
      if (way.cost) yield* way.cost.pay(s);
      const pos = yield* position(me);
      const where = yield* place(g, me, "monster", id);
      return yield* trySummon(g, me, "special", { type: "summon", id, how: "special", as: me, pos, own: true, ...where });
    });
  }
  for (const way of makeable(g, me)) add(way.how, way.id, () => make(g, me, way));
  const swing = pendulum(g, me);
  if (swing.ready.length) add("pendulum", swing.left!, () => swingIn(g, me, swing.ready));
  for (const use of uses(g, me)) {
    if (usable(g, me, use)) add("activate", use.id, plain(() => activate(g, me, use)));
  }
  return actions;
}

function* fromHand(g: Game, me: Player, id: Id, how: "normal" | "set", need: number): Play<Fired[]> {
  yield* g.do({ type: "spend", what: "summon" });
  if (need) {
    const paid: Id[] = [];
    for (let left = need; left > 0; left -= worth(g, paid.at(-1)!)) {
      // The last one has to leave a place for the monster, which one in an extra zone may not.
      const rest = controlled(g, me, "monster").filter((m) => !paid.includes(m) && canTribute(g, m) &&
        (worth(g, m) < left || places(g, me, "monster", id, [...paid, m]).length > 0));
      paid.push(...(yield* choose(g, me, "tribute", rest)));
    }
    yield* g.do(...paid.map((t) => ({ type: "move", id: t, to: "grave", how: "tribute", forSummon: true }) as const));
  }
  const pos = how === "set" ? "defence" : "attack";
  const where = yield* place(g, me, "monster", id);
  return yield* trySummon(g, me, how, { type: "summon", id, how, as: me, pos, ...where });
}

interface Makeable {
  readonly id: Id;
  readonly how: Made;
  /** Each of these is enough to summon it. */
  readonly sets: readonly (readonly Id[])[];
}

/** What this player could summon from the extra deck with the monsters they have. */
export const makeable = (g: Game, you: Player): Makeable[] =>
  g.zone("extra", you).flatMap((id) => (g.face(id).abilities as readonly Ability[]).flatMap((a) => {
    if (a.kind !== "made" || !g.allows({ type: "attempt", id, how: a.how, player: you })) return [];
    const sets = a.sets({ g, self: id, you }).filter((set) => places(g, you, "monster", id, set).length > 0 &&
      (a.how !== "synchro" || set.every((m) => lets(g, m, you, id, set))));
    return sets.length ? [{ id, how: a.how, sets }] : [];
  }));

/** Whether a monster's own text lets it be used with these for this Synchro Summon. */
const lets = (g: Game, m: Id, you: Player, made: Id, set: readonly Id[]): boolean =>
  g.face(m).abilities.every((a) => a.kind !== "synchro limit" || a.ok({ g, self: m, you }, made, set));

/** Every way to pick one of these cards for each name. */
function matching(g: Game, names: readonly string[], from: readonly Id[]): Id[][] {
  const nameOf = (id: Id) => (onField(g.thing(id)!.zone) && g.thing(id)!.state.down ? printed(g, id) : g.face(id)).name;
  const sets = names.reduce<Id[][]>((all, name) =>
    all.flatMap((set) => from.filter((id) => !set.includes(id) && nameOf(id) === name).map((id) => [...set, id])), [[]]);
  // Two copies of one card can be picked in either order.
  return [...new Map(sets.map((set) => [set.toSorted((a, b) => a - b).join(), set])).values()];
}

/** The Fusion Monsters this player could make from the monsters in their hand and on their field. */
export const fusable = (g: Game, you: Player): Makeable[] => {
  const from = [...g.zone("hand", you), ...controlled(g, you, "monster")]
    .filter((id) => isMonster(printed(g, id)) && g.allows({ type: "move", id, to: "grave", how: "material" }));
  return g.zone("extra", you).flatMap((id) => {
    const { materials } = g.face(id);
    if (!materials || !g.allows({ type: "attempt", id, how: "fusion", player: you })) return [];
    const sets = matching(g, materials, from).filter((set) => places(g, you, "monster", id, set).length > 0);
    return sets.length ? [{ id, how: "fusion", sets }] : [];
  });
};

/** Summons a monster from the extra deck. If `sure`, nobody gets a chance to negate it. */
export function* make(g: Game, me: Player, { id, how, sets }: Makeable, sure = false): Play<Fired[]> {
  const options = sets.map((set) =>
    ({ kind: "materials", label: set.map((m) => g.face(m).name).join(" + "), data: { ids: set } }));
  const used = sets[sets.length > 1 ? (yield* pick(me, "materials", options))[0]! : 0]!;
  const pos = how === "link" ? "attack" : yield* position(me);
  yield* g.do(...used.map((m): Event => how === "xyz"
    ? { type: "move", id: m, to: "material", state: { linked: id } }
    : { type: "move", id: m, to: "grave", how: "material" }));
  const where = yield* place(g, me, "monster", id);
  const summon = { type: "summon", id, how, as: me, pos, ...where } as const;
  if (!sure) return yield* trySummon(g, me, how, summon);
  yield* g.do(summon);
  return [];
}

/** This player's left scale, and what they could Pendulum Summon now. */
function pendulum(g: Game, me: Player): { left?: Id; ready: Id[] } {
  const scales = controlled(g, me, "spell")
    .filter((id) => inScale(g.thing(id)!) && g.thing(id)!.state.live)
    .toSorted((a, b) => g.thing(a)!.state.place! - g.thing(b)!.state.place!);
  if (scales.length < 2 || g.table.spent.includes("pendulum")) return { ready: [] };
  const [low, high] = scales.map((id) => g.face(id).scale!).toSorted((a, b) => a - b) as [number, number];
  const ready = [...g.zone("hand", me), ...g.zone("extra", me).filter((id) => g.thing(id)!.state.up)].filter((id) => {
    const face = g.face(id);
    // An Xyz Monster has a rank and no level.
    return isMonster(face) && !face.kinds.includes("Xyz") && face.level !== null &&
      face.level > low && face.level < high &&
      g.allows({ type: "attempt", id, how: "pendulum", player: me }) &&
      g.allows({ type: "summon", id, how: "pendulum", as: me, pos: "attack" });
  });
  return { left: scales[0]!, ready };
}

/** Summons any number of these at once. */
function* swingIn(g: Game, me: Player, ready: readonly Id[]): Play<Fired[]> {
  yield* g.do({ type: "spend", what: "pendulum" });
  const isBack = (id: Id) => g.thing(id)!.zone === "extra";
  const back = ready.find(isBack);
  // Monsters from the hand can go to `own`, and those from the extra deck only to `open`,
  // of which one at most can be a shared place.
  const own = places(g, me, "monster");
  const open = back === undefined ? [] : places(g, me, "monster", back);
  const fits = (ids: readonly Id[], taken: readonly number[] = []): boolean => {
    const free = (at: readonly number[]) => at.filter((n) => !taken.includes(n));
    const backs = ids.filter(isBack).length;
    const shared = backs && !taken.some((n) => n > 4) && free(open).some((n) => n > 4) ? 1 : 0;
    return backs <= free(open).filter((n) => n < 5).length + shared &&
      ids.length - backs <= free(own).length && ids.length <= free(own).length + shared;
  };
  const chosen: Id[] = [];
  for (;;) {
    const more = ready.filter((id) => !chosen.includes(id) && fits([...chosen, id]));
    if (!more.length) break;
    const enough = chosen.length ? [{ kind: "pass", label: "no more", data: {} }] : [];
    const [at] = yield* pick(me, "pendulum", [...more.map((id) => card(g, id, me)), ...enough]);
    if (at === more.length) break;
    chosen.push(more[at!]!);
  }
  const order = [...chosen.filter(isBack), ...chosen.filter((id) => !isBack(id))];
  const taken: number[] = [];
  const events: EventOf<"summon">[] = [];
  for (const [i, id] of order.entries()) {
    const free = (isBack(id) ? open : own)
      .filter((n) => !taken.includes(n) && fits(order.slice(i + 1), [...taken, n]));
    const pos = yield* position(me);
    const where = yield* place(g, me, "monster", id, free);
    taken.push(where.place!);
    events.push({ type: "summon", id, how: "pendulum", as: me, pos, ...where });
  }
  return yield* trySummon(g, me, "pendulum", ...events);
}

/** Summons, after giving both players a chance to negate it. */
function* trySummon(
  g: Game, player: Player, how: How, ...events: readonly (EventOf<"summon"> | EventOf<"flip">)[]
): Play<Fired[]> {
  if (how === "set") {
    yield* g.do(...events);
    return [];
  }
  const tried = yield* g.do(...events.map(({ id }) => ({ type: "attempt", id, how, player }) as const));
  // What was paid can bring back a rule against it, as using Jinzo as material does.
  if (!tried.length) return [];
  const held = yield* window(g, "summon");
  const { negated } = g.table.attempt!;
  yield* g.do({ type: "attempt over" });
  if (!negated) yield* g.do(...events);
  return held;
}

// Battle ---------------------------------------------------------------------

const fights = (g: Game, id: Id): boolean => {
  const thing = g.thing(id);
  return thing?.zone === "monster" && !thing.state.down && thing.state.pos === "attack" &&
    thing.controller === g.table.active;
};

const foes = (g: Game): Id[] => controlled(g, other(g.table.active), "monster");

const has = (g: Game, id: Id, kind: Ability["kind"]): boolean =>
  g.face(id).abilities.some((a) => a.kind === kind);

/** Everything this monster could attack, or turn its present attack to. `null` is the other player. */
const aims = (g: Game, id: Id, again = false): (Id | null)[] => {
  const { attacked } = g.thing(id)!.state;
  const targets = attacked?.turn === g.table.turn ? attacked.targets : [];
  const before = again ? targets.slice(0, -1) : targets;
  if (before.length && (before.includes(null) || !has(g, id, "attacks all"))) return [];
  const there: (Id | null)[] = foes(g).filter((f) => !before.includes(f));
  if (!before.length && (!there.length || has(g, id, "direct"))) there.push(null);
  return there.filter((target) => g.allows({ type: "attack", id, target }));
};

function* battlePhase(g: Game): Play {
  yield* phase(g, "battle");
  yield* attacks(g);
  yield* window(g, "battle end");
}

/** Attacks until the player stops, or something ends the Battle Phase. */
function* attacks(g: Game): Play {
  yield* window(g);
  const me = g.table.active;
  for (;;) {
    const choices = controlled(g, me, "monster")
      .filter((id) => fights(g, id))
      .flatMap((id) => aims(g, id).map((target) => ({ id, target })));
    const options = choices.map(({ id, target }) => aimed(g, me, id, target));
    const [at] = options.length
      ? yield* pick(me, "attack", [...options, { kind: "end", label: "end battle", data: {} }]) : [0];
    const chosen = choices[at!];
    if (!chosen) {
      const before = g.table.activated[other(me)];
      yield* window(g);
      // If the other player responds to that, attacks can go on. ygopro does the same.
      if (g.table.activated[other(me)] === before) return;
      continue;
    }
    yield* attack(g, chosen.id, chosen.target);
    const { last } = g.table.battle!;
    yield* g.do({ type: "battle over" });
    yield* window(g);
    if (last) return void (yield* window(g));
  }
}

const aimed = (g: Game, me: Player, id: Id, target: Id | null): Option => ({
  kind: "attack",
  label: `${g.face(id).name} -> ${target === null ? "player" : card(g, target, me).label}`,
  data: { attacker: id, target },
});

function* attack(g: Game, id: Id, target: Id | null): Play {
  let before = foes(g);
  yield* g.do({ type: "attack", id, target });
  for (;;) {
    yield* window(g);
    const { negated, target: aim } = g.table.battle!;
    if (negated || !fights(g, id) || !g.allows({ type: "damage step", id, target: aim })) return;
    const now = foes(g);
    if (now.length === before.length && now.every((f) => before.includes(f))) break;
    before = now;
    // The other side's monsters changed, so the attack is chosen again.
    const again = aims(g, id, true);
    const stop = { kind: "stop", label: "do not attack", data: {} };
    const options = [...again.map((t) => aimed(g, g.table.active, id, t)), stop];
    const [at] = yield* pick(g.table.active, "attack again", options);
    if (at === again.length) return;
    yield* g.do({ type: "aim", target: again[at!]! });
  }
  yield* damageStep(g, id);
}

function* damageStep(g: Game, id: Id): Play {
  const { target } = g.table.battle!;
  const there = () => fights(g, id) && (target === null || g.thing(target)?.zone === "monster");
  yield* g.do({ type: "damage step", id, target });
  yield* window(g, "damage");
  if (!there()) return;
  let held: Fired[] = [];
  if (target !== null && g.thing(target)!.state.down) {
    yield* g.do({ type: "flip", id: target, pos: "defence" });
    held = yield* settle(g); // these wait until the damage is done
  }
  yield* window(g, "damage");
  if (there()) {
    yield* window(g, "calculation");
    if (there()) yield* fight(g, id, target);
  }
  yield* window(g, "damage", held);
  const lost = g.all("monster").filter((m) => g.thing(m)!.state.doomed);
  if (lost.length) yield* g.do({ type: "destroy all", ids: lost, battle: true });
  const saved = lost.filter((m) => g.thing(m));
  yield* g.do(...saved.map((m) => ({ type: "doom", id: m, saved: true }) as const));
  yield* window(g, "damage");
}

function* fight(g: Game, id: Id, target: Id | null): Play {
  const me = g.table.active;
  const foe = other(me);
  const mine = g.face(id).atk ?? 0;
  const events: Event[] = [];
  const hurt = (player: Player, amount: number, source: Id) =>
    events.push({ type: "damage", player, amount, source, battle: true });
  const beat = (loser: Id) => {
    if (g.allows({ type: "destroy", id: loser, battle: true })) events.push({ type: "doom", id: loser });
  };
  if (target === null) hurt(foe, mine, id);
  else {
    const defends = g.thing(target)!.state.pos === "defence";
    const theirs = (defends ? g.face(target).def : g.face(target).atk) ?? 0;
    if (mine > theirs) {
      beat(target);
      if (!defends || has(g, id, "pierces")) hurt(foe, mine - theirs, id);
    } else if (theirs > mine) {
      if (!defends) beat(id);
      hurt(me, theirs - mine, target);
    } else if (!defends && mine > 0) {
      beat(id);
      beat(target);
    }
  }
  yield* g.do(...events, { type: "fought" });
}
