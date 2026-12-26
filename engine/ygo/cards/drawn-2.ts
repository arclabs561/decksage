// Ten more cards drawn at random, in the order they were drawn.

import {
  beforeDamage, byEffect, called, choose, equipThis, faceUp, field, forbid, inDeck, instead, isMonster, linkWith, may,
  monster, named, on, onceKey, outsideDamage, search, specialSummoned, spellRoom, summoned, target, toHand,
  whileEquipped, whose, yours,
} from "../effects.ts";
import type { Face, Id, Program, Scope } from "../effects.ts";

const isTemple = (f: Face): boolean => f.name === "Temple of the Kings";
const hasTemple = (s: Scope): boolean =>
  field(s, s.you, "spell").some((id) => faceUp(s, id) && isTemple(s.g.face(id)));
const forTemple = (f: Face): boolean =>
  isTemple(f) || (!isMonster(f) && !!f.mentions?.includes("Temple of the Kings"));

/** Your "Harpie" monsters among cards that are about to be destroyed. */
const harpies = (s: Scope, { ids, battle }: { ids: readonly Id[]; battle?: boolean }): Id[] =>
  ids.filter((id) => yours(s, id) && isMonster(s.g.face(id)) && named(s.g.face(id), "Harpie") &&
    s.g.allows({ type: "destroy", id, ...(battle ? { battle } : {}) }));
/** Your spells and traps that can be destroyed to save them. */
const spare = (s: Scope, ids: readonly Id[]): Id[] =>
  field(s, s.you, "spell").filter((id) => !ids.includes(id) && s.g.allows({ type: "destroy", id }));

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

  "Harpie Conductor": [
    linkWith(2, (_, f) => f.attribute === "WIND"),
    called("Harpie Lady"),
    instead("destroy all",
      (s, e) => (e.battle || byEffect(s, e)) && harpies(s, e).length > 0 && spare(s, e.ids).length > 0 &&
        !s.g.table.spent.includes(onceKey(s, "save")),
      function* (s, e) {
        if (!(yield* may(s, "save your Harpie monsters"))) return [e];
        const saved = harpies(s, e);
        const [id] = yield* choose(s, "destroy", spare(s, e.ids));
        return [
          { type: "spend", what: onceKey(s, "save") },
          { type: "destroy", id: id! },
          { ...e, ids: e.ids.filter((i) => !saved.includes(i)) },
        ];
      }),
    on("move",
      (s, e) => e.id !== s.self && s.g.thing(s.self) !== undefined && e.from === "monster" && e.to === "hand" &&
        whose(s, e.id) === s.you && s.g.known(e.id).owner === s.you && named(s.g.face(e.id), "Harpie"),
      {
        once: "name",
        if: outsideDamage,
        targets: [monster((s, _, id) => !yours(s, id) && specialSummoned(s, id))],
        run: (c) => toHand(c, target(c)),
      },
      { optional: true }),
  ],
} satisfies Record<string, Program>;
