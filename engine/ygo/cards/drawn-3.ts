// The third ten cards drawn at random, in the order they were drawn.

import {
  burn, canDraw, canSetThis, canSummon, draw, faceUp, field, grave, inGrave, instead, isMonster, isSpell, named,
  once, onceKey, other, placeCounter, removeCounters, setThis, stays, summon, target, toDeckBottom, until,
  whenDestroyed, yours,
} from "../effects.ts";
import type { Effect, Face, Id, Player, Program, Scope } from "../effects.ts";

const isAlien = (f: Face): boolean => isMonster(f) && named(f, "Alien");

const spells = (s: Scope): Id[] => grave(s, s.you).filter((id) => isSpell(s.g.face(id)));

/** How many cards this player has on the field. */
const cardsOf = (s: Scope, player: Player): number => field(s, player).length + field(s, player, "spell").length;
/** Both effects of Backup Team count as one for what can be used in a turn. */
const unusedTeam = (s: Scope): boolean => !s.g.table.spent.includes(onceKey(s, "either"));
const useTeam: NonNullable<Effect["cost"]> = {
  can: unusedTeam,
  *pay(s) { yield* s.g.do({ type: "spend", what: onceKey(s, "either") }); },
};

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

  "Backup Team": once(
    {
      if: (s) => cardsOf(s, other(s.you)) > 0 && canDraw(s, cardsOf(s, other(s.you))),
      cost: useTeam,
      takes: ["deck"],
      *run(c) {
        const before = c.g.zone("hand", c.you).length;
        yield* draw(c, cardsOf(c, other(c.you)));
        yield* toDeckBottom(c, c.g.zone("hand", c.you), c.g.zone("hand", c.you).length - before);
      },
    },
    {
      kind: "use",
      zones: ["grave"],
      effect: {
        speed: 2,
        if: (s) => s.g.table.phase === "end" && cardsOf(s, other(s.you)) > cardsOf(s, s.you) && canSetThis(s),
        cost: useTeam,
        *run(c) {
          if (!c.g.thing(c.self) || !canSetThis(c)) return;
          const now = yield* setThis(c);
          yield* until(c, "game", instead("move", (_, e) => e.id === now && e.to !== "banished",
            function* (_, e) { return [{ ...e, to: "banished" }]; }));
        },
      },
    },
  ),
} satisfies Record<string, Program>;
