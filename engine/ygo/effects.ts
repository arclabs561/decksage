// What cards are written with: common abilities, things to target, and verbs.
// A card program needs only this file. Every verb proposes events; none of them
// touches the board, so other cards always get their say.

import { FIELD, beside, column, isFree, isLink, places, pointsAt } from "./board.ts";
import { card as option, fusable, make, makeable, pick, place, position, toSpells, yes } from "./play.ts";
import {
  canTurnDown, controlled, inScale, isMonster, isSpell, isTrap, onField, printed, reaches,
} from "./rules.ts";
import type {
  Ability, Act, Effect, Event, EventOf, Face, Facts, Forbid, How, Id, Item, Made, Play, Player, Position, Program,
  Replace, Scope, Static, Target, Trigger, Zone,
} from "./types.ts";
import { other } from "./types.ts";

export { isMonster, isSpell, isTrap, onField, other, printed };
export type { Ability, Act, Effect, Face, Id, Play, Player, Program, Scope };

// Cards ----------------------------------------------------------------------

/** A spell or trap that leaves once it has done its work. */
export const once = (effect: Effect, ...rest: readonly Ability[]): Program =>
  [{ kind: "card", effect, stays: false }, ...rest];

/** A spell or trap that stays on the field. */
export const stays = (effect: Partial<Effect>, ...rest: readonly Ability[]): Program =>
  [{ kind: "card", effect: { run: function* () {}, ...effect }, stays: true }, ...rest];

/** A spell that is put on a monster, and changes it from there. */
export const equip = (to: Target, ...rest: readonly Ability[]): Program =>
  equipping(to, { kind: "equip" }, rest);

/** The same, for one that is destroyed if its monster stops fitting. */
export const equipOnly = (to: Target, ...rest: readonly Ability[]): Program =>
  equipping(to, { kind: "equip", to }, rest);

/** The same, for one that starts on a monster you control. It stays if that changes hands. */
export const equipYours = (to: Target, ...rest: readonly Ability[]): Program =>
  equipping({ ...to, ok: (s, id) => yours(s, id) && to.ok(s, id) }, { kind: "equip", to }, rest);

const equipping = (to: Target, equipped: Ability, rest: readonly Ability[]): Program =>
  stays({
    targets: [to],
    run: function* (c) {
      for (const id of target(c)) yield* link(c, id);
    },
  }, equipped, ...rest);

// Abilities ------------------------------------------------------------------

type When<K extends Event["type"]> = (s: Scope, e: EventOf<K>) => boolean;

/** An effect that starts a chain when something happens. */
export const on = <K extends Event["type"]>(
  type: K, when: When<K>, effect: Effect, more: { optional?: boolean; zones?: Zone[] } = {},
): Trigger => ({
  kind: "trigger", effect, ...more, when: (s, e) => e.type === type && when(s, e as EventOf<K>),
});

/** Something that just happens, with no chain. */
export const then = <K extends Event["type"]>(
  type: K, when: When<K>, run: (c: Act) => Play,
): Trigger => ({ ...on(type, when, { run }), quiet: true });

/** What happens at once whenever such cards are destroyed, once for all that are destroyed together. */
export const whenDestroyed = (test: (s: Scope, face: Face, id: Id) => boolean, run: (c: Act) => Play): Trigger => ({
  ...then("destroy all", () => true, run),
  // Ones that are banished instead of going to the graveyard are not destroyed as a group.
  when: (s, e) => (e.type === "destroy all" ? e.ids : e.type === "destroy" && e.to === "banished" && !e.battle ? [e.id] : [])
    .some((id) => !s.g.thing(id) && test(s, s.g.face(id), id)),
});

export const flip = (effect: Effect, optional = false): Trigger =>
  on("flip", (s, e) => e.id === s.self, effect, { optional });

/** When this monster is Normal or Special Summoned, which its player may use. */
export const summoned = (effect: Effect): Trigger =>
  on("move", (s, e) => e.now === s.self && e.summon !== undefined && e.summon !== "set", effect, { optional: true });

/**
 * When this monster is Tribute Summoned. Nothing here lowers how many tributes a
 * monster needs, so any Normal Summon of a high enough level was one.
 */
export const tributeSummoned = (effect: Effect, optional = false): Trigger =>
  on("move", (s, e) => e.now === s.self && e.summon === "normal" && (printed(s.g, s.self).level ?? 0) > 4,
    effect, { optional });

/** When this monster is summoned in this way, which its player may use. */
export const summonedBy = (how: How, effect: Effect): Trigger =>
  on("move", (s, e) => e.now === s.self && e.summon === how, effect, { optional: true });

/**
 * When this monster destroys one of the other player's in battle and sends it to the
 * graveyard. `test` is given that monster as it was on the field.
 */
export const beats = (
  effect: Effect, test: (s: Scope, id: Id, now: Id) => boolean = () => true, optional = true,
): Trigger =>
  on("move", (s, e) => e.to === "grave" && e.how === "destroy" && e.battle === true && fighting(s, s.self, e.id) &&
    whose(s, e.id) !== s.you && test(s, e.id, e.now!),
  { ...effect, if: (s) => s.g.thing(s.self)?.zone === "monster" && (effect.if?.(s) ?? true) }, { optional });

/** At the end of each of your turns. */
export const yourEnd = (effect: Effect): Trigger =>
  on("phase", (s, e) => e.name === "end" && yourTurn(s), effect);

/** When this card is destroyed by battle and sent to the graveyard, which its player may use. */
export const beaten = (effect: Effect): Trigger =>
  on("move", (s, e) => e.now === s.self && e.to === "grave" && e.how === "destroy" && e.battle === true, effect,
    { optional: true, zones: ["grave"] });

/** When this card goes from the field to the graveyard. */
export const sentToGrave = (effect: Effect, optional = false): Trigger =>
  on("move", (s, e) => e.now === s.self && e.to === "grave" && onField(e.from), effect,
    { optional, zones: ["grave"] });

export const forbid = <K extends Event["type"]>(type: K, when: When<K>): Forbid => ({
  kind: "forbid",
  when: (s, e) => e.type === type && when(s, e as EventOf<K>) && (!("id" in e) || reaches(s.g, s.self, e.id)),
});

