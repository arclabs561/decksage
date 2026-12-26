// Ten cards drawn at random after the engine was finished, to see what a card
// nobody planned for costs. Kept in the order they were drawn.

import {
  activate, adjust, banishThis, card, inGraveyard, isResonator, target, toHand, yours,
} from "../effects.ts";

export const drawn = {
  "Alvarez, the Demon Castle": card(
    adjust((s, id, f) => f.races.includes("Vampire") && s.g.thing(id)!.controller === s.you, 200),
    activate("return a Vampire", { will: "{B}", price: banishThis }, {
      targets: [inGraveyard((c, f, id) => isResonator(f) && f.races.includes("Vampire") && yours(c, f, id))],
      run: (c) => toHand(c, target(c)),
    }),
  ),
};
