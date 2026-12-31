// The ten cards the Yu-Gi-Oh! rulebook was designed against.

import {
  canSummon, cardActivated, discardThis, destroy, destroysTargets, equip, faceUp, field, flip, forbid, gainLife, inGrave,
  isMonster, isTrap, link, linked, monster, negateAndDestroy, negateSummon, negates, on, once,
  onField, other, payLife, printed, search, sentToGrave, spellOrTrap, stays, summon,
  takesControl, target, then, tryingToSummon, turnUp, until, yours,
} from "../effects.ts";
import type { Program } from "../effects.ts";

export const design = {
  "Jinzo": [
    forbid("activate", (s, e) =>
      isTrap(printed(s.g, e.id)) && (e.card || onField(s.g.thing(e.id)?.zone))),
    negates((_, face) => isTrap(face)),
  ],

  "Skill Drain": stays(
    { cost: payLife(() => 1000) },
    negates((s, _, id) => s.g.thing(id)!.zone === "monster"),
  ),

  "Man-Eater Bug": [
    flip({ targets: [monster()], ...destroysTargets }),
  ],

  "Sangan": [
    sentToGrave({
      once: "name",
      takes: ["deck"],
      run: function* (c) {
        const got = yield* search(c, (f) => isMonster(f) && f.atk !== null && f.atk <= 1500);
        if (got === undefined) return;
        const { name } = printed(c.g, got);
        yield* until(c, "turn", forbid("activate", (s, e) =>
          e.player === s.you && printed(s.g, e.id).name === name));
      },
    }),
  ],

  "Solemn Judgment": once({
    during: ["open", "summon"],
    if: (s) => cardActivated(s) !== undefined || tryingToSummon(s),
    cost: payLife((life) => Math.floor(life / 2)),
    run: function* (c) {
      const activated = cardActivated(c);
      if (activated !== undefined) yield* negateAndDestroy(c, activated);
      else yield* negateSummon(c);
    },
  }),

  "Call of the Haunted": stays(
    {
      targets: [inGrave((s, _, id) => yours(s, id) && canSummon(s, id))],
      summons: true,
      takes: ["grave"],
      run: function* (c) {
        for (const id of target(c)) {
          const now = yield* summon(c, id, "attack");
          if (now !== undefined) yield* link(c, now);
        }
      },
    },
    then("move", (s, e) => e.id === s.self, (c) => destroy(c, [linked(c) ?? -1])),
    then("move", (s, e) => e.id === linked(s) && e.how === "destroy", (c) => destroy(c, [c.self])),
  ),

  "Snatch Steal": equip(
    monster((s, _, id) => !yours(s, id) && faceUp(s, id)),
    takesControl,
    on("phase", (s, e) => e.name === "standby" && s.g.table.active !== s.you, {
      run: (c) => gainLife(c, other(c.you), 1000),
    }),
  ),

  "Swords of Revealing Light": stays(
    {
      run: function* (c) {
        const theirs = field(c, other(c.you));
        yield* turnUp(c, theirs.filter((id) => !faceUp(c, id)));
      },
    },
    forbid("attack", (s, e) => !yours(s, e.id)),
    then("phase", (s, e) => {
      const { turn, active } = s.g.table;
      const theirTurns = (turn - s.g.thing(s.self)!.state.arrived! + 1) / 2;
      return e.name === "end" && active !== s.you && theirTurns >= 3;
    }, (c) => destroy(c, [c.self])),
  ),

  "Kuriboh": [
    {
      kind: "use",
      zones: ["hand"],
      effect: {
        speed: 2,
        during: ["calculation"],
        if: (s) => s.g.table.active !== s.you,
        cost: discardThis,
        run: (c) => until(c, "battle", forbid("damage", (s, e) =>
          e.battle === true && e.player === s.you)),
      },
    },
  ],

  "Mystical Space Typhoon": once({
    targets: [spellOrTrap()],
    ...destroysTargets,
  }),
} satisfies Record<string, Program>;
