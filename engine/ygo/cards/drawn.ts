// Ten cards drawn at random from all of them after the rulebook was written, in
// the order they were drawn.

import {
  attach, banishThis, changePosition, choose, grave, isMonster, justNow, monster, once,
  other, target, whose, yours,
} from "../effects.ts";
import type { Program } from "../effects.ts";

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
} satisfies Record<string, Program>;