/** For "cannot attack", which stops an attack already declared too. "Cannot declare an attack" does not. */
export const cannotAttack = (test: (s: Scope, id: Id) => boolean): readonly Forbid[] => [
  forbid("attack", (s, e) => test(s, e.id)),
  forbid("damage step", (s, e) => test(s, e.id)),
];

/** Such cards cannot be chosen as targets, even one that nothing else this card does would reach. */
export const cannotTarget = (test: (s: Scope, id: Id) => boolean): Forbid =>
  ({ kind: "forbid", when: (s, e) => e.type === "target" && test(s, e.id) });

/** Who summons a monster, which is not always whose side it goes to. */
export const summoner = (e: EventOf<"summon">): Player => e.by ?? e.as;

const isSpecial = (how: string): boolean => !["normal", "set", "flip"].includes(how);
/** Such players cannot Special Summon. */
export const noSpecials = (whom: (s: Scope, player: Player) => boolean): readonly Forbid[] => [
  forbid("attempt", (s, e) => isSpecial(e.how) && whom(s, e.player)),
  forbid("summon", (s, e) => isSpecial(e.how) && whom(s, summoner(e))),
];

/** Has something else happen in place of an event. */
export const instead = <K extends Event["type"]>(
  type: K, when: When<K>, events: (s: Scope, e: EventOf<K>) => Play<readonly Event[]>,
  more: { zones?: Zone[] } = {},
): Replace => ({
  kind: "replace",
  ...more,
  when: (s, e) => e.type === type && when(s, e as EventOf<K>),
  instead: (s, e) => events(s, e as EventOf<K>),
});

/**
 * Banishes such cards instead of letting them reach the graveyard. A cost of
 * sending one there cannot be paid then, so "cost" moves are forbidden.
 */
export const banishesInstead = (test: (s: Scope, face: Face) => boolean): readonly (Replace | Forbid)[] => [
  // One that returns there after being banished is not banished again.
  instead("move", (s, e) => e.to === "grave" && s.g.thing(e.id)?.zone !== "banished" && test(s, printed(s.g, e.id)),
    function* (_, e) { return [{ ...e, to: "banished" }]; }),
  forbid("move", (s, e) => e.how === "cost" && test(s, printed(s.g, e.id))),
];

/** Changes what cards on the field are for as long as this one is there. */
export const change = (
  layer: string,
  affects: (s: Scope, face: Face, id: Id) => boolean,
  to: (s: Scope, face: Face) => Partial<Face>,
): Static => ({
  kind: "static",
  layer,
  affects: (s, id, face) => {
    const thing = s.g.thing(id)!;
    return onField(thing.zone) && !thing.state.down && reaches(s.g, s.self, id, face) && affects(s, face, id);
  },
  change: (s, face) => ({ ...face, ...to(s, face) }),
});

/** Has this monster go by another name, on the field and in the graveyard. */
export const called = (name: string): Static => ({
  kind: "static", layer: "name", zones: ["monster", "grave"],
  affects: (s, id) => id === s.self,
  change: (_, face) => ({ ...face, name }),
});

/** Has each player keep to face-up monsters of one kind, going by what this names. */
export const oneOf = (by: (face: Facts) => string | null): Ability => ({ kind: "one of", by });

/** For a card whose text goes by columns. */
export const byColumns: Ability = { kind: "columns" };
/** The column of a spell or trap on the field, which the two players count from the same side. */
export const columnOf = (s: Scope, id: Id): number | undefined => column(s.g, id);

/** What a card can still do while it is negated, though it does nothing. */
const USED: readonly Ability["kind"][] = ["card", "use", "equip"];

/** Takes away what these cards do. What they activate still can be, for nothing. */
export const negates = (affects: (s: Scope, face: Face, id: Id) => boolean): Static =>
  change("negate", affects, (_, face) => ({
    negated: true,
    abilities: face.abilities.filter((a) =>
      a.kind === "trigger" ? !a.quiet : USED.includes(a.kind)),
  }));

/** Gives these cards another ability. */
export const grants = (affects: (s: Scope, face: Face, id: Id) => boolean, ability: Ability): Static =>
  change("adjust", affects, (_, face) => ({ abilities: [...face.abilities, ability] }));

export const linked = (s: Scope): Id | undefined => s.g.known(s.self).state.linked;

export const takesControl: Static =
  change("control", (s, _, id) => id === linked(s), (s) => ({ claimed: s.you }));

/** Changes the ATK and DEF of the monster this is equipped to. */
export const boosts = (atk: (s: Scope) => number, def: (s: Scope) => number = () => 0): Static =>
  change("adjust", (s, _, id) => id === linked(s), (s, face) => plus(face, atk(s), def(s)));

/** More ATK and DEF, for a face. A Link Monster has no DEF to change. */
export const plus = (face: Face, atk: number, def = 0): Partial<Face> =>
  ({ atk: (face.atk ?? 0) + atk, def: face.def === null ? null : face.def + def });

/** Has the other player discard a random card when this hits them directly. */
export const robs: Trigger = on("damage",
  (s, e) => e.source === s.self && e.battle === true && e.player !== s.you && s.g.table.battle?.target === null,
  { *run(c) { yield* discardAtRandom(c, other(c.you)); } });

/** What a monster has if it can be put on another as an Equip Spell, and changes it from there. */
export const whileEquipped = (to: (s: Scope, face: Face) => Partial<Face>): readonly Ability[] => [
  { kind: "equip", zones: ["spell"] },
  { ...change("adjust", (s, _, id) => id === linked(s), to), zones: ["spell"] },
];

/** Destroys this card once an effect that targets it has resolved, or after damage if that is still to come. */
export const destroyedIfTargeted: Trigger = then("fade",
  (s, e) => targetsOf(s.g.known(e.id).state.item!).includes(s.self),
  function* (c) {
    const { battle, moment } = c.g.table;
    const waits = battle && !battle.fought && moment !== "open";
    if (waits) yield* until(c, "battle", then("fought", () => true, (d) => destroy(d, [d.self])));
    else yield* destroy(c, [c.self]);
  });

// Summons from the extra deck -------------------------------------------------

const subsets = (ids: readonly Id[]): Id[][] =>
  ids.reduce<Id[][]>((all, id) => [...all, ...all.map((set) => [...set, id])], [[]]);

const made = (
  how: Made, fits: (s: Scope, set: readonly Id[], size: number) => boolean,
): Ability => ({
  kind: "made",
  how,
  sets: (s) => {
    const { level, arrows, kinds } = printed(s.g, s.self);
    const ready = field(s, s.you).filter((id) => faceUp(s, id));
    return subsets(ready).filter((set) => fits(s, set, kinds.includes("Link") ? arrows!.length : level!));
  },
});

