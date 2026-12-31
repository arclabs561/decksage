// Spells and traps played most in tournaments from 2011 on.

import {
  banish, banishThis, banishesInstead, beforeDamage, byColumns, canSummon, canTurn, cannotAttack, change, changePosition,
  choose, columnOf,
  destroy, destroysAll, equip, faceUp, field, forbid, gainLife, inDeck, inGrave, isMonster, isSpell, levelOf, link,
  linked, mark, marks, may, monster, monsterRoom, negates, noSpecials, on, once, oneOf, other, payLife, pickNumber, plus,
  printed, roomFor, search, shuffleDeck, stays, staysSame, summon, takeControl, target, then, toDeckTop, tribute,
  until, waited, yours, yourTurn,
} from "../effects.ts";
import type { Ability, Act, Face, Id, Play, Program, Scope } from "../effects.ts";

const effectMonster = monster((s, f, id) => faceUp(s, id) && f.kinds.includes("Effect"));
/** For Breakthrough Skill, which cannot choose one that is negated already. Fiendish Chain can. */
const theirNegatable = monster((s, f, id) => !yours(s, id) && effectMonster.ok(s, id) && !f.negated);

function* negateForTurn(c: Act): Play {
  for (const id of target(c)) {
    const same = staysSame(c, id);
    yield* until(c, "turn", negates((s, _, it) => same(s, it)));
  }
}

/**
 * Whether this is the monster Fiendish Chain is on. One that was turned
 * face-down since is renewed after the trap was, and is let go.
 */
const chained = (s: Scope, id: Id): boolean => id === linked(s) && s.g.known(id).since < s.g.known(s.self).since;

/**
 * Makes a monster unaffected by other spells and traps, and costs it ATK. These
 * are not written with `change`, which would see the card's own new protection
 * and leave the ATK alone.
 */
function* lance(c: Act, id: Id): Play {
  const byThis = printed(c.g, c.self);
  const already = c.g.face(id).abilities.some((a) =>
    a.kind === "unaffected" && a.by({ g: c.g, self: id, you: c.g.thing(id)!.controller }, byThis));
  if (already) return;
  const same = staysSame(c, id);
  const protection: Ability = {
    kind: "unaffected", by: (_, source) => source.kinds.includes("Spell") || source.kinds.includes("Trap"),
  };
  const affects = (s: Scope, it: Id) => same(s, it);
  yield* until(c, "turn", {
    kind: "static", layer: "adjust", affects,
    change: (_, f) => ({ ...f, ...plus(f, Math.max(-800, -(f.atk ?? 0))) }),
  });
  // Once before other negation is worked out, so that it stops short of this
  // monster, and once after, in case a monster's effect negated it away.
  for (const layer of ["negate", "adjust"]) {
    yield* until(c, "turn", {
      kind: "static", layer, affects,
      change: (_, f: Face) => ({ ...f, abilities: [...f.abilities, protection] }),
    });
  }
}

/** Enemy Controller's two effects, as what it has counted on itself once one is chosen. */
const TURN = 1, TAKE = 2;
const anyMonster = tribute(() => true);
const theirs = (s: Scope): Id[] => field(s, other(s.you)).filter((id) => faceUp(s, id));
const canTake = (s: Scope): boolean => anyMonster.can(s) && theirs(s).length > 0;
const canSwitch = (s: Scope): boolean => theirs(s).some((id) => canTurn(s, id));

/** What the other player controls that can be banished face-down, which a token cannot. */
const banishable = (s: Scope): Id[] =>
  [...field(s, other(s.you)), ...field(s, other(s.you), "spell")].filter((id) =>
    !printed(s.g, id).kinds.includes("Token") &&
    s.g.allows({ type: "move", id, to: "banished", how: "rule" }));
const controls = (s: Scope, player: 0 | 1): number =>
  field(s, player).length + field(s, player, "spell").length;

/** Monsters in your hand or deck that could be Special Summoned and fit. */
const summonable = (s: Scope, test: (s: Scope, id: Id) => boolean, without?: Id): Id[] =>
  [...s.g.zone("hand", s.you), ...s.g.zone("deck", s.you)].filter((id) =>
    id !== without && isMonster(s.g.face(id)) && test(s, id) && canSummon(s, id));

function* summonOne(c: Act, test: (s: Scope, id: Id) => boolean): Play<Id | undefined> {
  const [id] = yield* choose(c, "summon", summonable(c, test));
  if (id === undefined) return undefined;
  const fromDeck = c.g.thing(id)!.zone === "deck";
  const now = yield* summon(c, id);
  if (fromDeck) yield* shuffleDeck(c);
  return now;
}

