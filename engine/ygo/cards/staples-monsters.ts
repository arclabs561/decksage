// Monsters that most players know.

import {
  banish, beaten, burn, canSummonFromDeck, cardInGrave, cardOnField, change, destroy, destroysTargets, detachOne, dooms, discard,
  discardAtRandom, draw, faceUp, field, flip, forbid, hasMaterial, inGrave, isMonster, isSpell, isTrap, mainPhase,
  mark, marks, monster, named, negateAttack, negates, on, other, plus, printed, search, sendThis, sentToGrave,
  spellOrTrap, staysSame, summonFromDeck, target, toDeckTop, toHand, tribute, tributeSummoned, until, xyz, yours, yourTurn,
} from "../effects.ts";
import type { Face, Id, Program, Scope } from "../effects.ts";

/** Brings a weak monster with this attribute from the deck when it is beaten. */
const recruits = (attribute: string): Program => {
  const weak = (f: Face) => f.attribute === attribute && f.atk !== null && f.atk <= 1500;
  return [beaten({ if: (s) => canSummonFromDeck(s, weak), summons: true, takes: ["deck"], run: (c) => summonFromDeck(c, weak, "attack") })];
};

const theirMonster = monster((s, _, id) => !yours(s, id));
const isKeeper = (f: Face): boolean => named(f, "Gravekeeper's") && f.atk !== null && f.atk <= 1500;
const isWeak = (f: Face): boolean => isMonster(f) && f.def !== null && f.def <= 1500;

/** The other monster in this one's battle, if there is one and it is still there. */
const opponent = (s: Scope): Id | undefined => {
  const { attacker, target: against } = s.g.table.battle!;
  const id = s.self === attacker ? against : s.self === against ? attacker : null;
  return id !== null && s.g.thing(id) ? id : undefined;
};

