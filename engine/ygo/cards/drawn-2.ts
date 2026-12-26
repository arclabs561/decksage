// Ten more cards drawn at random, in the order they were drawn.

import {
  beforeDamage, byEffect, equipThis, faceUp, field, forbid, inDeck, isMonster, monster, named, search, spellRoom,
  summoned, target, whileEquipped, yours,
} from "../effects.ts";
import type { Face, Program, Scope } from "../effects.ts";

const isTemple = (f: Face): boolean => f.name === "Temple of the Kings";
const hasTemple = (s: Scope): boolean =>
  field(s, s.you, "spell").some((id) => faceUp(s, id) && isTemple(s.g.face(id)));
const forTemple = (f: Face): boolean =>
  isTemple(f) || (!isMonster(f) && !!f.mentions?.includes("Temple of the Kings"));

export const drawn2 = {
  "The Man with the Mark": [
    summoned({
      once: "name",
      if: (s) => inDeck(s, forTemple),
      *run(c) {
        yield* search(c, forTemple, ["hand", "grave"]);
      },
    }),
    forbid("destroy", (s, e) => (e.battle || byEffect(s, e)) && hasTemple(s) &&
      (e.id === s.self || (yours(s, e.id) && isMonster(s.g.face(e.id)) && named(s.g.face(e.id), "Apophis")))),
    forbid("destroy", (s, e) => byEffect(s, e) && yours(s, e.id) && isTemple(s.g.face(e.id))),
  ],

  "Sari of the Silverwing Axe": [
    {
      kind: "use",
      zones: ["hand", "monster"],
      effect: {
        once: "name",
        speed: 2,
        during: ["open", "damage"],
        if: (s) => spellRoom(s) && beforeDamage(s),
        targets: [monster((s, _, id) => faceUp(s, id) && id !== s.self)],
        run: (c) => equipThis(c, target(c)[0]),
      },
    },
    ...whileEquipped((_, f) => ({ atk: (f.atk ?? 0) + 100, def: (f.def ?? 0) + 100 })),
  ],
} satisfies Record<string, Program>;