/** A monster's level. An Xyz Monster has a rank, which is no level at all. */
export const levelOf = (s: Scope, id: Id): number | null => {
  const { kinds, level } = s.g.face(id);
  return kinds.includes("Xyz") ? null : level;
};

/** One Tuner and one or more others, `most` at the most, whose levels add up to this monster's. */
export const synchro = (tuner: Test = () => true, others: Test = () => true, most = Infinity): Ability =>
  made("synchro", (s, set, level) => {
    const isTuner = (id: Id) => s.g.face(id).kinds.includes("Tuner");
    return set.length > 1 && set.length <= most + 1 && set.every((id) => levelOf(s, id) !== null) && set.filter(isTuner).length === 1 &&
      set.every((id) => (isTuner(id) ? tuner : others)(s, s.g.face(id), id)) &&
      set.reduce((sum, id) => sum + levelOf(s, id)!, 0) === level;
  });

/** Whether you could summon this way now. */
export const couldMake = (s: Scope, how: Made): boolean =>
  makeable(s.g, s.you).some((way) => way.how === how);

/** Whether you have the materials for a Fusion Monster in your hand and on your field. */
export const canFuse = (s: Scope): boolean => fusable(s.g, s.you).length > 0;

/** Fusion Summons a monster of your choice from the monsters in your hand and on your field. */
export function* fuse(s: Scope): Play {
  const ways = fusable(s.g, s.you);
  for (const id of yield* choose(s, "fusion", ways.map((way) => way.id))) {
    yield* make(s.g, s.you, ways.find((way) => way.id === id)!, true);
  }
}

/** So many monsters whose level is this monster's rank. */
export const xyz = (count: number): Ability =>
  made("xyz", (s, set, rank) => set.length === count &&
    set.every((id) => levelOf(s, id) === rank && !s.g.face(id).kinds.includes("Token")));

/** At least so many monsters. One with links can count as one, or as all of its links. */
export const linkWith = (
  least: number, each: Test = () => true, all: (s: Scope, set: readonly Id[]) => boolean = () => true,
): Ability =>
  made("link", (s, set, links) => {
    if (set.length < least || !set.every((id) => each(s, s.g.face(id), id)) || !all(s, set)) return false;
    const sums = set.reduce<number[]>((so, id) => {
      const worth = new Set([1, s.g.face(id).arrows?.length || 1]);
      return so.flatMap((sum) => [...worth].map((n) => sum + n));
    }, [0]);
    return sums.includes(links);
  });

// Targets --------------------------------------------------------------------

type Test = (s: Scope, face: Face, id: Id) => boolean;
const at = (...zones: Zone[]) => (test: Test = () => true): Target =>
  ({ zones, ok: (s, id) => test(s, s.g.face(id), id) });
export const monster = at("monster");
export const spellOrTrap = at("spell");
export const banishedCard = at("banished");
export const cardOnField = at("monster", "spell");
export const cardInGrave = at("grave");
export const inGrave = (test: Test): Target => cardInGrave((s, f, id) => isMonster(f) && test(s, f, id));

export const yours = (s: Scope, id: Id): boolean => s.g.thing(id)?.controller === s.you;
export const faceUp = (s: Scope, id: Id): boolean => !s.g.thing(id)?.state.down;

export const specialSummoned = (s: Scope, id: Id): boolean => {
  const how = s.g.thing(id)?.state.came?.how;
  return how !== undefined && isSpecial(how);
};
/** Whether a card belongs to a group of cards that share a word in their names. */
export const named = (face: Face, word: string): boolean =>
  [face.name, ...(face.treatedAs ?? [])].some((name) => name.includes(word));

/** A card in either player's Pendulum Zone. */
export const pendulum = (test: Test = () => true): Target =>
  spellOrTrap((s, f, id) => inScale(s.g.thing(id)!) && test(s, f, id));

/** The monster that is attacking, if it is the other player's and has only now attacked. */
export const theirAttacker: Target = {
  ...monster((s, _, id) => s.g.table.battle?.attacker === id),
  now: (s, id) => !yours(s, id) && justNow(s, "attack", (_, e) => e.id === id),
};

/** An effect's targets, without those that are no longer legal. */
export const target = (c: Act, which = 0): readonly Id[] => c.targets[which] ?? [];

// Costs ----------------------------------------------------------------------

type Cost = NonNullable<Effect["cost"]>;
export const payLife = (amount: (life: number) => number): Cost => ({
  can: (s) => s.g.table.life[s.you] >= amount(s.g.table.life[s.you]),
  *pay(s) {
    yield* s.g.do({ type: "life", player: s.you, change: -amount(s.g.table.life[s.you]) });
  },
});
export const discardThis: Cost = {
  can: (s) => s.g.thing(s.self)?.zone === "hand",
  *pay(s) {
    yield* s.g.do({ type: "move", id: s.self, to: "grave", how: "discard" });
  },
};

/** Discards one card of your choice. */
export const discardOne: Cost = {
  // A spell being activated from the hand cannot pay for itself.
  can: (s) => s.g.zone("hand", s.you).some((id) => id !== s.self),
  *pay(s) {
    for (const id of yield* choose(s, "discard", s.g.zone("hand", s.you))) {
      yield* s.g.do({ type: "move", id, to: "grave", how: "discard" });
    }
  },
};

/** Discards this card, which has to reach the graveyard. */
export const discardThisToGrave: Cost = { ...discardThis, can: (s) => discardThis.can(s) && giveUp.can(s) };

/** Sends this card from the hand to the graveyard, which is not a discard. */
export const sendThis: Cost = {
  can: (s) => s.g.thing(s.self)?.zone === "hand" && giveUp.can(s),
  pay: (s) => giveUp.pay(s),
};

/** Sends this card to the graveyard from wherever it is. */
export const giveUp: Cost = {
  can: (s) => s.g.allows({ type: "move", id: s.self, to: "grave", how: "cost" }),
  *pay(s) {
    yield* s.g.do({ type: "move", id: s.self, to: "grave", how: "cost" });
  },
};

