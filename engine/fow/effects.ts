// What cards are written with: common abilities, things to aim at, and verbs.
// A card program needs only this file. Every verb proposes events; none of them
// touches the board, so other cards always get their say.

import { card as option, controlled, offer, play, yes } from "./play.ts";
import { has, isJResonator, isJRuler, isResonator, isSolo, totalCost } from "./rules.ts";
import type {
  Ability, Act, Aim, Event, EventOf, Face, Forbid, Id, Own, Play, Player, Price, Program, Ref, Replace,
  Scope, Script, State, Static, Target, Trigger, Zone,
} from "./types.ts";
import { other, playerOf, playerRef } from "./types.ts";

export { has, isJResonator, isJRuler, isResonator, other, playerOf, playerRef, totalCost };
export { isChant } from "./rules.ts";
export type { Ability, Act, Aim, Event, EventOf, Face, Id, Play, Player, Program, Ref, Script };

// Cards ----------------------------------------------------------------------

export const card = (...front: readonly Ability[]): Program => ({ front, back: [] });
export const ruler = (
  front: readonly Ability[], ...back: readonly Ability[]
): Program => ({ front, back });
export const chant = (script: Script, ...rest: readonly Ability[]): Program =>
  card({ kind: "chant", script }, ...rest);

// Abilities ------------------------------------------------------------------

const keyword = (name: string): Own => ({ kind: "keyword", name });
export const flying = keyword("Flying");
export const pierce = keyword("Pierce");
export const precision = keyword("Precision");
export const firstStrike = keyword("First Strike");
export const swiftness = keyword("Swiftness");
export const quickcast = keyword("Quickcast");

/** May be played from the graveyard, and then never goes back there [1115]. */
export const remnant: readonly Ability[] = [
  keyword("Remnant"),
  {
    kind: "replace",
    zones: ["chase"],
    when: (s, e) =>
      e.type === "move" && e.id === s.self && e.to !== "removed" &&
      s.g.thing(s.self)?.state.item?.from === "graveyard",
    *instead(s) {
      return [{ type: "move", id: s.self, to: "removed" }];
    },
  },
];

/** Whatever damage this deals, you gain that much life [1135]. */
export const drain: readonly Ability[] = [
  keyword("Drain"),
  {
    kind: "trigger",
    when: (s, e) => e.type === "damage" && e.source === s.self,
    script: { run: function* (c) {
      yield* c.g.do({ type: "life", player: c.you, change: (c.event as EventOf<"damage">).amount });
    } },
  },
];

/** Whatever this card damages in the field is destroyed [1138]. */
export const bane: readonly Ability[] = [
  keyword("Bane"),
  {
    kind: "trigger",
    when: (s, e) =>
      e.type === "damage" && e.source === s.self && playerOf(e.target) === null &&
      isJResonator(s.g.face(e.target as Id)),
    script: {
      run: function* (c) { yield* destroy(c, [(c.event as EventOf<"damage">).target as Id]); },
    },
  },
];

/** The other player cannot aim at this with these [1120]. */
export const barrier = (against: (source: Face) => boolean): readonly Ability[] => [
  keyword("Barrier"),
  {
    kind: "forbid",
    when: (s, e) =>
      e.type === "target" && e.id === s.self && e.player !== s.you && against(s.g.face(e.source)),
  },
];

export const counters = (c: Pick<At, "g">, id: Id, name: string): number =>
  c.g.known(id).state.counters?.[name] ?? 0;
export const limitCounters = (c: At, id = c.self): number => counters(c, id, "limit");

/** Enters with this many counters, or X, and loses one whenever it attacks or blocks [1118]. */
export const limit = (count: number | "X"): readonly Ability[] => [
  keyword("Limit"),
  {
    kind: "enters",
    change: (state) => {
      const had = state.counters ?? {};
      const more = count === "X" ? state.x ?? 0 : count;
      return { ...state, counters: { ...had, limit: (had["limit"] ?? 0) + more } };
    },
  },
  {
    kind: "trigger",
    when: (s, e) => (e.type === "attack" || e.type === "block") && e.id === s.self && counters(s, s.self, "limit") > 0,
    script: { run: (c) => addCounters(c, [c.self], "limit", -1) },
  },
];

