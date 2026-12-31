// The third ten cards drawn at random, in the order they were drawn.

import {
  canSummon, inGrave, isMonster, named, placeCounter, removeCounters, stays, summon, target, whenDestroyed, yours,
} from "../effects.ts";
import type { Face, Program } from "../effects.ts";

const isAlien = (f: Face): boolean => isMonster(f) && named(f, "Alien");

export const drawn3 = {
  "Code A Ancient Ruins": stays(
    {},
    whenDestroyed((s, f, id) => s.g.known(id).zone === "monster" && isAlien(f), (c) => placeCounter(c, c.self, "A")),
    {
      kind: "use",
      effect: {
        once: "card",
        cost: removeCounters("A", 2),
        targets: [inGrave((s, f, id) => yours(s, id) && isAlien(f) && canSummon(s, id))],
        summons: true,
        takes: ["grave"],
        *run(c) { for (const id of target(c)) yield* summon(c, id); },
      },
    },
  ),
} satisfies Record<string, Program>;