/** Discards one such card. */
export const discardA = (test: (face: Face) => boolean): Cost => {
  const there = (s: Scope) => s.g.zone("hand", s.you).filter((id) => id !== s.self && test(s.g.face(id)));
  return {
    can: (s) => there(s).length > 0,
    *pay(s) { yield* discard(s, yield* choose(s, "discard", there(s))); },
  };
};

/** Banishes one card from your graveyard for each of these tests. Different cards have to fit them. */
export const banishFromGrave = (...tests: readonly ((face: Face) => boolean)[]): Cost => {
  const fits = (s: Scope, test: (face: Face) => boolean) =>
    grave(s, s.you).filter((id) => id !== s.self && test(s.g.face(id)));
  return {
    can: (s) => tests.every((test) => fits(s, test).length > 0),
    *pay(s) {
      for (const test of tests) yield* banish(s, yield* choose(s, "banish", fits(s, test)));
    },
  };
};

/**
 * Sends so many cards from the top of your deck to the graveyard. Nobody knows
 * which those are, so if some card in the deck could not get there, none can pay.
 */
export const payDeck = (count: number): Cost => ({
  can: (s) => hasInDeck(s, count, s.you) &&
    s.g.zone("deck", s.you).every((id) => s.g.allows({ type: "move", id, to: "grave", how: "cost" })),
  *pay(s) { yield* mill(s, count); },
});

/** The cards under this Xyz Monster. */
const materials = (s: Scope): Id[] =>
  s.g.all("material").filter((id) => s.g.thing(id)!.state.linked === s.self);
export const hasMaterial = (s: Scope): boolean => materials(s).length > 0;
export const detachOne: Cost = {
  can: hasMaterial,
  *pay(s) {
    yield* sendToGrave(s, yield* choose(s, "detach", materials(s)));
  },
};

export const banishThis: Cost = {
  can: (s) => s.g.thing(s.self) !== undefined,
  *pay(s) {
    yield* s.g.do({ type: "move", id: s.self, to: "banished" });
  },
};

/** Tributes one of your monsters, which can be this one. */
export const tribute = (test: Test): Cost => {
  const there = (s: Scope) => field(s, s.you).filter((id) =>
    test(s, s.g.face(id), id) && s.g.allows({ type: "move", id, to: "grave", how: "tribute" }));
  return {
    can: (s) => there(s).length > 0,
    *pay(s) {
      for (const id of yield* choose(s, "tribute", there(s))) {
        yield* s.g.do({ type: "move", id, to: "grave", how: "tribute" });
      }
    },
  };
};

// Verbs ----------------------------------------------------------------------

export const field = (s: Scope, player: Player, zone: "monster" | "spell" = "monster"): Id[] =>
  controlled(s.g, player, zone);
export const grave = (s: Scope, player: Player): readonly Id[] => s.g.zone("grave", player);

export const mainPhase = (s: Scope): boolean => s.g.table.phase.startsWith("main");
export const yourTurn = (s: Scope): boolean => s.g.table.active === s.you;
/** Whether this card came to where it is on an earlier turn. */
export const waited = (s: Scope): boolean => s.g.known(s.self).state.arrived! < s.g.table.turn;

/** Up to when damage is worked out, for effects that change ATK or DEF. Use with `during` "damage". */
export const beforeDamage = (s: Scope): boolean => !s.g.table.battle?.fought;

/** What has happened since players could last respond, for texts that begin with "If". */
export const justNow = <K extends Event["type"]>(s: Scope, type: K, when: When<K>): boolean =>
  s.g.table.recent.some((e) => e.type === type && when(s, e as EventOf<K>));
/** Whether a monster has only now been summoned, in one of these ways. */
export const justSummoned = (s: Scope, id: Id, hows?: readonly How[]): boolean =>
  justNow(s, "move", (_, e) => e.now === id && e.summon !== undefined && e.summon !== "set" &&
    (!hows || hows.includes(e.summon))) ||
  justNow(s, "flip", (_, e) => e.id === id && e.summon === true && (!hows || hows.includes("flip")));
/** Whether a monster has been on the field, face-up, all the time since now. For changes that last a while. */
export const staysSame = (s: Scope, id: Id): ((s: Scope, other: Id) => boolean) => {
  const { since } = s.g.known(id);
  return (now, other) => other === id && now.g.thing(id)?.since === since;
};
/** Who had a card, even if it has gone. */
export const whose = (s: Scope, id: Id): Player => s.g.known(id).controller;
/** Whether a card moved because of the other player: by their card's effect, or in battle. */
export const theirDoing = (s: Scope, e: EventOf<"move">): boolean => {
  const { cause } = s.g.table;
  return e.battle === true || (cause !== null && cause.player !== s.you);
};
/** What to `spend` for a text that is not activated but works once a turn, by its card's name. */
export const onceKey = (s: Scope, what: string): string => `${s.you} ${printed(s.g, s.self).name} ${what}`;
/** Whether a card effect is destroying this, and not a battle or a rule. */
export const byEffect = (s: Scope, e: { battle?: boolean }): boolean => !e.battle && s.g.table.cause !== null;
/** Whether this card was in the field zone before it moved. */
export const wasField = (s: Scope, e: EventOf<"move">): boolean =>
  e.from === "spell" && s.g.known(e.id).state.place === FIELD;
/** Whether damage is about to be worked out for an attack on such a monster of yours. */
export const defending = (s: Scope, e: EventOf<"moment">, test: Test): boolean => {
  const id = s.g.table.battle?.target;
  return e.name === "calculation" && typeof id === "number" && yours(s, id) && test(s, s.g.face(id), id);
};
/** Whether these two are fighting each other. */
export const fighting = (s: Scope, a: Id, b: Id): boolean => {
  const { attacker, target: against } = s.g.table.battle ?? {};
  return (a === attacker && b === against) || (b === attacker && a === against);
};
/** Whether a card can be Special Summoned, and there is room for it. */
export const canSummon = (s: Scope, id: Id, pos: Position = "attack", as = s.you): boolean =>
  s.g.allows({ type: "summon", id, how: "special", as, pos, ...(as === s.you ? {} : { by: s.you }) });
/** Your free places that this monster points at. */
export const pointedPlaces = (s: Scope): number[] =>
  faceUp(s, s.self) ? pointsAt(s.g, s.self, s.you).filter((at) => isFree(s.g, s.you, "monster", at)) : [];
