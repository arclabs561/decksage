// The order things happen in: turns, priority, playing cards, costs, battle.

import type { Decision, Option } from "../core/core.ts";
import { parseCost } from "./facts.ts";
import {
  has, isChant, isJResonator, isJRuler,
} from "./rules.ts";
import type {
  Ability, Act, Aim, Battle, Cost, Event, Fired, Game, Id, Item, Own, Phase, Play, Player, Ref, Script,
  Target, Zone,
} from "./types.ts";
import { other, playerOf, playerRef } from "./types.ts";

export class Over extends Error {}

const LARGEST_HAND = 7;

const pick = function* (
  player: Player, kind: string, options: readonly Option[], least = 1, most = 1,
): Play<readonly number[]> {
  const decision: Decision = { player, kind, options, least, most };
  return yield decision;
};

const own = <K extends Own["kind"]>(g: Game, id: Id, kind: K): Extract<Own, { kind: K }>[] =>
  (g.face(id).abilities as readonly Ability[]).filter(
    (a): a is Extract<Own, { kind: K }> => a.kind === kind,
  );

export const controlled = (g: Game, player: Player, zone: Zone = "field"): Id[] =>
  g.all(zone).filter((id) => g.thing(id)!.controller === player);

// Turns [500] ----------------------------------------------------------------

export function* turn(g: Game): Play {
  yield* g.do({ type: "turn" });
  const me = g.table.active;

  yield* phase(g, "draw");
  if (g.table.turn > 1) {
    yield* priority(g);
    yield* g.do({ type: "draw", player: me });
    yield* priority(g);
  }
  if (g.table.turn > 2) {
    yield* phase(g, "recovery");
    yield* priority(g);
    const mine = (["field", "stones", "ruler"] as const).flatMap((z) => controlled(g, me, z));
    const rested = mine.filter((id) => g.thing(id)!.state.rested);
    yield* g.do(...rested.map((id) => ({ type: "recover", id }) as const));
  }
  yield* phase(g, "main");
  yield* g.do({ type: "expire", until: `main ${me}` });
  while ((yield* priority(g, true)) === "battle") yield* battle(g);

  yield* phase(g, "end");
  yield* priority(g);
  for (;;) {
    yield* g.do({ type: "clean" });
    const hand = g.zone("hand", me);
    const extra = hand.length - LARGEST_HAND;
    if (extra > 0) {
      const gone = yield* pick(me, "discard", hand.map((id) => card(g, id)), extra, extra);
      yield* g.do(...gone.map((i) => ({ type: "discard", id: hand[i]! }) as const));
    }
    if (!g.anyFired && !broken(g).length) return;
    yield* priority(g);
  }
}

function* phase(g: Game, name: Phase): Play {
  yield* g.do({ type: "phase", name });
}

// Priority and the chase [600] -----------------------------------------------

/** Runs until both players pass on an empty chase, or a battle starts. */
function* priority(g: Game, main = false): Play<"battle" | void> {
  let player = g.table.active;
  let passes = 0;
  for (;;) {
    yield* settle(g);
    const actions = available(g, player, main);
    let act = actions[0]!;
    if (actions.length > 1) {
      const [chosen] = yield* pick(player, "priority", actions.map((a) => a.option));
      act = actions[chosen!]!;
    }
    if (act.option.kind === "battle") return "battle";
    if (act.run) {
      // An action that turns out to be impossible is taken back, and it does
      // not count as a pass [903.2].
      yield* g.attempt(act.run);
      passes = 0;
      continue;
    }
    player = other(player);
    if (++passes < 2) continue;
    const top = g.all("chase").at(-1);
    if (top === undefined) return;
    yield* resolve(g, top);
    player = g.table.active;
    passes = 0;
  }
}