/** While this is on the chase, nobody can play anything after it [1008]. */
export const cannotChase = (when: (s: Scope) => boolean = () => true): Ability => ({
  kind: "forbid",
  zones: ["chase"],
  when: (s, e) => e.type === "answer" && when(s),
});

export const lifeForX = (each: number, most: number): Ability =>
  ({ kind: "life for X", each, most: most / each });

/** Costs this much less will of one colour to play. */
export const cheaper = (colour: string, by: (c: Aim) => number): Ability =>
  ({ kind: "cheaper", colour, by });

/** Text the card has only while something is so. */
const textWhile = (when: (s: Scope) => boolean, abilities: readonly Ability[]): Static => ({
  kind: "static",
  layer: "grant",
  affects: (s, id) => id === s.self && when(s),
  change: (_, face) => ({ ...face, abilities: [...face.abilities, ...abilities] }),
});

/** While its controller has a single ruler [1308]. */
export const solo = (...abilities: readonly Ability[]): Static =>
  textWhile((s) => isSolo(s.g, s.you), abilities);
/** While it is ordered [1149]. */
export const revolution = (...abilities: readonly Ability[]): readonly Ability[] => [
  keyword("Revolution"), textWhile((s) => s.g.thing(s.self)!.state.ordered === true, abilities),
];

/** How many different keyword abilities it has [1102]. */
export const keywords = (f: Face): number =>
  new Set(f.abilities.flatMap((a) => (a.kind === "keyword" ? [a.name] : []))).size;

export const judgment = (cost: string): Ability => ({ kind: "judgment", cost });
export const awakening = (cost: string): Ability => ({ kind: "awakening", cost });
export const will = (...colours: readonly string[]): Ability => ({ kind: "will", colours });

type Activate = Extract<Own, { kind: "activate" }>;
/** An ability its controller can play whenever they have priority [905]. */
export const activate = (
  label: string, cost: Pick<Activate, "will" | "rest" | "price" | "when" | "once">, script: Script,
): Ability => ({ kind: "activate", label, ...cost, script });
export const banishThis: Price = {
  can: () => true,
  pay: function* (c) {
    return (yield* c.g.do({ type: "banish", id: c.self })).length > 0;
  },
};

export const removeCounter = (name: string): Price => ({
  can: (c) => (c.g.thing(c.self)?.state.counters?.[name] ?? 0) > 0,
  pay: function* (c) {
    return (yield* c.g.do({ type: "counters", id: c.self, name, change: -1 })).length > 0;
  },
});
export const yourTurn = (c: Aim): boolean => c.g.table.active === c.you;

/** When the card enters the field [1140]. */
export const enter = (
  script: Script, when: (s: Scope, e: EventOf<"move">) => boolean = () => true,
): Trigger => ({
  kind: "trigger",
  script,
  when: (s, e) => e.type === "move" && e.to === "field" && e.now === s.self && when(s, e),
});

/** When the card enters the field, if these colours were spent to play it. */
export const enterPaid = (colours: readonly string[], script: Script): Trigger =>
  enter(script, (s) => colours.every((x) => s.g.thing(s.self)!.state.paid?.includes(x)));

/** When the card enters the field after its [Awakening] cost was paid [1110]. */
export const awakened = (script: Script): Trigger =>
  enter(script, (s) => s.g.thing(s.self)!.state.awakened === true);

/** When the card leaves the field, wherever it goes. */
export const leaves = (script: Script, to: (zone: Zone) => boolean = () => true): Trigger => ({
  kind: "trigger",
  script,
  when: (s, e) =>
    e.type === "move" && e.id === s.self && to(e.to) && s.g.known(s.self).zone === "field",
});
/** When the card is put into a graveyard from the field. */
export const buried = (script: Script): Trigger => leaves(script, (zone) => zone === "graveyard");

export const attacks = (script: Script): Trigger => ({
  kind: "trigger",
  script,
  when: (s, e) => e.type === "attack" && e.id === s.self,
});