/** The other player's free places that your Link Monsters point at. */
export const pointedTheirs = (s: Scope): number[] => {
  const all = field(s, s.you).filter((id) => faceUp(s, id)).flatMap((id) => pointsAt(s.g, id, other(s.you)));
  return [...new Set(all)].filter((at) => isFree(s.g, other(s.you), "monster", at)).toSorted((a, b) => a - b);
};
/** Whether a summon is being tried and nothing has responded yet, so that it can be negated. */
export const tryingToSummon = (s: Scope): boolean => s.g.table.attempt !== null && !s.g.all("chain").length;
export const tryingSpecial = (s: Scope): boolean => tryingToSummon(s) && isSpecial(s.g.table.attempt!.how);
/** The free places next to a card. */
export const nextTo = (s: Scope, id: Id): number[] => (s.g.thing(id) ? beside(s.g, id) : []);
/** Your monster place in the same column as this card, if it is free. */
export const sameColumn = (s: Scope): number[] => {
  const { place: at } = s.g.known(s.self).state;
  return at !== undefined && isFree(s.g, s.you, "monster", at) ? [at] : [];
};
/** Whether a monster's position can be changed. A Link Monster's never can. */
export const canTurn = (s: Scope, id: Id): boolean => !isLink(s.g.face(id));
export const canHide = (s: Scope, id: Id): boolean => canTurnDown(s.g, id);
export const canDraw = (s: Scope, count: number, player = s.you): boolean =>
  hasInDeck(s, count, player) &&
  s.g.zone("deck", player).slice(-count).every((id) => s.g.allows({ type: "move", id, to: "hand", how: "draw" }));
const hasInDeck = (s: Scope, count: number, player: Player): boolean => s.g.zone("deck", player).length >= count;
/** Those of these cards for which this is highest. */
export const highest = (ids: readonly Id[], value: (id: Id) => number): Id[] => {
  const top = Math.max(...ids.map(value));
  return ids.filter((id) => value(id) === top);
};
/** Whether nothing in a battle's damage step is going on. */
export const outsideDamage = (s: Scope): boolean => !["damage", "calculation"].includes(s.g.table.moment);

// What effects are sure to do ---------------------------------------------------

type Doomed = NonNullable<Effect["destroys"]>;
/** For an effect that is sure to destroy these, or so many of them, among other things. */
export const dooms = (ids: (c: Act) => readonly Id[], count?: (c: Act) => number): { destroys: Doomed } =>
  ({ destroys: (c) => ({ from: ids(c), ...(count ? { count: count(c) } : {}) }) });

/** An effect that destroys these and does nothing else. */
export const destroysAll = (ids: (c: Act) => readonly Id[]): Pick<Effect, "run" | "destroys"> =>
  ({ ...dooms(ids), run: (c) => destroy(c, ids(c)) });
export const destroysTargets = destroysAll((c) => target(c));

/** An effect that destroys one of these, which its player chooses when it resolves. */
export const destroysOne = (ids: (c: Act) => readonly Id[]): Pick<Effect, "run" | "destroys"> => ({
  ...dooms(ids, () => 1),
  *run(c) { yield* destroy(c, yield* choose(c, "destroy", ids(c))); },
});

/**
 * For an effect that negates a link of the chain and destroys its card. A card whose
 * activation is negated is not on the field any more by then, so it does not count,
 * but one that only has its effect negated is.
 */
export const doomsLink = (link: (s: Scope) => Id | undefined, effectOnly = false): { destroys: Doomed } => dooms((c) => {
  const below = link(c);
  return below === undefined || (itemOf(c, below).card && !effectOnly) ? [] : [itemOf(c, below).source];
});

/** How many such cards on the field the effect this card answers would destroy at least. */
export const wouldDestroy = (s: Scope, test: (id: Id) => boolean = () => true): number => {
  const below = answered(s);
  if (below === undefined) return 0;
  const { effect, source: self, event, targets, declared } = itemOf(s, below);
  const doomed = effect.destroys?.({ g: s.g, self, you: s.g.thing(below)!.controller, event, targets, declared });
  if (!doomed) return 0;
  const { from, count = from.length } = doomed;
  return count - from.filter((id) => !onField(s.g.thing(id)?.zone) || !test(id)).length;
};

/** The link this card answers, if it includes a Special Summon. */
export const wouldSummon = (s: Scope): Id | undefined => {
  const below = answered(s);
  return below !== undefined && itemOf(s, below).effect.summons ? below : undefined;
};

/** The link this card answers, if it might take cards from there. */
export const wouldTake = (s: Scope, from: "deck" | "grave"): Id | undefined => {
  const below = answered(s);
  return below !== undefined && itemOf(s, below).effect.takes?.includes(from) ? below : undefined;
};

const itemOf = (s: Scope, chainLink: Id) => s.g.thing(chainLink)!.state.item!;
/** The chain link this card answers. */
export const answered = (s: Scope): Id | undefined =>
  s.g.all("chain").findLast((id) => itemOf(s, id).source !== s.self);
/** What kind of card a chain link comes from, as it was when it was activated. */
const kindsOf = (s: Scope, chainLink: Id): readonly string[] => {
  const { source } = itemOf(s, chainLink);
  return s.g.known(source).state.as ?? printed(s.g, source).kinds;
};
/** The chain link this card answers, if it is a spell or trap being activated. */
export const cardActivated = (s: Scope, kind?: "Spell" | "Trap"): Id | undefined => {
  const below = answered(s);
  return below !== undefined && itemOf(s, below).card && (!kind || kindsOf(s, below).includes(kind))
    ? below : undefined;
};
/** The chain link this card answers, if it is a monster's effect. */
export const monsterActivated = (s: Scope): Id | undefined => {
  const below = answered(s);
  return below !== undefined && !itemOf(s, below).card && kindsOf(s, below).includes("Monster") ? below : undefined;
};

/** The chain link this card answers, if it is a card being activated or a monster's effect. */
export const activated = (s: Scope): Id | undefined => cardActivated(s) ?? monsterActivated(s);

/** The chain link this card answers, if that did not have to be activated for the same reason as this one. */
export const chosenBelow = (s: Scope, link: Id | undefined): link is Id => link !== undefined && !itemOf(s, link).effect.forced;