/** Rule processes, then triggered abilities, until there are neither [603, 1200]. */
function* settle(g: Game): Play {
  for (;;) {
    for (let fixes = broken(g); fixes.length; fixes = broken(g)) {
      const done = yield* g.do(...fixes);
      if (!done.length) break;
    }
    if (g.table.lost.length) throw new Over();
    if (!g.anyFired) return;
    const fired = g.takeFired();
    for (const player of [g.table.active, other(g.table.active)]) {
      yield* chaseTriggers(g, player, fired.filter((f) => f.you === player));
    }
  }
}

/** What the rules put right on their own [1202-1205]. */
function broken(g: Game): Event[] {
  const fixes: Event[] = [];
  for (const player of [0, 1] as const) {
    if (g.table.life[player] <= 0 && !g.table.lost.some((l) => l.player === player)) {
      fixes.push({ type: "lose", player, reason: "no life left" });
    }
  }
  for (const id of g.all("field")) {
    const face = g.face(id);
    const { damage = 0, counters = {} } = g.thing(id)!.state;
    const pairs = Math.min(counters["+100/+100"] ?? 0, counters["-100/-100"] ?? 0);
    if (pairs) {
      fixes.push({ type: "counters", id, name: "+100/+100", change: -pairs });
      fixes.push({ type: "counters", id, name: "-100/-100", change: -pairs });
    }
    if (!isJResonator(face) || face.def === null) continue;
    if (face.def <= 0) {
      if (isJRuler(face)) fixes.push({ type: "destroy", id });
      else fixes.push({ type: "move", id, to: "graveyard" });
    } else if (damage >= face.def) fixes.push({ type: "destroy", id });
  }
  return fixes;
}

function* chaseTriggers(g: Game, player: Player, fired: readonly Fired[]): Play {
  const left = [...fired];
  while (left.length) {
    let next = 0;
    if (left.length > 1) {
      const options = left.map((f) => ({
        kind: "trigger", label: g.face(f.source).name, data: { id: f.source },
      }));
      [next] = (yield* pick(player, "which trigger first", options)) as [number];
    }
    const [f] = left.splice(next, 1) as [Fired];
    const aim = { g, self: f.source, you: player, x: 0 };
    yield* g.attempt(function* () {
      const chosen = yield* choose(aim, f.ability.script);
      if (!chosen) return false;
      const item: Item = {
        what: "ability", script: f.ability.script, source: f.source, x: 0, from: null,
        awakened: g.known(f.source).state.awakened ?? false, event: f.event, ...chosen,
      };
      const { source } = item;
      yield* g.do({ type: "chase", source, player, item });
      return true;
    });
  }
}

function* resolve(g: Game, id: Id): Play {
  const { controller: you, state } = g.thing(id)!;
  const item = state.item!;
  yield* g.do({ type: "resolve", id });
  if (item.what === "judgment") {
    if (g.thing(item.source)) {
      yield* g.do({ type: "move", id: item.source, to: "field", as: you, state: { side: 1 } });
    }
  } else if (item.script) {
    yield* perform(g, item, you, item.what === "spell" ? id : item.source);
  }
  if (!g.thing(id)) return;
  if (item.what !== "spell") yield* g.do({ type: "fade", id });
  else if (item.script) yield* g.do({ type: "move", id, to: "graveyard" });
  else {
    const { awakened, x, paid = [] } = item;
    yield* g.do({ type: "move", id, to: "field", as: you, state: { awakened, x, paid } });
  }
}

function* perform(g: Game, item: Item, you: Player, self: Id): Play {
  const script = item.script!.modes?.[item.mode]?.script ?? item.script!;
  const aim: Aim = { g, self, you, x: item.x };
  const targets = item.targets.map((refs, i) =>
    refs.filter((ref) => legal(aim, script.targets![i]!, ref)),
  );
  const act: Act = { ...aim, targets, event: item.event, awakened: item.awakened };
  yield* script.run!(act);
}

// Choosing modes and targets [903.2] -----------------------------------------

const legal = (c: Aim, target: Target, ref: Ref): boolean => {
  if (!c.g.allows({ type: "target", id: ref, source: c.self, player: c.you })) return false;
  if (playerOf(ref) !== null) return target.zone === "player" && target.ok(c, ref);
  return c.g.thing(ref as Id)?.zone === target.zone && target.ok(c, ref);
};

