// Traps that most players know.

import {
  burn, canDraw, cannotAttack, cardActivated, destroy, destroyed, discardOne, banish, draw, faceUp, field, forbid,
  isTrap, justNow, justSummoned, levelOf, monster, monsterActivated, negateAndDestroy, negateAttack,
  negateSummon, negates, once, other, payLife, printed, setFromHand, spellOrTrap, stays, target, theirAttacker, toHand,
  until, yours, yourTurn,
} from "../effects.ts";
import type { Act, Id, Play, Program, Scope } from "../effects.ts";

const theyAttacked = (s: Scope): boolean => !yourTurn(s) && justNow(s, "attack", () => true);
/** Does something to the monster that has just attacked. */
const answersAttack = (run: (c: Act, id: Id) => Play): Program =>
  once({
    targets: [theirAttacker],
    *run(c) {
      for (const id of target(c)) yield* run(c, id);
    },
  });

/** The summon that is being tried, if it is a special one and nothing has responded yet. */
const trySpecial = (s: Scope): boolean =>
  s.g.table.attempt !== null && !["normal", "set", "flip"].includes(s.g.table.attempt.how) &&
  !s.g.all("chain").length;

const attackers = (s: Scope): Id[] =>
  field(s, other(s.you)).filter((id) => s.g.thing(id)!.state.pos === "attack");
const all = (s: Scope): readonly Id[] => s.g.all("monster");

export const stapleTraps = {
  "Mirror Force": once({
    if: (s) => theyAttacked(s) && attackers(s).length > 0,
    run: (c) => destroy(c, attackers(c)),
  }),
  "Sakuretsu Armor": answersAttack((c, id) => destroy(c, [id])),
  "Dimensional Prison": answersAttack(function* (c, id) { yield* banish(c, [id]); }),
  "Magic Cylinder": answersAttack(function* (c, id) {
    if (yield* negateAttack(c)) yield* burn(c, other(c.you), c.g.face(id).atk ?? 0);
  }),
  "Negate Attack": answersAttack(function* (c) {
    yield* negateAttack(c, true);
  }),

  "Trap Hole": once({
    targets: [{
      ...monster((s, f, id) => faceUp(s, id) && (f.atk ?? 0) >= 1000),
      now: (s, id) => !yours(s, id) && justSummoned(s, id, ["normal", "flip"]),
    }],
    run: (c) => destroy(c, target(c)),
  }),
  "Torrential Tribute": once({
    if: (s) => all(s).some((id) => justSummoned(s, id)),
    run: (c) => destroy(c, all(c)),
  }),

  "Compulsory Evacuation Device": once({ targets: [monster()], run: (c) => toHand(c, target(c)) }),

  "Dust Tornado": once({
    targets: [spellOrTrap((s, _, id) => !yours(s, id))],
    *run(c) {
      if (yield* destroyed(c, target(c))) yield* setFromHand(c);
    },
  }),

  "Ring of Destruction": once({
    once: "activation",
    if: (s) => !yourTurn(s),
    targets: [monster((s, f, id) => faceUp(s, id) && !yours(s, id) && (f.atk ?? 0) <= s.g.table.life[other(s.you)])],
    *run(c) {
      for (const id of target(c)) {
        const amount = printed(c.g, id).atk ?? 0;
        if (!(yield* destroyed(c, [id])) || !(yield* burn(c, c.you, amount))) continue;
        if (c.g.table.life[c.you] > 0) yield* burn(c, other(c.you), amount);
      }
    },
  }),

  "Solemn Strike": once({
    during: ["open", "summon", "calculation"],
    if: (s) => monsterActivated(s) !== undefined || trySpecial(s),
    cost: payLife(() => 1500),
    *run(c) {
      const activated = monsterActivated(c);
      if (activated !== undefined) yield* negateAndDestroy(c, activated);
      else yield* negateSummon(c);
    },
  }),
  "Seven Tools of the Bandit": once({
    if: (s) => cardActivated(s, "Trap") !== undefined,
    cost: payLife(() => 1000),
    run: (c) => negateAndDestroy(c, cardActivated(c, "Trap")!),
  }),
  "Magic Jammer": once({
    if: (s) => cardActivated(s, "Spell") !== undefined,
    cost: discardOne,
    run: (c) => negateAndDestroy(c, cardActivated(c, "Spell")!),
  }),
  "Dark Bribe": once({
    if: (s) => {
      const link = cardActivated(s);
      return link !== undefined && s.g.thing(link)!.controller !== s.you && canDraw(s, 1, other(s.you));
    },
    *run(c) {
      yield* negateAndDestroy(c, cardActivated(c)!);
      yield* draw(c, 1, other(c.you));
    },
  }),

  "Threatening Roar": once({ run: (c) => until(c, "turn", forbid("attack", (s, e) => !yours(s, e.id))) }),
  "Waboku": once({
    *run(c) {
      yield* until(c, "turn", forbid("damage", (s, e) => e.battle === true && e.player === s.you));
      yield* until(c, "turn", forbid("destroy", (s, e) => e.battle === true && yours(s, e.id)));
    },
  }),

  "Just Desserts": once({
    if: (s) => field(s, other(s.you)).length > 0,
    *run(c) {
      yield* burn(c, other(c.you), 500 * field(c, other(c.you)).length);
    },
  }),
  "Jar of Greed": once({ if: (s) => canDraw(s, 1), run: (c) => draw(c) }),

  "Gravity Bind": stays({}, ...cannotAttack((s, id) => (levelOf(s, id) ?? 0) >= 4)),
  "Royal Decree": stays({}, negates((s, f, id) => isTrap(f) && id !== s.self)),
} satisfies Record<string, Program>;
