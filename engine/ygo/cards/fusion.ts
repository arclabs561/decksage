// The first card that Fusion Summons, and the two that "Reaper on the Nightmare" is made from.

import { canFuse, destroyedIfTargeted, forbid, fuse, once, robs } from "../effects.ts";
import type { Program } from "../effects.ts";

export const fusion = {
  "Polymerization": once({ if: canFuse, summons: true, run: fuse }),

  "Spirit Reaper": [
    forbid("destroy", (s, e) => e.id === s.self && e.battle === true),
    destroyedIfTargeted,
    robs,
  ],

  "Nightmare Horse": [{ kind: "direct" }],
} satisfies Record<string, Program>;