const candidates = (c: Aim, target: Target): Ref[] => {
  const all: readonly Ref[] =
    target.zone === "player" ? [playerRef(c.you), playerRef(other(c.you))] : c.g.all(target.zone);
  // A spell cannot aim at itself on the chase.
  return all.filter((ref) => !(target.zone === "chase" && ref === c.self) && legal(c, target, ref));
};

const targetable = (c: Aim, s: Script): boolean =>
  s.modes
    ? s.modes.some((m) => targetable(c, m.script))
    : (s.targets ?? []).every((t) => candidates(c, t).length >= (t.least ?? 1));

function* choose(
  c: Aim, script: Script,
): Play<{ mode: number; targets: readonly (readonly Ref[])[] } | null> {
  let mode = 0;
  let chosen = script;
  if (script.modes) {
    const open = script.modes.map((m, i) => ({ ...m, i })).filter((m) => targetable(c, m.script));
    if (!open.length) return null;
    const options = open.map((m) => ({ kind: "mode", label: m.label, data: { mode: m.i } }));
    const at = options.length > 1 ? (yield* pick(c.you, "mode", options))[0]! : 0;
    mode = open[at]!.i;
    chosen = open[at]!.script;
  }
  const targets: Ref[][] = [];
  for (const target of chosen.targets ?? []) {
    const refs = candidates(c, target);
    const least = target.least ?? 1;
    const most = Math.min(target.most ?? 1, refs.length);
    if (refs.length < least) return null;
    const options = refs.map((ref) => aimed(c.g, ref));
    const forced = refs.length === least;
    const at = forced ? refs.map((_, i) => i) : yield* pick(c.you, "target", options, least, most);
    targets.push(at.map((i) => refs[i]!));
  }
  return { mode, targets };
}

const aimed = (g: Game, ref: Ref): Option => {
  const player = playerOf(ref);
  if (player !== null) return { kind: "player", label: `player ${player}`, data: { player } };
  return card(g, ref as Id);
};

export const card = (g: Game, id: Id): Option => ({
  kind: "card", label: g.face(id).name, data: { id, controller: g.known(id).controller },
});

// Actions a player can take with priority [700] ------------------------------

interface Action {
  readonly option: Option;
  readonly run?: () => Play<boolean>;
}

