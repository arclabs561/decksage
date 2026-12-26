// Ten cards drawn at random from all of them after the rulebook was written, in
// the order they were drawn.

import {
  attach, banish, banishThis, canSummon, changePosition, choose, destroy, destroyedIfTargeted,
  discardAtRandom, equipOnly, faceUp, forbid, grants, grave, inGrave, isMonster,
  justNow, link, linked,
  monster, named, negates, on, once, other, printed, sendToGrave, shuffleDeck, specialSummoned,
  spellOrTrap, stays, summon,
  target, then, until, whose, yours,
} from "../effects.ts";
import type { Id, Program, Scope } from "../effects.ts";

/** Level 8 "Myutant" monsters to summon in place of this one, from the hand or deck. */
const otherMyutants = (s: Scope, instead: Id): Id[] =>
  (["hand", "deck"] as const).flatMap((zone) => [...s.g.zone(zone, s.you)]).filter((id) => {
    const face = printed(s.g, id);
    return isMonster(face) && named(face, "Myutant") && face.level === 8 &&
      face.attribute !== printed(s.g, instead).attribute;
  });

export const drawn = {
  "Xyz Bento": once(
    {
      during: ["open", "damage"],
      if: (s) =>
        grave(s, other(s.you)).some((id) => isMonster(s.g.face(id))) &&
        justNow(s, "move", (_, e) =>
          e.from === "monster" && whose(s, e.id) !== s.you &&
          (e.to === "grave" || (e.how === "destroy" && e.battle === true))),
      targets: [monster((s, f, id) => yours(s, id) && f.kinds.includes("Xyz"))],
      run: function* (c) {
        for (const to of target(c)) {
          const theirs = grave(c, other(c.you)).filter((id) => isMonster(c.g.face(id)));
          for (const id of yield* choose(c, "attach", theirs)) yield* attach(c, id, to);
        }
      },
    },
    {
      kind: "use",
      zones: ["grave"],
      effect: {
        speed: 2,
        cost: banishThis,
        targets: [monster((s, _, id) => s.g.thing(id)!.state.came?.from === "extra")],
        run: (c) => changePosition(c, target(c)),
      },
    },
  ),

  "Myutant Blast": equipOnly(
    monster((s, f, id) => yours(s, id) && named(f, "Myutant") && (f.level ?? 0) >= 8),
    on("damage step",
      (s, e) => e.id === linked(s) && e.target !== null && specialSummoned(s, e.target),
      {
        run: function* (c) {
          const { target: id } = c.g.table.battle!;
          if (id !== null && c.g.thing(id)) yield* banish(c, [id]);
        },
      },
      { optional: true }),
    {
      kind: "use",
      effect: {
        once: "name",
        if: (s) => linked(s) !== undefined && otherMyutants(s, linked(s)!).length > 0,
        cost: banishThis,
        run: function* (c) {
          const was = linked(c)!;
          if (!(yield* sendToGrave(c, c.g.thing(was) ? [was] : []))) return;
          const [id] = yield* choose(c, "summon", otherMyutants(c, was));
          if (id !== undefined) yield* summon(c, id);
          yield* shuffleDeck(c);
        },
      },
    },
  ),

  "Reaper on the Nightmare": [
    forbid("destroy", (s, e) => e.id === s.self && e.battle === true),
    destroyedIfTargeted,
    { kind: "direct" },
    on("damage",
      (s, e) => e.source === s.self && e.battle === true && e.player !== s.you &&
        s.g.table.battle?.target === null,
      { run: (c) => discardAtRandom(c, other(c.you)) }),
  ],

  "Reverse Breaker": equipOnly(
    monster((s, f, id) => faceUp(s, id) && named(f, "Utopia")),
    on("attack", (s, e) => e.id === linked(s), {
      targets: [spellOrTrap((s, _, id) => !yours(s, id))],
      silences: (s, answer) => answer.card && answer.player !== s.you,
      run: (c) => destroy(c, target(c)),
    }),
  ),

  "Restoration of the Monarchs": stays(
    {
      once: "name",
      targets: [inGrave((s, f, id) =>
        yours(s, id) && (f.atk === 2400 || f.atk === 2800) && f.def === 1000 && canSummon(s, id))],
      run: function* (c) {
        for (const id of target(c)) {
          const now = yield* summon(c, id, "defence");
          if (now === undefined) continue;
          yield* until(c, "game", negates((_, __, it) => it === now));
          yield* link(c, now);
        }
      },
    },
    { kind: "equip" },
    grants((s, _, id) => id === linked(s), { kind: "tribute", worth: 2 }),
    then("move", (s, e) => e.id === s.self, (c) => destroy(c, [linked(c) ?? -1])),
  ),
} satisfies Record<string, Program>;
