// Cards that answer effects, and that make tokens, with made-up numbers.

import { burn, canSummon, discardThis, inGrave, stays, summon, target, yours } from "../ygo/effects.ts";
import { reacting } from "../ygo/cards/reacting.ts";
import type { Entry } from "../ygo/rules.ts";
import type { Facts, Setup } from "../ygo/types.ts";
import { CARDS as OLDER } from "./ygo-played-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

const of = (attribute: string, race: string, facts: Facts): Facts => ({ ...facts, attribute, race });
const FACTS: Readonly<Record<keyof typeof reacting, Facts>> = {
  "Stardust Dragon": of("WIND", "Dragon", monster("Stardust Dragon", 7, 2300, 2100, "Synchro", "Effect")),
  "Starlight Road": trap("Starlight Road"),
  "My Body as a Shield": spell("My Body as a Shield", "Quick-Play"),
  "Solemn Warning": trap("Solemn Warning", "Counter"),
  "Royal Oppression": trap("Royal Oppression", "Continuous"),
  "Gorz the Emissary of Darkness": of("DARK", "Fiend", monster("Gorz the Emissary of Darkness", 7, 2600, 2400, "Effect")),
  "Dandylion": of("EARTH", "Plant", monster("Dandylion", 3, 200, 400, "Effect")),
  "Scapegoat": spell("Scapegoat", "Quick-Play"),
  "Cold Wave": spell("Cold Wave"),
};
const NEW = Object.entries(FACTS).map(([name, facts]): [string, Entry] =>
  [name, { facts, program: reacting[name as keyof typeof reacting] }]);

/** A spell that summons once it is there, and a monster that hurts its own player from the hand. */
const MADE_UP: readonly [string, Entry][] = [
  ["Old Altar", {
    facts: spell("Old Altar", "Continuous"),
    program: stays({}, {
      kind: "use",
      effect: {
        targets: [inGrave((s, _, id) => yours(s, id) && canSummon(s, id))],
        summons: true,
        *run(c) { for (const id of target(c)) yield* summon(c, id, "attack"); },
      },
    }),
  }],
  ["Backfire", {
    facts: monster("Backfire", 1, 100, 100, "Effect"),
    program: [{ kind: "use", zones: ["hand"], effect: { cost: discardThis, *run(c) { yield* burn(c, c.you, 500); } } }],
  }],
];

export const CARDS = new Map<string, Entry>([...OLDER, ...MADE_UP, ...NEW]);

const main = Object.keys(FACTS).filter((name) => name !== "Stardust Dragon");
const others = ["Earth Tuner", "Raigeki", "Dark Hole", "Mystical Space Typhoon", "Monster Reborn", "Call of the Haunted",
  "Man-Eater Bug", "Divine Wrath", "Torrential Tribute", "Book of Moon", "Lonefire Blossom", "Ookazi", "Skill Drain"];
export const DECK: Setup = {
  main: [...main, ...main, ...others, ...others, ...Array(6).fill("Small")],
  extra: ["Stardust Dragon", "Stardust Dragon", "Black Rose Dragon"],
};