function available(g: Game, player: Player, main: boolean): Action[] {
  const now = main && player === g.table.active && !g.all("chase").length; // main timing [701.2]
  const actions: Action[] = [{ option: { kind: "pass", label: "pass", data: {} } }];
  if (g.all("chase").length && !g.allows({ type: "answer", player })) return actions;
  const spent = (key: string) => g.table.spent.includes(key);

  const rulers = [...controlled(g, player, "ruler"), ...controlled(g, player).filter((id) =>
    isJRuler(g.face(id)))].filter((id) => !g.thing(id)!.state.rested);
  const judged = g.table.spent.some((key) => key.startsWith("judgment ")); // [710.2]
  if (now && rulers.length && g.zone("stone deck", player).length && !spent("stone") && !judged) {
    actions.push({
      option: { kind: "stone", label: "call a magic stone", data: {} },
      run: function* () {
        const at = rulers.length > 1 ? (yield* pick(player, "which ruler to rest",
          rulers.map((id) => card(g, id))))[0]! : 0;
        yield* spend(g, "stone");
        return (yield* g.do({ type: "stone", player, ruler: rulers[at]! })).length > 0;
      },
    });
  }

  if (now) {
    for (const id of controlled(g, player, "ruler")) {
      const thing = g.thing(id)!;
      const name = g.face(id).name;
      if (thing.state.rested || g.table.astral[thing.owner].includes(name)) continue;
      if (spent(`judgment ${name}`)) continue;
      for (const { cost } of own(g, id, "judgment")) {
        const price = parseCost(cost);
        if (!payment(g, player, price, price.x)) continue;
        actions.push({
          option: { kind: "judgment", label: name, data: { id } },
          run: () => judge(g, player, id, price),
        });
      }
    }
  }

  const seen = new Set<string>();
  const hand = g.zone("hand", player).map((id) => [id, "hand"] as const);
  const left = g.zone("graveyard", player).filter((id) => has(g.face(id), "Remnant"))
    .map((id) => [id, "graveyard"] as const);
  for (const [id, from] of [...hand, ...left]) {
    const face = g.face(id);
    const key = `${from}:${g.thing(id)!.card}`;
    if (seen.has(key) || !face.cost || !(now || has(face, "Quickcast"))) continue;
    seen.add(key);
    if (!playable(g, player, id, reduced(g, player, id, face.cost))) continue;
    actions.push({
      option: { kind: "play", label: face.name, data: { id, from } },
      run: () => play(g, player, id, from),
    });
  }

  for (const id of controlled(g, player)) {
    const thing = g.thing(id)!;
    for (const ability of own(g, id, "activate")) {
      if (ability.rest && (thing.state.rested || !settled(g, id))) continue; // [905.3]
      const price = parseCost(ability.will ?? "");
      if (!payment(g, player, price, 0)) continue;
      const aim: Aim = { g, self: id, you: player, x: 0 };
      const { label, once } = ability;
      const turnly = once && (once === true ? `${id} ${label}` : `${player} ${once}`);
      if (turnly && spent(turnly)) continue;
      if (ability.when && !ability.when(aim)) continue;
      if (ability.price && !ability.price.can(aim)) continue;
      if (!targetable(aim, ability.script)) continue;
      actions.push({
        option: { kind: "activate", label: `${g.face(id).name}: ${label}`, data: { id } },
        run: function* () {
          if (turnly) yield* spend(g, turnly);
          const chosen = yield* choose(aim, ability.script);
          if (!chosen || !(yield* pay(g, player, price, 0))) return false;
          if (ability.rest && !(yield* g.do({ type: "rest", id })).length) return false;
          if (ability.price && !(yield* ability.price.pay(aim))) return false;
          const item: Item = {
            what: "ability", script: ability.script, source: id, x: 0, from: null,
            awakened: false, event: null, ...chosen,
          };
          return (yield* g.do({ type: "chase", source: id, player, item })).length > 0;
        },
      });
    }
  }

  if (now && !spent("battle") && attackers(g).length) {
    actions.push({ option: { kind: "battle", label: "start a battle", data: {} } });
  }
  return actions;
}

function* spend(g: Game, what: string): Play {
  yield* g.do({ type: "spend", what });
}

function scriptOf(g: Game, id: Id): Script | null {
  if (!isChant(g.face(id))) return null;
  const [chant] = own(g, id, "chant");
  if (!chant) throw new Error(`${g.face(id).name} is a chant that says nothing`);
  return chant.script;
}

/** Whether there is some X that can be paid and leaves something to aim at. */
function playable(g: Game, player: Player, id: Id, cost: Cost): boolean {
  if (!g.allows({ type: "play", id, player })) return false;
  const script = scriptOf(g, id);
  for (let x = 0; lives(g, player, id, cost, x).length; x++) {
    if (!script || targetable({ g, self: id, you: player, x }, script)) return true;
    if (!cost.x) break;
  }
  return false;
}

export function* play(
  g: Game, player: Player, id: Id, from: Zone, free = false,
): Play<boolean> {
  const script = scriptOf(g, id);
  const base = free ? parseCost("") : g.face(id).cost!; // [903.2k-2]
  let cost = reduced(g, player, id, base);
  let awakened = false;
  for (const { cost: extra } of own(g, id, "awakening")) {
    const both = reduced(g, player, id, add(base, parseCost(extra)));
    if (!payment(g, player, both, 0)) continue;
    if (yield* yes(player, `awaken ${g.face(id).name}`)) [cost, awakened] = [both, true];
  }
  const moved = yield* g.do({ type: "move", id, to: "chase", as: player });
  const spell = moved.find((e) => e.type === "move")?.now;
  if (spell === undefined) return false;

  const fits = (x: number) => !script || targetable({ g, self: spell, you: player, x }, script);
  const ways = (n: number) => lives(g, player, spell, cost, n);
  const x = cost.x ? yield* chooseX(player, 0, (n) => ways(n).length > 0, fits) : 0;
  const chosen = script ? yield* choose({ g, self: spell, you: player, x }, script)
    : { mode: 0, targets: [] };
  if (!chosen || !(yield* payWithLife(g, player, spell, cost, x))) return false;
  const item: Item = {
    what: "spell", script, source: spell, x, awakened, from, event: null, paid: cost.colours, ...chosen,
  };
  return (yield* g.do({ type: "chase", source: spell, player, item })).length > 0;
}