/** The chain link this card answers, if it targets such a card. */
export const targeted = (s: Scope, test: (id: Id) => boolean = () => true): Id | undefined => {
  const below = answered(s);
  return below !== undefined && targetsOf(itemOf(s, below)).some(test) ? below : undefined;
};
/** What an effect targets, without what it only takes in. */
const targetsOf = ({ targets, effect }: Item): Id[] => targets.filter((_, i) => !effect.targets![i]!.every).flat();

export function* destroy(s: Scope, ids: readonly Id[]): Play {
  yield* s.g.do({ type: "destroy all", ids });
}

/** Destroys cards, and says whether any were. */
export function* destroyed(s: Scope, ids: readonly Id[], to: "grave" | "banished" = "grave"): Play<boolean> {
  const done = yield* s.g.do(...(to === "grave"
    ? [{ type: "destroy all", ids } as const]
    : ids.map((id) => ({ type: "destroy", id, to }) as const)));
  return done.some((e) => e.type === "move");
}

/** Banishes cards, and returns what they are now. */
export function* banish(s: Scope, ids: readonly Id[]): Play<Id[]> {
  const done = yield* s.g.do(...ids.map((id) => ({ type: "move", id, to: "banished" }) as const));
  return done.flatMap((e) => (e.type === "move" && e.to === "banished" ? [e.now!] : []));
}

/** Sends cards to the graveyard without destroying them, and says whether any went. */
export function* sendToGrave(s: Scope, ids: readonly Id[]): Play<boolean> {
  const done = yield* s.g.do(...ids.map((id) => ({ type: "move", id, to: "grave" }) as const));
  return done.some((e) => e.type === "move" && e.to !== "nowhere");
}

export function* toHand(s: Scope, ids: readonly Id[]): Play {
  yield* s.g.do(...ids.map((id) => ({ type: "move", id, to: "hand" }) as const));
}

export function* toDeckTop(s: Scope, ids: readonly Id[]): Play {
  yield* s.g.do(...ids.map((id) => ({ type: "move", id, to: "deck", at: "top" }) as const));
}

/** Has you put so many of these under your deck, in the order you pick them, so the first ends up highest. */
export function* toDeckBottom(s: Scope, ids: readonly Id[], count: number): Play {
  const picked: Id[] = [];
  while (picked.length < Math.min(count, ids.length)) {
    picked.push(...(yield* choose(s, "put under the deck", ids.filter((id) => !picked.includes(id)))));
  }
  yield* s.g.do(...picked.map((id) => ({ type: "move", id, to: "deck", at: "bottom" }) as const));
}

/** Returns cards to the extra deck, and says whether any went. */
export function* toExtra(s: Scope, ids: readonly Id[]): Play<boolean> {
  return (yield* s.g.do(...ids.map((id) => ({ type: "move", id, to: "extra" }) as const))).length > 0;
}

/** Shuffles cards into their owners' decks, and returns how many went. */
export function* toDeck(s: Scope, ids: readonly Id[]): Play<number> {
  const owners = new Set(ids.map((id) => s.g.known(id).owner));
  const done = yield* s.g.do(...ids.map((id) => ({ type: "move", id, to: "deck" }) as const));
  yield* s.g.do(...[...owners].map((player) => ({ type: "shuffle", zone: "deck", player }) as const));
  return done.filter((e) => e.type === "move").length;
}

/** Sends cards from the top of a deck to the graveyard, as many as there are, and returns what they are now. */
export function* mill(s: Scope, count: number, player = s.you): Play<Id[]> {
  const top = s.g.zone("deck", player).slice(-count).toReversed();
  const done = yield* s.g.do(...top.map((id) => ({ type: "move", id, to: "grave" }) as const));
  return done.flatMap((e) => (e.type === "move" && e.to === "grave" ? [e.now!] : []));
}

export function* draw(s: Scope, count = 1, player = s.you): Play {
  for (let i = 0; i < count; i++) yield* s.g.do({ type: "draw", player });
}

export function* discard(s: Scope, ids: readonly Id[]): Play {
  yield* s.g.do(...ids.map((id) => ({ type: "move", id, to: "grave", how: "discard" }) as const));
}

/** Damage from an effect. */
export function* burn(s: Scope, player: Player, amount: number): Play<boolean> {
  return (yield* s.g.do({ type: "damage", player, amount, source: s.self })).length > 0;
}

/** Counts one more on a card for this one, or one less, and returns how many that makes. */
export function* mark(s: Scope, id: Id, change = 1): Play<number> {
  yield* s.g.do({ type: "mark", id, by: s.self, change });
  return marks(s, id);
}
/** How many this card has counted on a card. */
export const marks = (s: Scope, id: Id): number => s.g.thing(id)?.state.marks?.[s.self] ?? 0;

export const counters = (s: Scope, id: Id, what: string): number => s.g.thing(id)?.state.counters?.[what] ?? 0;
export function* placeCounter(s: Scope, id: Id, what: string): Play {
  yield* s.g.do({ type: "counter", id, what, change: 1 });
}
/** Removes so many counters of one kind from cards on the field, whoever has them. */
export const removeCounters = (what: string, count: number): Cost => {
  const there = (s: Scope) => [...s.g.all("monster"), ...s.g.all("spell")].filter((id) => counters(s, id, what) > 0);
  return {
    can: (s) => there(s).reduce((sum, id) => sum + counters(s, id, what), 0) >= count,
    *pay(s) {
      for (let i = 0; i < count; i++) {
        for (const id of yield* choose(s, "remove counter", there(s))) {
          yield* s.g.do({ type: "counter", id, what, change: -1 });
        }
      }
    },
  };
};

export function* winDuel(s: Scope): Play {
  yield* s.g.do({ type: "lose", player: other(s.you), reason: printed(s.g, s.self).name });
}

/** Negates what a link of the chain does but not its activation, and says whether that destroyed its card. */
export function* negateEffect(s: Scope, chainLink: Id): Play<boolean> {
  const { source } = itemOf(s, chainLink);
  yield* s.g.do({ type: "negate", link: chainLink, effect: true });
  return yield* destroyed(s, [source]);
}

/** Negates the activation of a link of the chain and destroys its card. */
export function* negateAndDestroy(s: Scope, chainLink: Id): Play {
  const { source } = s.g.thing(chainLink)!.state.item!;
  yield* s.g.do({ type: "negate", link: chainLink });
  yield* destroy(s, [source]);
}

/** Negates the attack, and says whether it did. If `last`, the Battle Phase ends too. */
export function* negateAttack(s: Scope, last = false): Play<boolean> {
  return (yield* s.g.do({ type: "negate attack", ...(last ? { last } : {}) })).length > 0;
}

