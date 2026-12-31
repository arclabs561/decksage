// The well-known cards with made-up numbers, and made-up cards to use them on.

import { stapleMonsters } from "../ygo/cards/staples-monsters.ts";
import { stapleSpells } from "../ygo/cards/staples-spells.ts";
import { stapleTraps } from "../ygo/cards/staples-traps.ts";
import type { Entry } from "../ygo/rules.ts";
import { isExtra } from "../ygo/rules.ts";
import type { Facts, Program, Setup } from "../ygo/types.ts";
import { CARDS as OLDER } from "./ygo-summons-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

const of = (attribute: string, facts: Facts, race = "Fiend"): Facts => ({ ...facts, attribute, race });
const flips = (name: string, level: number): Facts => monster(name, level, 300, 400, "Effect", "Flip");

const SPELL_KINDS: Readonly<Record<string, string>> = {
  "Hand Destruction": "Quick-Play", "Twin Twisters": "Quick-Play", "Cosmic Cyclone": "Quick-Play",
  "Book of Moon": "Quick-Play", "Forbidden Chalice": "Quick-Play", "Premature Burial": "Equip",
  "Mage Power": "Equip", "United We Stand": "Equip", "Black Pendant": "Equip", "Messenger of Peace": "Continuous",
};
const TRAP_KINDS: Readonly<Record<string, string>> = {
  "Negate Attack": "Counter", "Solemn Strike": "Counter", "Seven Tools of the Bandit": "Counter",
  "Magic Jammer": "Counter", "Dark Bribe": "Counter", "Gravity Bind": "Continuous", "Royal Decree": "Continuous",
};
const MONSTERS: readonly Facts[] = [
  of("DARK", monster("Mystic Tomato", 4, 1100, 900, "Effect")),
  of("LIGHT", monster("Shining Angel", 4, 1100, 900, "Effect")),
  of("EARTH", monster("Giant Rat", 4, 1100, 900, "Effect")),
  of("WATER", monster("Mother Grizzly", 4, 1100, 900, "Effect")),
  of("FIRE", monster("UFO Turtle", 4, 1100, 900, "Effect")),
  of("WIND", monster("Flying Kamakiri #1", 4, 1100, 900, "Effect")),
  monster("Witch of the Black Forest", 4, 1100, 900, "Effect"),
  flips("Magician of Faith", 1), flips("Mask of Darkness", 2), flips("Penguin Soldier", 2), flips("Hane-Hane", 2),
  flips("Old Vindictive Magician", 2), flips("Night Assailant", 3), flips("Morphing Jar", 2),
  flips("Gravekeeper's Spy", 4),
  monster("Cyber Dragon", 5, 2100, 1500, "Effect"),
  monster("Exiled Force", 4, 900, 900, "Effect"),
  monster("Breaker the Magical Warrior", 4, 1500, 900, "Effect"),
  monster("D.D. Warrior Lady", 4, 1400, 1500, "Effect"),
  monster("Wall of Illusion", 4, 900, 1900, "Effect"),
  monster("Airknight Parshath", 5, 1900, 1300, "Effect"),
  of("WATER", monster("Mobius the Frost Monarch", 6, 2300, 900, "Effect")),
  of("LIGHT", monster("Zaborg the Thunder Monarch", 5, 2300, 900, "Effect")),
  of("FIRE", monster("Thestalos the Firestorm Monarch", 6, 2300, 900, "Effect")),
  of("WIND", monster("Raiza the Storm Monarch", 6, 2300, 900, "Effect")),
  monster("Caius the Shadow Monarch", 6, 2300, 900, "Effect"),
  of("LIGHT", monster("Effect Veiler", 1, 0, 0, "Effect", "Tuner")),
  monster("Number 39: Utopia", 4, 2400, 1900, "Xyz", "Effect"),
];

const entries = (programs: Readonly<Record<string, Program>>, facts: (name: string) => Facts): [string, Entry][] =>
  Object.entries(programs).map(([name, program]) => [name, { facts: facts(name), program }]);
const kindOf = (kinds: Readonly<Record<string, string>>, name: string): string[] => (kinds[name] ? [kinds[name]] : []);
const plain = (facts: Facts): [string, Entry] => [facts.name, { facts, program: [] }];

const OWN = new Map<string, Entry>([
  ...entries(stapleSpells, (name) => spell(name, ...kindOf(SPELL_KINDS, name))),
  ...entries(stapleTraps, (name) => trap(name, ...kindOf(TRAP_KINDS, name))),
  ...entries(stapleMonsters, (name) => MONSTERS.find((f) => f.name === name)!),
  plain(of("LIGHT", monster("Dark Magician", 7, 2400, 2000, "Normal"))),
  plain(of("LIGHT", monster("Light", 4, 1200, 1000, "Normal"))),
  plain(of("EARTH", monster("Fighter", 4, 1600, 1000, "Normal"), "Warrior")),
  plain(monster("Raidraptor Stand-In", 4, 500, 500, "Normal")),
  ["Meadow", { facts: spell("Meadow", "Field"), program: [{ kind: "card", stays: true, effect: { run: function* () {} } }] }],
]);
export const CARDS = new Map<string, Entry>([...OLDER, ...OWN]);

const main = [...OWN].filter(([, { facts }]) => !isExtra(facts)).map(([name]) => name);
/** One of each card above, in halves so that each is drawn more often. */
export const deck = (half: 0 | 1): Setup => ({
  main: [...main.filter((_, i) => i % 2 === half), "Small", "Small", "Middle", "Middle", "Huge"],
  extra: ["Number 39: Utopia", "Number 39: Utopia"],
});