function* judge(g: Game, player: Player, id: Id, price: Cost): Play<boolean> {
  yield* spend(g, `judgment ${g.face(id).name}`);
  const x = price.x ? yield* chooseX(player, 1, (n) => !!payment(g, player, price, n)) : 0; // X cannot be 0 [705.2a]
  if (!(yield* pay(g, player, price, x))) return false;
  const item: Item = {
    what: "judgment", script: null, source: id, targets: [], mode: 0, x, awakened: false,
    from: null, event: null,
  };
  return (yield* g.do({ type: "chase", source: id, player, item })).length > 0;
}

export function* yes(player: Player, label: string): Play<boolean> {
  const options = [
    { kind: "yes", label, data: {} },
    { kind: "no", label: "no", data: {} },
  ];
  return (yield* pick(player, "may", options))[0] === 0;
}

// Costs ----------------------------------------------------------------------

const add = (a: Cost, b: Cost): Cost => ({
  colours: [...a.colours, ...b.colours], generic: a.generic + b.generic, x: a.x + b.x,
});

/** What is left of a cost after the card's own text makes it cheaper. */
function reduced(g: Game, player: Player, id: Id, cost: Cost): Cost {
  const colours = [...cost.colours];
  for (const { colour, by } of own(g, id, "cheaper")) {
    for (let n = by({ g, self: id, you: player, x: 0 }); n > 0 && colours.includes(colour); n--) {
      colours.splice(colours.indexOf(colour), 1);
    }
  }
  return { ...cost, colours };
}

function* chooseX(
  player: Player, least: number, can: (x: number) => boolean,
  fits: (x: number) => boolean = () => true,
): Play<number> {
  const options: Option[] = [];
  for (let x = least; can(x); x++) {
    if (fits(x)) options.push({ kind: "X", label: `X = ${x}`, data: { x } });
  }
  if (!options.length) return least;
  const at = options.length > 1 ? (yield* pick(player, "X", options))[0]! : 0;
  return options[at]!.data["x"] as number;
}

/**
 * Which cards to rest to pay, or null if they cannot. Will coins are gone once
 * used, so they are only used when resting cards is not enough.
 */
function payment(g: Game, player: Player, cost: Cost, x: number): Id[] | null {
  const cards = [...controlled(g, player, "stones"), ...controlled(g, player)];
  const coins = controlled(g, player, "items");
  for (let n = 0; n <= coins.length; n++) {
    const paid = paymentFrom(g, [...cards, ...coins.slice(0, n)], cost, x);
    if (paid) return paid;
  }
  return null;
}

/** Coloured symbols are matched first, and cards that make fewer colours go before the others. */
function paymentFrom(g: Game, cards: readonly Id[], cost: Cost, x: number): Id[] | null {
  const ready = cards
    .filter((id) => !g.thing(id)!.state.rested)
    .map((id) => ({ id, makes: own(g, id, "will").flatMap((w) => w.colours) }))
    .filter((s) => s.makes.length)
    .filter((s) => g.thing(s.id)!.zone !== "field" || settled(g, s.id))
    .sort((a, b) => a.makes.length - b.makes.length || a.id - b.id);
  const generic = cost.generic + cost.x * x;
  if (ready.length < cost.colours.length + generic) return null;
  const pays = new Map<Id, number>();
  const place = (symbol: number, tried: Set<Id>): boolean =>
    ready.some(({ id, makes }) => {
      if (tried.has(id) || !makes.includes(cost.colours[symbol]!)) return false;
      tried.add(id);
      const held = pays.get(id);
      if (held !== undefined && !place(held, tried)) return false;
      pays.set(id, symbol);
      return true;
    });
  if (!cost.colours.every((_, symbol) => place(symbol, new Set()))) return null;
  const spare = ready.map((s) => s.id).filter((id) => !pays.has(id));
  return [...pays.keys(), ...spare.slice(0, generic)];
}