/** Negates the summon being tried and destroys every monster in it. */
export function* negateSummon(s: Scope): Play {
  const { ids } = s.g.table.attempt!;
  yield* s.g.do({ type: "negate summon" },
    ...ids.map((id) => ({ type: "move", id, to: "grave", how: "destroy" }) as const));
}

export function* gainLife(s: Scope, player: Player, change: number): Play {
  yield* s.g.do({ type: "life", player, change });
}

export function* turnUp(s: Scope, ids: readonly Id[]): Play {
  yield* s.g.do(...ids.map((id) =>
    ({ type: "flip", id, pos: s.g.thing(id)!.state.pos ?? "defence" }) as const));
}

export function* discardAtRandom(s: Scope, player: Player): Play<Id | undefined> {
  const hand = s.g.zone("hand", player);
  if (!hand.length) return undefined;
  const [done] = yield* s.g.do({ type: "chance", below: hand.length });
  const id = hand[done?.type === "chance" ? done.result! : 0]!;
  const gone = yield* s.g.do({ type: "move", id, to: "grave", how: "discard" });
  return gone.flatMap((e) => (e.type === "move" ? [e.now!] : []))[0];
}

/** Puts a card under an Xyz Monster. */
export function* attach(s: Scope, id: Id, to: Id): Play {
  yield* s.g.do({ type: "move", id, to: "material", state: { linked: to } });
}

/** Turns a monster from attack to defence or back. Face-down ones go to attack. */
export function* changePosition(s: Scope, ids: readonly Id[]): Play {
  yield* s.g.do(...ids.map((id) => {
    const { down, pos } = s.g.thing(id)!.state;
    return down
      ? ({ type: "flip", id, pos: "attack" } as const)
      : ({ type: "turn over", id, pos: pos === "attack" ? "defence" : "attack", effect: true } as const);
  }));
}

export function* turnDown(s: Scope, ids: readonly Id[]): Play {
  yield* s.g.do(...ids.map((id) => ({ type: "turn down", id }) as const));
}

/** Takes control of a monster for a while, even if it is turned face-down. */
export function* takeControl(s: Scope, id: Id, end: "end phase"): Play {
  yield* until(s, end, {
    kind: "static", layer: "control",
    affects: (_, it) => it === id,
    change: (now, face) => ({ ...face, claimed: now.you }),
  });
}
/** Whether you have room for so many monsters. */
export const roomFor = (s: Scope, many: number): boolean => places(s.g, s.you, "monster").length >= many;
export const monsterRoom = (s: Scope): boolean => roomFor(s, 1);

/** You pick a number from 1 up to this one. */
export function* pickNumber(s: Scope, most: number): Play<number> {
  if (most < 2) return most;
  const options = Array.from({ length: most }, (_, i) => ({ kind: "number", label: `${i + 1}`, data: {} }));
  return (yield* pick(s.you, "how many", options))[0]! + 1;
}

/**
 * Summons by an effect, and returns what the monster is now. You pick a
 * position if none is given, and one of the places if some are.
 */
export function* summon(
  s: Scope, id: Id, given?: Position, as = s.you, how: How = "special", to?: readonly number[], down = false,
): Play<Id | undefined> {
  const pos = given ?? (isLink(printed(s.g, id)) ? "attack" : yield* position(s.you));
  const where = yield* place(s.g, s.you, "monster", id, to ?? places(s.g, as, "monster", id));
  const by = as === s.you ? {} : { by: s.you };
  const done = yield* s.g.do({ type: "summon", id, how, as, pos, ...where, ...by, ...(down ? { down } : {}) });
  return done.flatMap((e) => (e.type === "move" ? [e.now!] : []))[0];
}

// Tokens -----------------------------------------------------------------------

export const token = (name: string, attribute: string, race: string, level: number, atk = 0, def = 0): Facts =>
  ({ name, kinds: ["Monster", "Normal", "Token"], attribute, race, level, atk, def });

/** Whether you could Special Summon so many tokens. */
export const canMakeTokens = (s: Scope, count: number): boolean =>
  roomFor(s, count) && s.g.allows({ type: "attempt", id: s.self, how: "special", player: s.you });

/** Special Summons so many of a token at once, or none if they do not all fit, and returns what they are. */
export function* makeTokens(s: Scope, what: Facts, count: number, given?: Position): Play<Id[]> {
  if (!canMakeTokens(s, count)) return [];
  const made = yield* s.g.do(...Array.from({ length: count }, () => ({ type: "token", what, player: s.you }) as const));
  const taken: number[] = [];
  const events: EventOf<"summon">[] = [];
  for (const id of made.flatMap((e) => (e.type === "token" ? [e.id!] : []))) {
    const pos = given ?? (yield* position(s.you));
    const free = places(s.g, s.you, "monster").filter((n) => !taken.includes(n));
    const where = yield* place(s.g, s.you, "monster", id, free);
    taken.push(where.place!);
    events.push({ type: "summon", id, how: "special", as: s.you, pos, ...where });
  }
  const done = yield* s.g.do(...events);
  return done.flatMap((e) => (e.type === "move" ? [e.now!] : []));
}

/** Moves a card to a place next to it, which its player picks, and perhaps makes it another kind of spell. */
export function* shift(s: Scope, id: Id, as?: readonly string[]): Play {
  const free = nextTo(s, id);
  if (!free.length) return;
  const at = (yield* place(s.g, s.you, s.g.thing(id)!.zone as "monster" | "spell", id, free)).place!;
  yield* s.g.do({ type: "shift", id, place: at, ...(as ? { as } : {}) });
}

export function* link(s: Scope, to: Id): Play {
  yield* s.g.do({ type: "link", id: s.self, to });
}

/** Whether there is a free place among your spells and traps. */
export const spellRoom = (s: Scope): boolean => places(s.g, s.you, "spell").length > 0;

/**
 * Puts this monster on another as an Equip Spell, and returns what it is there. It is lost if either has
 * gone, or there is no room.
 */
export function* equipThis(s: Scope, to: Id | undefined): Play<Id | undefined> {
  if (!s.g.thing(s.self)) return undefined;
  if (to === undefined || !spellRoom(s)) return void (yield* sendToGrave(s, [s.self]));
  const state = { as: ["Spell", "Equip"], live: true, linked: to, ...(yield* place(s.g, s.you, "spell", s.self)) };
  const done = yield* s.g.do({ type: "move", id: s.self, to: "spell", as: s.you, state });
  return done.flatMap((e) => (e.type === "move" ? [e.now!] : []))[0];
}