/** Raises or lowers ATK and DEF for as long as the card is there. */
export const adjust = (
  affects: (s: Scope, id: Id, face: Face) => boolean, atk: Amount, def = atk,
): Static => ({
  kind: "static",
  layer: "adjust",
  affects: (s, id, face) => s.g.thing(id)!.zone === "field" && affects(s, id, face),
  change: (s, face) => ({
    ...face,
    atk: face.atk === null ? null : face.atk + amount(s, atk),
    def: face.def === null ? null : face.def + amount(s, def),
  }),
});
type Amount = number | ((s: Scope) => number);
const amount = (s: Scope, n: Amount): number => (typeof n === "number" ? n : n(s));
export const itself = (s: Scope, id: Id): boolean => id === s.self;

/** Edits events of one type before they happen. */
export const instead = <K extends Event["type"]>(
  type: K,
  when: (s: Scope, e: EventOf<K>) => boolean,
  edit: (s: Scope, e: EventOf<K>) => Play<readonly Event[]>,
  rank?: string,
): Replace => ({
  kind: "replace",
  ...(rank ? { rank } : {}),
  when: (s, e) => e.type === type && when(s, e as EventOf<K>),
  instead: (s, e) => edit(s, e as EventOf<K>),
});

/** Text on a ruler that works while it is in the ruler area. */
export const asRuler = (ability: Replace): Replace => ({ ...ability, zones: ["ruler"] });

/**
 * The first time in the game that the other player's damage would end it, this
 * much life is left instead, and `then` can add to what happens.
 */
export const surviveOnce = (
  leaves: number, then: (c: At) => Play<readonly Event[]>,
): Replace =>
  instead("damage", (s, e) => {
    const life = s.g.table.life[s.you];
    return e.target === playerRef(s.you) && e.amount >= life &&
      s.g.known(e.source).controller !== s.you && !s.g.table.used.includes(`survive ${s.you}`);
  }, function* (s, e) {
    const used: Event = { type: "spend", what: `survive ${s.you}`, game: true };
    return [{ ...e, leaves }, used, ...(yield* then(s))];
  }, "limit");

/** Stops damage that would be dealt, all of it [1018]. */
export const prevent = (when: (s: Scope, e: EventOf<"damage">) => boolean): Replace =>
  instead("damage", when, function* () { return []; }, "prevent");

// Things to aim at -----------------------------------------------------------

type Test = (c: Aim, face: Face, id: Id) => boolean;
const on = (zone: Zone, is: (f: Face) => boolean, test: Test): Target => ({
  zone,
  ok: (c, ref) => {
    const face = c.g.face(ref as Id);
    return is(face) && test(c, face, ref as Id);
  },
});
export const resonator = (test: Test = () => true): Target => on("field", isResonator, test);
export const jResonator = (test: Test = () => true): Target => on("field", isJResonator, test);
export const inGraveyard = (test: Test): Target => on("graveyard", () => true, test);
export const spell = (test: Test = () => true): Target => on("chase", () => true,
  (c, f, id) => c.g.thing(id)!.state.item?.what === "spell" && test(c, f, id));
export const yours: Test = (c, _, id) => c.g.thing(id)!.controller === c.you;

/** A script's first target, or nothing if it is no longer legal. */
export const target = (c: Act, which = 0): Id[] => (c.targets[which] ?? []) as Id[];

// Verbs ----------------------------------------------------------------------

type At = { readonly g: Scope["g"]; readonly self: Id; readonly you: Player };

/** Everything on the field that passes. */
export const field = (c: At, test: (face: Face, id: Id) => boolean): Id[] =>
  c.g.all("field").filter((id) => test(c.g.face(id), id));
export const mine = (c: At, test: (face: Face, id: Id) => boolean): Id[] =>
  controlled(c.g, c.you).filter((id) => test(c.g.face(id), id));

/** Your rulers that pass. A J-ruler is not a ruler. */
export const rulers = (c: At, test: (face: Face) => boolean = () => true): Id[] =>
  controlled(c.g, c.you, "ruler").filter((id) => test(c.g.face(id)));
/** Your rulers, and your J-rulers. */
export const jRulers = (c: At): Id[] =>
  [...rulers(c), ...mine(c, isJRuler)];