const levelOne = (s: Scope, id: Id): boolean => levelOf(s, id) === 1;
/** The monsters in hand that leave something for One for One to summon once they are sent. */
const payable = (s: Scope): Id[] => s.g.zone("hand", s.you).filter((id) =>
  id !== s.self && isMonster(s.g.face(id)) && s.g.allows({ type: "move", id, to: "grave", how: "cost" }) &&
  summonable(s, levelOne, id).length > 0);

const smallPsychic = (s: Scope, id: Id): boolean =>
  s.g.face(id).race === "Psychic" && (levelOf(s, id) ?? 99) <= 3;

/** How many monsters you have room for, up to this many. */
const roomUpTo = (s: Scope, most: number): number => {
  let room = 0;
  while (room < most && roomFor(s, room + 1)) room++;
  return room;
};
const revivable = (s: Scope, id: Id): boolean => yours(s, id) && canSummon(s, id);
const inYourGrave = (s: Scope): readonly Id[] =>
  s.g.zone("grave", s.you).filter((id) => isMonster(s.g.face(id)) && revivable(s, id));

/** The Fusion Monsters that Instant Fusion could bring out. */
const instant = (s: Scope): Id[] => s.g.zone("extra", s.you).filter((id) =>
  s.g.face(id).kinds.includes("Fusion") && (levelOf(s, id) ?? 99) <= 5 &&
  s.g.allows({ type: "summon", id, how: "fusion", as: s.you, pos: "attack" }));

const smallBeastWarrior = (f: Face): boolean =>
  isMonster(f) && f.race === "Beast-Warrior" && f.level !== null && f.level <= 4;

const helios = (s: Scope, id: Id): boolean => s.g.face(id).name === "Helios - The Primordial Sun";

/** The types of card, as bits, for what Forbidden Droplet counts on itself. */
const TYPES = ["Monster", "Spell", "Trap"] as const;
const typesOf = (s: Scope, id: Id): number =>
  TYPES.reduce((bits, kind, i) => printed(s.g, id).kinds.includes(kind) ? bits | (1 << i) : bits, 0);
const EACH_SENT = 1 << TYPES.length;
const droplets = (s: Scope): Id[] => theirs(s).filter((id) => s.g.face(id).kinds.includes("Effect"));
const sendable = (s: Scope): Id[] =>
  [...s.g.zone("hand", s.you), ...field(s, s.you, "monster"), ...field(s, s.you, "spell")]
    .filter((id) => id !== s.self && s.g.allows({ type: "move", id, to: "grave", how: "cost" }));

/** The monster of the other player's that is battling the one this is equipped to. */
const opposing = (s: Scope): Id | undefined => {
  const { attacker, target: against } = s.g.table.battle ?? {};
  const on = linked(s);
  const it = attacker === on ? against : against === on ? attacker : undefined;
  return it !== undefined && it !== null && !yours(s, it) && s.g.thing(it)?.zone === "monster" ? it : undefined;
};

/** Whether a set spell has been there since before its player's latest turn began. */
const rested = (s: Scope, id: Id, player: 0 | 1): boolean => {
  const thing = s.g.thing(id)!;
  if (thing.zone !== "spell") return false;
  const since = s.g.table.turn - thing.state.arrived!;
  return since > 1 || (since === 1 && s.g.table.active === player);
};

