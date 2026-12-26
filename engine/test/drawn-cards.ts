// Made-up facts for the ten cards drawn at random. Only names, types, races and
// attributes are real, because the programs ask about them.

import { drawn } from "../fow/cards/drawn.ts";
import type { Entry } from "../fow/rules.ts";
import type { Facts } from "../fow/types.ts";
import { chantCard, facts, resonator, vanilla } from "./table.ts";

const FACTS: Record<keyof typeof drawn, Facts> = {
  "Alvarez, the Demon Castle": facts(
    { name: "Alvarez, the Demon Castle", types: ["Addition:Field"], cost: "{1}" }),
  "Summoning from the Fairy Tale World": chantCard("Summoning from the Fairy Tale World", "{1}"),
  "Prideful Mage": resonator("Prideful Mage", 100, 100),
  "Starving Dragon": resonator("Starving Dragon", 1000, 1000),
  "Angled Fires of Tindalos": resonator("Angled Fires of Tindalos", 0, 0, { cost: "{B}{X}" }),
  "Riven Emotion: Compassion and Indifference": resonator(
    "Riven Emotion: Compassion and Indifference", 400, 400,
    { cost: "{W}{R}{U}{G}{B}", attributes: ["W", "R", "U", "G", "B"] }),
  "Yggdrasil, the World Tree": facts({ name: "Yggdrasil, the World Tree", types: ["Ruler"] }),
};

export const CARDS: [string, Entry][] = [
  ...Object.entries(drawn).map(([key, program]): [string, Entry] =>
    [key, { facts: FACTS[key as keyof typeof drawn], program }]),
  ["Bat", vanilla(resonator("Bat", 100, 100, { races: ["Vampire"] }))],
  ["Tale", vanilla(resonator("Tale", 100, 100, { races: ["Fairy Tale"] }))],
  ["Other Tale", vanilla(resonator("Other Tale", 100, 100, { races: ["Fairy Tale"] }))],
  ["Millium", vanilla(facts({ name: "Millium, Prince of the Light Palace", types: ["Ruler"] }))],
  ["Costly", vanilla(resonator("Costly", 100, 100, { cost: "{5}" }))],
  ["Cthulhu Lord", vanilla(facts(
    { name: "Cthulhu Lord", types: ["J-Ruler"], races: ["Cthulhu"], atk: 500, def: 500 }))],
  ["Avatar", vanilla(resonator("Avatar of the Seven Lands, Alice", 100, 100))],
  ["Blade", vanilla(facts({ name: "Blade of the Seven Lands, Excalibur X", types: ["Regalia"], cost: "{1}" }))],
];