/** Destroys them together, and returns the ones that were. */
export function* destroy(c: At, ids: readonly Id[]): Play<Id[]> {
  const done = yield* c.g.do(...ids.map((id) => ({ type: "destroy", id }) as const));
  return done.flatMap((e) => (e.type === "destroy" ? [e.id] : []));
}

export function* cancel(c: At, ids: readonly Id[]): Play {
  yield* c.g.do(...ids.map((id) => ({ type: "cancel", id }) as const));
}

/** Whether this card's controller pays, given the choice. */
export const pays = (c: At, id: Id, cost: string): Play<boolean> =>
  offer(c.g, c.g.known(id).controller, cost);

/** Damage from the card whose effect this is. */
export function* damage(c: At, refs: readonly Ref[], amount: number): Play {
  yield* c.g.do(...refs.map((to) => ({ type: "damage", source: c.self, target: to, amount }) as const));
}

/** Drawing several cards is drawing one card several times [1009.2]. */
export function* draw(c: At, count: number, player = c.you): Play {
  for (let i = 0; i < count; i++) yield* c.g.do({ type: "draw", player });
}

export function* toHand(c: At, ids: readonly Id[]): Play {
  yield* c.g.do(...ids.map((id) => ({ type: "move", id, to: "hand" }) as const));
}

/** Puts cards into the field under your control, which is not playing them [1041]. */
export function* toField(c: At, ids: readonly Id[]): Play {
  yield* c.g.do(...ids.map((id) => ({ type: "move", id, to: "field", as: c.you }) as const));
}

/** Plays a card for nothing as part of an effect, if it can be played [906.2]. */
export function* playFree(c: At, id: Id): Play<boolean> {
  if (!c.g.allows({ type: "play", id, player: c.you })) return false;
  const from = c.g.thing(id)!.zone as Zone;
  return yield* c.g.attempt(() => play(c.g, c.you, id, from, true));
}

/** Puts a token into the field that is a copy of this card, choices included [1017.2]. */
export function* copyToField(c: At, id: Id, more: State): Play {
  const thing = c.g.thing(id);
  if (!thing) return; // [1017.4]
  const { side = 0, awakened = false, x = 0 } = thing.state;
  const state: State = { side, awakened, x, token: true };
  const [made] = yield* c.g.do({ type: "token", card: thing.card, player: c.you, state });
  if (made?.type !== "token") return;
  yield* c.g.do({ type: "move", id: made.now!, to: "field", as: c.you, state: { ...state, ...more } });
}

export function* toBottom(c: At, ids: readonly Id[]): Play {
  for (const id of ids) yield* c.g.do({ type: "move", id, to: "deck", at: "bottom" });
}

export function* gainControl(c: At, ids: readonly Id[]): Play {
  yield* c.g.do(...ids.map((id) => ({ type: "control", id, player: c.you }) as const));
}

/** The same, but only as long as this card stays in the field [909.9]. */
export function* gainControlWhileHere(c: At, ids: readonly Id[]): Play {
  if (c.g.thing(c.self)?.zone !== "field") return;
  yield* c.g.do(...ids.map((id) => ({ type: "control", id, player: c.you, by: c.self }) as const));
}

export function* addCounters(c: At, ids: readonly Id[], name: string, change: number): Play {
  yield* c.g.do(...ids.map((id) => ({ type: "counters", id, name, change }) as const));
}

/**
 * Cards in your deck that pass, up to this many. You may say you found none, and
 * a card cannot find another of its own name [1014.3, 1014.4].
 */
export function* search(
  c: At, test: (face: Face) => boolean, most = 1, zones: readonly Zone[] = ["deck"],
): Play<Id[]> {
  const found = zones.flatMap((zone) => c.g.zone(zone, c.you)).filter((id) => {
    const face = c.g.face(id);
    return face.name !== c.g.face(c.self).name && test(face);
  });
  // Not in deck order, which would show where they were.
  return yield* choose(c, "search", found.sort((a, b) => a - b), 0, most);
}

export function* shuffle(c: At): Play {
  yield* c.g.do({ type: "shuffle", zone: "deck", player: c.you });
}