export const stapleMonsters = {
  "Mystic Tomato": recruits("DARK"),
  "Shining Angel": recruits("LIGHT"),
  "Giant Rat": recruits("EARTH"),
  "Mother Grizzly": recruits("WATER"),
  "UFO Turtle": recruits("FIRE"),
  "Flying Kamakiri #1": recruits("WIND"),

  "Witch of the Black Forest": [
    sentToGrave({
      once: "name",
      takes: ["deck"],
      *run(c) {
        const got = yield* search(c, isWeak);
        if (got === undefined) return;
        const { name } = printed(c.g, got);
        yield* until(c, "turn", forbid("activate", (s, e) => e.player === s.you && printed(s.g, e.id).name === name));
      },
    }),
  ],

  "Magician of Faith": [
    flip({ targets: [cardInGrave((s, f, id) => yours(s, id) && isSpell(f))], takes: ["grave"], run: (c) => toHand(c, target(c)) }),
  ],
  "Mask of Darkness": [
    flip({ targets: [cardInGrave((s, f, id) => yours(s, id) && isTrap(f))], takes: ["grave"], run: (c) => toHand(c, target(c)) }),
  ],
  "Penguin Soldier": [
    flip({ targets: [{ ...monster(), most: 2 }], run: (c) => toHand(c, target(c)) }, true),
  ],
  "Hane-Hane": [flip({ targets: [monster()], run: (c) => toHand(c, target(c)) })],
  "Old Vindictive Magician": [flip({ targets: [theirMonster], ...destroysTargets })],
  "Night Assailant": [
    flip({ targets: [theirMonster], ...destroysTargets }),
    on("move", (s, e) => e.now === s.self && e.from === "hand" && e.to === "grave", {
      targets: [inGrave((s, f, id) => yours(s, id) && f.kinds.includes("Flip") && f.name !== "Night Assailant")],
      takes: ["grave"],
      run: (c) => toHand(c, target(c)),
    }, { zones: ["grave"] }),
  ],
  "Morphing Jar": [
    flip({
      takes: ["deck"],
      *run(c) {
        yield* discard(c, [...c.g.zone("hand", 0), ...c.g.zone("hand", 1)]);
        const { active } = c.g.table;
        yield* draw(c, 5, active);
        yield* draw(c, 5, other(active));
      },
    }),
  ],
  "Gravekeeper's Spy": [
    flip({ if: (s) => canSummonFromDeck(s, isKeeper), summons: true, takes: ["deck"], run: (c) => summonFromDeck(c, isKeeper) }),
  ],

  "Cyber Dragon": [
    { kind: "procedure", if: (s) => !field(s, s.you).length && field(s, other(s.you)).length > 0 },
  ],

  "Exiled Force": [{
    kind: "use",
    effect: {
      cost: tribute((s, _, id) => id === s.self),
      targets: [monster((s, _, id) => id !== s.self)],
      ...destroysTargets,
    },
  }],

  "Breaker the Magical Warrior": [
    on("move", (s, e) => e.now === s.self && e.summon === "normal", {
      *run(c) {
        if (c.g.thing(c.self) && faceUp(c, c.self) && !marks(c, c.self)) yield* mark(c, c.self);
      },
    }),
    change("adjust", (s, _, id) => id === s.self && marks(s, id) > 0, (s, f) => plus(f, 300 * marks(s, s.self))),
    {
      kind: "use",
      effect: {
        cost: {
          can: (s) => marks(s, s.self) > 0,
          *pay(s) { yield* mark(s, s.self, -1); },
        },
        targets: [spellOrTrap()],
        ...destroysTargets,
      },
    },
  ],

  "D.D. Warrior Lady": [
    on("fought", (s) => opponent(s) !== undefined, {
      *run(c) {
        const foe = opponent(c);
        yield* banish(c, [...(foe === undefined ? [] : [foe]), c.self].filter((id) => c.g.thing(id)));
      },
    }, { optional: true }),
  ],
  "Wall of Illusion": [
    on("fought", (s) => s.g.table.battle!.target === s.self && !s.g.known(s.g.table.battle!.attacker).state.doomed, {
      *run(c) {
        const { attacker } = c.g.table.battle!;
        if (c.g.thing(attacker)) yield* toHand(c, [attacker]);
      },
    }),
  ],
  "Airknight Parshath": [
    { kind: "pierces" },
    on("damage", (s, e) => e.source === s.self && e.battle === true && e.player !== s.you, { takes: ["deck"], run: (c) => draw(c) }),
  ],

  "Mobius the Frost Monarch": [
    tributeSummoned({ targets: [{ ...spellOrTrap(), most: 2 }], ...destroysTargets }, true),
  ],
  "Zaborg the Thunder Monarch": [tributeSummoned({ targets: [monster()], ...destroysTargets })],
  "Thestalos the Firestorm Monarch": [
    tributeSummoned({
      *run(c) {
        const gone = yield* discardAtRandom(c, other(c.you));
        if (gone === undefined) return;
        const face = printed(c.g, gone);
        if (isMonster(face)) yield* burn(c, other(c.you), 100 * (face.level ?? 0));
      },
    }),
  ],
  "Raiza the Storm Monarch": [tributeSummoned({ targets: [cardOnField()], run: (c) => toDeckTop(c, target(c)) })],
  "Caius the Shadow Monarch": [
    tributeSummoned({
      targets: [cardOnField()],
      *run(c) {
        for (const id of target(c)) {
          const [now] = yield* banish(c, [id]);
          if (now === undefined) continue;
          const face = printed(c.g, now);
          if (isMonster(face) && face.attribute === "DARK") yield* burn(c, other(c.you), 1000);
        }
      },
    }),
  ],

  "Effect Veiler": [{
    kind: "use",
    zones: ["hand"],
    effect: {
      speed: 2,
      if: (s) => mainPhase(s) && !yourTurn(s),
      cost: sendThis,
      targets: [monster((s, f, id) => !yours(s, id) && faceUp(s, id) && f.kinds.includes("Effect"))],
      *run(c) {
        for (const id of target(c)) {
          const same = staysSame(c, id);
          yield* until(c, "turn", negates((s, _, it) => same(s, it)));
        }
      },
    },
  }],

  "Number 39: Utopia": [
    xyz(2),
    on("attack", () => true, {
      cost: detachOne,
      *run(c) { yield* negateAttack(c); },
    }, { optional: true }),
    on("attack", (s, e) => e.target === s.self && !hasMaterial(s), { ...dooms((c) => [c.self]), run: (c) => destroy(c, [c.self]) }),
  ],
} satisfies Record<string, Program>;