function* pay(g: Game, player: Player, cost: Cost, x: number): Play<boolean> {
  const cards = payment(g, player, cost, x);
  if (!cards) return false;
  const done = yield* g.do(...cards.map((id) =>
    ({ type: g.thing(id)!.zone === "items" ? "banish" : "rest", id }) as const));
  return done.filter((e) => e.type === "rest" || e.type === "banish").length === cards.length;
}

/** How many {1}s could be paid with life instead: only 0 unless the card says so. */
function lives(g: Game, player: Player, id: Id, cost: Cost, x: number): number[] {
  const [swap] = own(g, id, "life for X");
  const most = swap ? Math.min(cost.x * x, swap.most, Math.floor(g.table.life[player] / swap.each)) : 0;
  return Array.from({ length: most + 1 }, (_, n) => n).filter((n) => payment(g, player, less(cost, n), x));
}
const less = (cost: Cost, n: number): Cost => ({ ...cost, generic: cost.generic - n });

function* payWithLife(g: Game, player: Player, id: Id, cost: Cost, x: number): Play<boolean> {
  const each = own(g, id, "life for X")[0]?.each ?? 0;
  const ways = lives(g, player, id, cost, x);
  const options = ways.map((n) => ({ kind: "life", label: `${n * each} life`, data: { life: n * each } }));
  const n = ways[ways.length > 1 ? (yield* pick(player, "pay with life", options))[0]! : 0];
  if (n === undefined || !(yield* pay(g, player, less(cost, n), x))) return false;
  if (n) yield* g.do({ type: "life", player, change: -n * each });
  return true;
}

/** Lets a player pay for something as it resolves, if they can. */
export function* offer(g: Game, player: Player, cost: string): Play<boolean> {
  const price = parseCost(cost);
  if (!payment(g, player, price, 0)) return false;
  return (yield* yes(player, `pay ${cost}`)) && (yield* pay(g, player, price, 0));
}

// Battle [800] ---------------------------------------------------------------

/** Under its controller since the turn began, or swift. Only J/resonators have to wait [803.3, 905.3]. */
const settled = (g: Game, id: Id): boolean =>
  !isJResonator(g.face(id)) || (g.thing(id)!.state.arrived ?? 0) < g.table.turn || has(g.face(id), "Swiftness");

const fights = (g: Game, id: Id): boolean => {
  const face = g.thing(id)?.zone === "field" ? g.face(id) : null;
  return !!face && isJResonator(face) && face.atk !== null && face.def !== null;
};

const attackers = (g: Game): Id[] =>
  controlled(g, g.table.active).filter(
    (id) => fights(g, id) && !g.thing(id)!.state.rested && settled(g, id) && attacks(g, id).length,
  );

/** Everything this card could attack [803.3]. */
function attacks(g: Game, id: Id): Ref[] {
  const foe = other(g.table.active);
  const cards = controlled(g, foe).filter(
    (at) => fights(g, at) && (g.thing(at)!.state.rested || has(g.face(id), "Precision")),
  );
  return [playerRef(foe), ...cards].filter((target) => g.allows({ type: "attack", id, target }));
}

