// Made-up facts for the ten cards drawn at random. Only names, types, races and
// attributes are real, because the programs ask about them.

import { drawn } from "../fow/cards/drawn.ts";
import {
  card, chant, destroy, firstStrike, flying, isResonator, pierce, precision, resonator as aResonator, target,
} from "../fow/effects.ts";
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
  "Dark Charlotte, Alternative": resonator("Dark Charlotte, Alternative", 300, 300),
  "Brad and Ki Lua": resonator("Brad and Ki Lua", 500, 500, { cost: "{G}{G}{1}" }),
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
  ["Sphere", vanilla(facts({ name: "Sphere", types: ["Addition:Field"], races: ["Dark Sphere"] }))],
  // Not what the real one does.
  ["Excalibur Fallen", {
    facts: chantCard("Excalibur Fallen", "{9}"),
    program: chant({ targets: [aResonator()], run: function* (c) { yield* destroy(c, target(c)); } }),
  }],
  ["Teacher", { facts: facts({ name: "Teacher", types: ["Addition:Field"] }), program: card({
    kind: "static",
    layer: "abilities",
    affects: (_, __, f) => isResonator(f),
    change: (_, f) => ({ ...f, abilities: [...f.abilities, flying, pierce, precision, firstStrike] }),
  }) }],
  ["Light Bolt", {
    facts: chantCard("Light Bolt", "{1}", { attributes: ["W"] }),
    program: chant({ targets: [aResonator()], run: function* (c) { yield* destroy(c, target(c)); } }),
  }],
  ["Brad Ruler", vanilla(facts({ name: "Brad, Ruler", types: ["Ruler"] }))],
  ["Ki Lua Ruler", vanilla(facts({ name: "Ki Lua, Ruler", types: ["Ruler"], races: ["Moonchild"] }))],
];
