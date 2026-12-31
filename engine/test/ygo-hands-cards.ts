// The hand monsters and their like with made-up numbers, and made-up cards to use them on.

import { handTraps } from "../ygo/cards/hand-traps.ts";
import { laterSpells } from "../ygo/cards/later-spells.ts";
import { destroysTargets, linkWith, monster as monsterTarget, stays, synchro } from "../ygo/effects.ts";
import type { Entry } from "../ygo/rules.ts";
import type { Facts, Program, Setup } from "../ygo/types.ts";
import { CARDS as OLDER } from "./ygo-played-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

const of = (attribute: string, race: string, facts: Facts): Facts => ({ ...facts, attribute, race });
const zap = { kind: "use", effect: { targets: [monsterTarget((s, _, id) => id !== s.self)], ...destroysTargets } } as const;

const FACTS: Readonly<Record<keyof typeof handTraps, Facts>> = {
  "Maxx \"C\"": of("EARTH", "Insect", monster("Maxx \"C\"", 2, 500, 200, "Effect")),
  "Tour Guide From the Underworld": monster("Tour Guide From the Underworld", 3, 1000, 600, "Effect"),
  "Ghost Ogre & Snow Rabbit": of("LIGHT", "Psychic", monster("Ghost Ogre & Snow Rabbit", 3, 0, 1800, "Effect", "Tuner")),
  "Ash Blossom & Joyous Spring":
    of("FIRE", "Zombie", monster("Ash Blossom & Joyous Spring", 3, 0, 1800, "Effect", "Tuner")),
  "Ghost Belle & Haunted Mansion":
    of("EARTH", "Zombie", monster("Ghost Belle & Haunted Mansion", 3, 0, 1800, "Effect", "Tuner")),
  "Droll & Lock Bird": of("WIND", "Spellcaster", monster("Droll & Lock Bird", 1, 0, 0, "Effect")),
  "Called by the Grave": spell("Called by the Grave", "Quick-Play"),
  "Tragoedia": { ...monster("Tragoedia", 10, 0, 0, "Effect"), atk: null, def: null },
  "Pot of Desires": spell("Pot of Desires"),
};

const card = (facts: Facts, program: Program = []): [string, Entry] => [facts.name, { facts, program }];

const OWN = new Map<string, Entry>([
  ...Object.entries<Program>(handTraps).map(([name, program]) =>
    card(FACTS[name as keyof typeof handTraps], program)),
  card(monster("Imp", 3, 800, 800, "Normal")),
  card(monster("Imp Tuner", 3, 600, 600, "Normal", "Tuner")),
  // A Level 3 Fiend with an effect that has to work from the field.
  card(monster("Imp Hunter", 3, 900, 900, "Effect"), [zap]),
  card(monster("Zapper", 4, 1200, 1200, "Effect"), [zap]),
  card(spell("Engine", "Continuous"), [...stays({}), zap]),
  card(monster("Six", 6, 2000, 2000, "Synchro"), [synchro()]),
  card(spell("Fire Formation - Tenki", "Continuous"), laterSpells["Fire Formation - Tenki"]),
  card(trap("Vanity's Emptiness", "Continuous"), laterSpells["Vanity's Emptiness"]),
  card({ ...monster("Linker", 1, 1000, 0, "Link"), level: null, def: null, arrows: ["Bottom"] }, [linkWith(1)]),
  card(trap("Blank")),
]);
export const CARDS = new Map<string, Entry>([...OLDER, ...OWN]);

/** Cards that give these something to answer, so that random duels get to use them. */
const about = [
  ...Object.keys(handTraps), ...Object.keys(handTraps), "Imp", "Imp", "Imp Tuner", "Imp Hunter", "Zapper", "Engine",
  "Monster Reborn", "Reinforcement of the Army", "Fighter", "Pot of Greed",
  "Fire Formation - Tenki",
];
export const deck: Setup = {
  main: [...about, ...Array(10).fill("Small"), ...Array(6).fill("Cub")],
  extra: ["Six", "Six"],
};