export const shuffleDeck = (s: Scope): Play<unknown> =>
  s.g.do({ type: "shuffle", zone: "deck", player: s.you });

const searchable = (s: Scope, test: (face: Face) => boolean, to: readonly ("hand" | "grave")[]): Id[] =>
  s.g.zone("deck", s.you).filter((id) =>
    test(s.g.face(id)) && to.some((zone) => s.g.allows({ type: "move", id, to: zone })));
/** Whether your deck has such a card that could go there. */
export const inDeck = (
  s: Scope, test: (face: Face) => boolean, to: readonly ("hand" | "grave")[] = ["hand"],
): boolean => searchable(s, test, to).length > 0;

/** Takes a card from the deck to the hand, or somewhere else you pick, and shuffles. */
export function* search(
  s: Scope, test: (face: Face) => boolean, to: readonly ("hand" | "grave")[] = ["hand"],
): Play<Id | undefined> {
  const found = searchable(s, test, to);
  const [id] = yield* choose(s, to.includes("hand") ? "add to hand" : "send to graveyard", found);
  if (id === undefined) return undefined;
  to = to.filter((zone) => s.g.allows({ type: "move", id, to: zone }));
  const options = to.map((zone) => ({ kind: "to", label: zone, data: {} }));
  const where = to[to.length > 1 ? (yield* pick(s.you, "where", options))[0]! : 0]!;
  const done = yield* s.g.do({ type: "move", id, to: where });
  yield* shuffleDeck(s);
  return done.flatMap((e) => (e.type === "move" ? [e.now!] : []))[0];
}

const summonable = (s: Scope, test: (face: Face) => boolean): Id[] =>
  s.g.zone("deck", s.you).filter((id) => isMonster(s.g.face(id)) && test(s.g.face(id)) && canSummon(s, id));
export const canSummonFromDeck = (s: Scope, test: (face: Face) => boolean): boolean =>
  summonable(s, test).length > 0;
/** Special Summons a monster from the deck, and shuffles. */
export function* summonFromDeck(s: Scope, test: (face: Face) => boolean, pos?: Position): Play {
  yield* bringFromDeck(s, test, 1, pos);
}
/** The same for several, or face-down, and returns what they are now. */
export function* bringFromDeck(
  s: Scope, test: (face: Face) => boolean, count = 1, pos?: Position, down = false,
): Play<Id[]> {
  const now: Id[] = [];
  for (const id of yield* choose(s, "summon", summonable(s, test), count)) {
    const there = yield* summon(s, id, pos, s.you, "special", undefined, down);
    if (there !== undefined) now.push(there);
  }
  yield* shuffleDeck(s);
  return now;
}
/** How many monsters like this could be summoned from your deck. */
export const inDeckToSummon = (s: Scope, test: (face: Face) => boolean): number => summonable(s, test).length;

/** Negates a monster's effects for as long as it stays face-up. */
export function* silence(s: Scope, id: Id): Play {
  const same = staysSame(s, id);
  yield* until(s, "game", negates((now, _, it) => same(now, it)));
}
/** Changes a monster's ATK and DEF for a while. */
export function* gain(s: Scope, id: Id, atk: number, def = 0, end: "turn" | "game" = "turn"): Play {
  const same = staysSame(s, id);
  yield* until(s, end, change("adjust", (now, _, it) => same(now, it), (_, f) => plus(f, atk, def)));
}

const settable = (s: Scope, test: (face: Face) => boolean): Id[] =>
  s.g.zone("deck", s.you).filter((id) => {
    const face = s.g.face(id);
    return !isMonster(face) && test(face) && places(s.g, s.you, "spell", id).length > 0;
  });

/** Whether your deck has such a spell or trap, and there is room to set it. */
export const canSetFromDeck = (s: Scope, test: (face: Face) => boolean): boolean =>
  settable(s, test).length > 0;

/** Sets a spell or trap from the deck, and shuffles. */
export function* setFromDeck(s: Scope, test: (face: Face) => boolean): Play {
  for (const id of yield* choose(s, "set", settable(s, test))) {
    yield* toSpells(s.g, s.you, id, { down: true });
    yield* shuffleDeck(s);
  }
}

/** Whether you could set this card from where it is. */
export const canSetThis = (s: Scope): boolean => places(s.g, s.you, "spell", s.self).length > 0 &&
  s.g.allows({ type: "move", id: s.self, to: "spell", as: s.you, state: { down: true } });
/** Sets this card from where it is, and returns what it is there. */
export const setThis = (s: Scope): Play<Id | undefined> => toSpells(s.g, s.you, s.self, { down: true });

/** Lets this player set a spell or trap from the hand. */
export function* setFromHand(s: Scope): Play {
  const ready = s.g.zone("hand", s.you)
    .filter((id) => !isMonster(s.g.face(id)) && places(s.g, s.you, "spell", id).length > 0);
  if (!ready.length || !(yield* may(s, "set a card"))) return;
  for (const id of yield* choose(s, "set", ready)) yield* toSpells(s.g, s.you, id, { down: true });
}

/** Adds an ability that lasts for a while, whatever happens to this card. */
export function* until(
  s: Scope, end: "end phase" | "turn" | "next turn" | "your next turn" | "battle" | "game", ability: Static | Forbid | Replace | Trigger,
): Play {
  const later = end === "next turn" ? 1 : end === "your next turn" ? (yourTurn(s) ? 2 : 1) : 0;
  const at = later ? `turn ${s.g.table.turn + later}` : end;
  yield* s.g.do({ type: "lasting", effect: { ability, source: s.self, you: s.you, until: at } });
}

export const may = (s: Scope, label: string): Play<boolean> => yes(s.you, label);

/** Has a player pick some of these cards, and returns them in the order picked. */
export function* choose(
  s: Scope, kind: string, ids: readonly Id[], least = 1, most = least, player = s.you,
): Play<Id[]> {
  if (ids.length <= least) return [...ids];
  const options = ids.map((id) => option(s.g, id, player));
  const picked = yield { player, kind, options, least, most: Math.min(most, ids.length) };
  return picked.map((i) => ids[i]!);
}
