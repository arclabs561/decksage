// Made-up facts for the ten cards drawn at random. Only names, types, races and
// attributes are real, because the programs ask about them.

import { drawn } from "../fow/cards/drawn.ts";
import type { Entry } from "../fow/rules.ts";
import type { Facts } from "../fow/types.ts";
import { facts, resonator, vanilla } from "./table.ts";

const FACTS: Record<keyof typeof drawn, Facts> = {
  "Alvarez, the Demon Castle": facts(
    { name: "Alvarez, the Demon Castle", types: ["Addition:Field"], cost: "{1}" }),
};

export const CARDS: [string, Entry][] = [
  ...Object.entries(drawn).map(([key, program]): [string, Entry] =>
    [key, { facts: FACTS[key as keyof typeof drawn], program }]),
  ["Bat", vanilla(resonator("Bat", 100, 100, { races: ["Vampire"] }))],
];