export const laterSpells = {
  "Gozen Match": stays({}, oneOf((f) => f.attribute)),
  "Rivalry of Warlords": stays({}, oneOf((f) => f.race)),

  "Evenly Matched": [{
    kind: "card",
    stays: false,
    fromHand: (s) => controls(s, s.you) === 0 && controls(s, other(s.you)) > 1,
    effect: {
      during: ["battle end"],
      // From the hand it also counts as yours, which needing two of theirs there allows for.
      if: (s) => controls(s, other(s.you)) > controls(s, s.you) && banishable(s).length > 0,
      *run(c) {
        const many = controls(c, other(c.you)) - controls(c, c.you);
        const there = banishable(c);
        if (many < 1) return;
        const gone = yield* choose(c, "banish", there, Math.min(many, there.length), many, other(c.you));
        yield* c.g.do(...gone.map((id) => ({ type: "move", id, to: "banished", how: "rule", state: { down: true } }) as const));
      },
    },
  }],

  "Infinite Impermanence": [{
    kind: "card",
    stays: false,
    fromHand: (s) => controls(s, s.you) === 0,
    effect: {
      targets: [monster((s, f, id) => !yours(s, id) && effectMonster.ok(s, id) && !f.negated)],
      *run(c) {
        for (const id of target(c)) {
          const same = staysSame(c, id);
          yield* until(c, "turn", negates((s, _, it) => same(s, it)));
          const here = columnOf(c, c.self);
          if (here === undefined || !c.g.known(c.self).state.opened) continue;
          yield* until(c, "turn",
            negates((s, _, it) => it !== c.self && columnOf(s, it) === here));
        }
      },
    },
  }, byColumns],

  "Fiendish Chain": stays(
    {
      targets: [effectMonster],
      *run(c) {
        for (const id of target(c)) yield* link(c, id);
      },
    },
    negates((s, _, id) => chained(s, id)),
    ...cannotAttack(chained),
    then("move", (s, e) => e.how === "destroy" && chained(s, e.id), (c) => destroy(c, [c.self])),
  ),

  "Vanity's Emptiness": stays({},
    ...noSpecials(() => true),
    on("move", (s, e) => e.to === "grave" && ["deck", "monster", "spell"].includes(e.from!) &&
      s.g.known(e.id).owner === s.you, destroysAll((c) => [c.self])),
  ),

  "Forbidden Lance": once({
    during: ["open", "damage"],
    if: beforeDamage,
    targets: [monster((s, _, id) => faceUp(s, id))],
    *run(c) {
      for (const id of target(c)) yield* lance(c, id);
    },
  }),

  "Enemy Controller": once({
    cost: {
      can: (s) => canSwitch(s) || canTake(s),
      *pay(s) {
        const take = canTake(s) && (!canSwitch(s) || (yield* may(s, "tribute to take control")));
        if (take) yield* anyMonster.pay(s);
        yield* mark(s, s.self, take ? TAKE : TURN);
      },
    },
    targets: [monster((s, _, id) => {
      if (yours(s, id) || !faceUp(s, id)) return false;
      const chosen = marks(s, s.self);
      return chosen === TAKE || canTurn(s, id) || (chosen !== TURN && canTake(s));
    })],
    *run(c) {
      for (const id of target(c)) {
        if (marks(c, c.self) === TAKE) yield* takeControl(c, id, "end phase");
        else yield* changePosition(c, [id]);
      }
    },
  }),

  "Breakthrough Skill": once(
    { targets: [theirNegatable], run: negateForTurn },
    {
      kind: "use",
      zones: ["grave"],
      effect: {
        speed: 2,
        if: (s) => yourTurn(s) && waited(s),
        cost: banishThis,
        targets: [theirNegatable],
        run: negateForTurn,
      },
    },
  ),

  "One for One": once({
    if: monsterRoom,
    cost: {
      can: (s) => payable(s).length > 0,
      *pay(s) {
        for (const id of yield* choose(s, "send to graveyard", payable(s))) {
          yield* s.g.do({ type: "move", id, to: "grave", how: "cost" });
        }
      },
    },
    summons: true,
    takes: ["deck"],
    *run(c) {
      if (monsterRoom(c)) yield* summonOne(c, levelOne);
    },
  }),

  "Emergency Teleport": once({
    if: (s) => monsterRoom(s) && summonable(s, smallPsychic).length > 0,
    summons: true,
    takes: ["deck"],
    *run(c) {
      if (!monsterRoom(c)) return;
      const found = yield* summonOne(c, smallPsychic);
      if (found === undefined) return;
      const now: Id = found;
      function* leave(d: Act): Play { yield* banish(d, [now]); }
      const there = (s: Scope) => s.g.thing(now)?.zone === "monster";
      // Activated in the End Phase, that phase's start has gone by, so it waits for the turn to close.
      yield* until(c, "game", c.g.table.phase === "end"
        ? then("expire", (s, e) => e.until === "turn" && there(s), leave)
        : then("phase", (s, e) => e.name === "end" && there(s), leave));
    },
  }),

  "Anti-Spell Fragrance": stays({},
    forbid("activate", (s, e) => e.card && isSpell(printed(s.g, e.id)) && !rested(s, e.id, e.player)),
  ),

  "Soul Charge": once({
    once: "activation",
    cost: {
      // In Main Phase 2 the Battle Phase has been conducted already.
      can: (s) => s.g.table.phase !== "main 2" && monsterRoom(s) && inYourGrave(s).length > 0,
      *pay(s) {
        // How many are targeted is picked first, since no more than there is room for can be.
        yield* mark(s, s.self, yield* pickNumber(s, roomUpTo(s, inYourGrave(s).length)));
        yield* until(s, "turn", forbid("phase", (_, e) => e.name === "battle"));
      },
    },
    targets: [{ ...inGrave((s, _, id) => revivable(s, id)), count: (s) => marks(s, s.self) }],
    summons: true,
    takes: ["grave"],
    *run(c) {
      const there = target(c);
      const room = roomUpTo(c, there.length);
      let summoned = 0;
      for (const id of room ? yield* choose(c, "summon", there, room) : []) {
        if ((yield* summon(c, id)) !== undefined) summoned++;
      }
      if (summoned) yield* gainLife(c, c.you, -1000 * summoned);
    },
  }),

  "Instant Fusion": once({
    once: "activation",
    if: (s) => instant(s).length > 0,
    cost: payLife(() => 1000),
    summons: true,
    *run(c) {
      const [id] = yield* choose(c, "summon", instant(c));
      if (id === undefined) return;
      const now = yield* summon(c, id, undefined, c.you, "fusion");
      if (now === undefined) return;
      const same = staysSame(c, now);
      for (const rule of cannotAttack((s, it) => same(s, it))) yield* until(c, "game", rule);
      yield* until(c, "turn", then("phase", (s, e) => e.name === "end" && same(s, now), (d) => destroy(d, [now])));
    },
  }),

  "Fire Formation - Tenki": stays(
    {
      once: "activation",
      takes: ["deck"],
      *run(c) {
        if (inDeck(c, smallBeastWarrior) && (yield* may(c, "add a card"))) yield* search(c, smallBeastWarrior);
      },
    },
    change("adjust", (s, f, id) => yours(s, id) && f.race === "Beast-Warrior", (_, f) => plus(f, 100, 0)),
  ),

  "Forbidden Droplet": once({
    once: "activation",
    during: ["open", "damage"],
    if: beforeDamage,
    cost: {
      can: (s) => droplets(s).length > 0 && sendable(s).length > 0,
      *pay(s) {
        const sent = yield* choose(s, "send to graveyard", sendable(s), 1, droplets(s).length);
        const types = sent.reduce((bits, id) => bits | typesOf(s, id), 0);
        yield* s.g.do(...sent.map((id) => ({ type: "move", id, to: "grave", how: "cost" }) as const));
        yield* mark(s, s.self, sent.length * EACH_SENT + types);
      },
    },
    silences: (s, answer) => answer.player !== s.you && (marks(s, s.self) % EACH_SENT & typesOf(s, answer.id)) !== 0,
    *run(c) {
      const many = Math.floor(marks(c, c.self) / EACH_SENT);
      const there = droplets(c);
      if (there.length < many) return;
      for (const id of yield* choose(c, "negate", there, many)) {
        const same = staysSame(c, id);
        yield* until(c, "turn", negates((s, _, it) => same(s, it)));
        const half = Math.ceil((c.g.face(id).atk ?? 0) / 2);
        yield* until(c, "turn", change("adjust", (s, _, it) => same(s, it), () => ({ atk: half })));
      }
    },
  }),

  "Moon Mirror Shield": equip(
    monster((s, _, id) => faceUp(s, id)),
    on("moment", (s, e) => e.name === "calculation" && opposing(s) !== undefined, {
      *run(c) {
        const [on, it] = [linked(c), opposing(c)];
        if (on === undefined || it === undefined || !faceUp(c, on)) return;
        const face = c.g.face(it);
        const value = Math.max(face.atk ?? 0, face.def ?? 0) + 100;
        const same = staysSame(c, on);
        // Until the damage is worked out, and no longer.
        yield* until(c, "battle", change("adjust", (s, _, id) => same(s, id) && beforeDamage(s),
          (_, f) => ({ atk: value, def: f.def === null ? null : value })));
      },
    }),
    on("move", (s, e) => e.now === s.self && e.to === "grave" && ["monster", "spell"].includes(e.from!) &&
      !s.g.known(e.id).state.down, {
      cost: payLife(() => 500),
      takes: ["grave"],
      *run(c) {
        if (!c.g.thing(c.self)) return;
        if (yield* may(c, "place it on top")) yield* toDeckTop(c, [c.self]);
        else yield* c.g.do({ type: "move", id: c.self, to: "deck", at: "bottom" });
      },
    }, { zones: ["grave"] }),
  ),

  "Macro Cosmos": stays(
    {
      summons: true,
      takes: ["deck"],
      *run(c) {
        if (monsterRoom(c) && summonable(c, helios).length && (yield* may(c, "summon Helios"))) {
          yield* summonOne(c, helios);
        }
      },
    },
    ...banishesInstead(() => true),
  ),
} satisfies Record<string, Program>;
