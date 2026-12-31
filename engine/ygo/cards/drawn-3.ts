// The third ten cards drawn at random, in the order they were drawn.

import {
  burn, canSummon, faceUp, field, grave, inGrave, isMonster, isSpell, named, once, other, placeCounter,
  removeCounters, stays, summon, target, whenDestroyed, yours,
} from "../effects.ts";
import type { Face, Id, Program, Scope } from "../effects.ts";

const isAlien = (f: Face): boolean => isMonster(f) && named(f, "Alien");

const spells = (s: Scope): Id[] => grave(s, s.you).filter((id) => isSpell(s.g.face(id)));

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

  "Magical Explosion": once({
    if: (s) => !s.g.zone("hand", s.you).length && spells(s).length > 0,
    *run(c) { yield* burn(c, other(c.you), 200 * spells(c).length); },
  }),

  "Parsec, the Interstellar Dragon": [{
    kind: "no tributes",
    if: (s) => field(s, s.you).some((id) => faceUp(s, id) && s.g.face(id).level === 8 && !s.g.face(id).kinds.includes("Xyz")),
  }],
} satisfies Record<string, Program>;