/** The battle as it stands, or null once either side of it has gone [803.4]. */
function fight(g: Game): Battle | null {
  const { battle, active } = g.table;
  if (!battle) return null;
  const { attacker, target, blocker } = battle;
  if (!fights(g, attacker) || g.thing(attacker)!.controller !== active) return null;
  if (playerOf(target) === null) {
    if (!fights(g, target as Id) || g.thing(target as Id)!.controller === active) return null;
  }
  const blocks = blocker !== null && fights(g, blocker) && g.thing(blocker)!.controller !== active;
  return { ...battle, blocker: blocks ? blocker : null };
}

function* battle(g: Game): Play {
  yield* g.do({ type: "battle", begins: true });
  yield* priority(g);
  yield* steps(g);
  yield* priority(g);
  yield* g.do({ type: "battle", begins: false });
}

function* steps(g: Game): Play {
  yield* priority(g);
  if (!(yield* declareAttack(g))) {
    if (!g.table.answered) yield* spend(g, "battle");
    return;
  }
  yield* priority(g);
  if (!fight(g)) return;
  yield* priority(g);
  if (!fight(g)) return;
  yield* declareBlock(g);
  yield* priority(g);

  const first = fight(g);
  if (!first) return;
  if (has(g.face(first.attacker), "First Strike")) {
    yield* g.do(...strike(g, first), { type: "strike" });
    yield* priority(g);
  }
  const now = fight(g);
  if (!now) return;
  // When a first strike kills the blocker, the attacked card does not take its
  // place: they only battle if the blocker left before any damage [804.5b].
  const facing = now.blocker ?? (g.table.battle!.blocker !== null && now.struck ? null : now.target);
  const back = facing !== null && playerOf(facing) === null
    ? [hit(facing as Id, now.attacker, g.face(facing as Id).atk!)]
    : [];
  yield* g.do(...(now.struck ? [] : strike(g, now)), ...back);
  yield* priority(g);
}

const hit = (source: Id, target: Ref, amount: number) =>
  ({ type: "damage", source, target, amount, battle: true }) as const;

/** The attacker's damage. With pierce, the excess goes through [1103]. */
function strike(g: Game, b: Battle): ReturnType<typeof hit>[] {
  const face = g.face(b.attacker);
  const amount = face.atk!;
  if (b.blocker === null) return [hit(b.attacker, b.target, amount)];
  if (!has(face, "Pierce")) return [hit(b.attacker, b.blocker, amount)];
  const left = g.face(b.blocker).def! - (g.thing(b.blocker)!.state.damage ?? 0);
  const taken = Math.min(amount, Math.max(0, left));
  return [
    hit(b.attacker, b.blocker, taken),
    hit(b.attacker, b.target, amount - taken),
  ];
}

function* declareAttack(g: Game): Play<boolean> {
  const options: Option[] = [{ kind: "forfeit", label: "do not attack", data: {} }];
  const choices: { id: Id; target: Ref }[] = [];
  for (const id of attackers(g)) {
    for (const target of attacks(g, id)) {
      const at = playerOf(target) !== null;
      const name = g.face(id).name;
      options.push({
        kind: at ? "attack player" : "attack resonator",
        label: at ? name : `${name} -> ${g.face(target as Id).name}`,
        data: { attacker: id, target },
      });
      choices.push({ id, target });
    }
  }
  if (!choices.length) return false;
  const [at] = yield* pick(g.table.active, "attack", options);
  if (at === 0) return false;
  return (yield* g.do({ type: "attack", ...choices[at! - 1]! })).length > 0;
}

function* declareBlock(g: Game): Play {
  const b = fight(g)!;
  const player = other(g.table.active);
  const flying = has(g.face(b.attacker), "Flying");
  const blockers = controlled(g, player).filter(
    (id) =>
      fights(g, id) && !g.thing(id)!.state.rested && id !== b.target &&
      (!flying || has(g.face(id), "Flying")) && g.allows({ type: "block", id }),
  );
  if (!blockers.length) return;
  const options = blockers.map((id) => ({ ...card(g, id), kind: "block" }));
  const none = { kind: "no block", label: "do not block", data: {} };
  const [at] = yield* pick(player, "block", [none, ...options]);
  if (at! > 0) yield* g.do({ type: "block", id: blockers[at! - 1]! });
}