/** Puts a ruler you own from outside the game into your ruler area, and says if it did. */
export function* rulerFromOutside(c: At, test: (face: Face) => boolean): Play<boolean> {
  const found = c.g.zone("outside", c.you).filter((id) => {
    const face = c.g.face(id);
    return face.types.includes("Ruler") && !c.g.thing(id)!.state.expelled && test(face);
  });
  const chosen = yield* choose(c, "ruler from outside", found);
  return (yield* c.g.do(...chosen.map((id) => ({ type: "move", id, to: "ruler" }) as const))).length > 0;
}

/** Puts your cards outside the game face up, unless you would have no J/ruler left [1047]. */
export function* expel(c: At, ids: readonly Id[]): Play {
  const left = jRulers(c).some((id) => !ids.includes(id));
  const go = left ? ids : ids.filter((id) => !jRulers(c).includes(id));
  yield* c.g.do(...go.map((id) => ({ type: "move", id, to: "outside", state: { expelled: true } }) as const));
}

/** A token that can be banished for one will of any of these colours [1046]. */
export function* gainWillCoin(c: At, ...colours: readonly string[]): Play {
  const made: Face = {
    name: "Will Coin", types: ["Will Coin"], races: [], attributes: [], cost: null, atk: null, def: null,
    abilities: [will(...colours)],
  };
  yield* c.g.do({ type: "token", card: "", player: c.you, to: "items", state: { token: true, made } });
}

type Until = "turn" | "your next main phase";
/** Has an effect go on for a while, whatever becomes of this card. */
export function* lasting(c: At, until: Until, ability: Static | Replace | Forbid | Trigger): Play {
  const end = until === "turn" ? until : `main ${c.you}`;
  yield* c.g.do({ type: "lasting", effect: { ability, source: c.self, you: c.you, until: end } });
}

/** Changes what these cards are until end of turn. */
export function* untilEndOfTurn(
  c: At, ids: readonly Id[], layer: string, change: (face: Face) => Partial<Face>,
): Play {
  if (!ids.length) return;
  yield* lasting(c, "turn", {
    kind: "static",
    layer,
    affects: (_, id) => ids.includes(id),
    change: (_, face) => ({ ...face, ...change(face) }),
  });
}

/** Doubles what ATK and DEF are now, until end of turn. */
export function* double(c: At): Play {
  if (c.g.thing(c.self)?.zone !== "field") return;
  const { atk, def } = c.g.face(c.self);
  yield* untilEndOfTurn(c, [c.self], "adjust", (f) => ({
    atk: f.atk === null ? null : f.atk + (atk ?? 0),
    def: f.def === null ? null : f.def + (def ?? 0),
  }));
}

export const gain = (...abilities: readonly Ability[]) => (face: Face): Partial<Face> => ({
  abilities: [...face.abilities, ...abilities],
});

export const may = (c: At, label: string): Play<boolean> => yes(c.you, label);

/** Has you choose one of these as the effect resolves. */
export function* chooseOne(c: At, ways: Readonly<Record<string, () => Play>>): Play {
  const labels = Object.keys(ways);
  const options = labels.map((label) => ({ kind: "mode", label, data: {} }));
  const [at] = yield { player: c.you, kind: "mode", options, least: 1, most: 1 };
  yield* ways[labels[at!]!]!();
}

/** Has a player pick some of these cards, and returns them in the order picked. */
export function* choose(
  c: At, kind: string, ids: readonly Id[], least = 1, most = least, player = c.you,
): Play<Id[]> {
  if (ids.length <= least) return [...ids];
  const options = ids.map((id) => option(c.g, id));
  const at = yield { player, kind, options, least, most: Math.min(most, ids.length) };
  return at.map((i) => ids[i]!);
}

/** Has the player put these cards in an order. */
export function* order(c: At, kind: string, ids: readonly Id[]): Play<Id[]> {
  if (ids.length < 2) return [...ids];
  const options = ids.map((id) => option(c.g, id));
  const at = yield { player: c.you, kind, options, least: ids.length, most: ids.length };
  return at.map((i) => ids[i]!);
}

export type { Forbid };
