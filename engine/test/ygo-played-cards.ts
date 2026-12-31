// The cards played most in 2009 and 2010 with made-up numbers, and made-up cards to use them on.

import { playedMonsters } from "../ygo/cards/played-monsters.ts";
import { playedSpells } from "../ygo/cards/played-spells.ts";
import type { Entry } from "../ygo/rules.ts";
import { isExtra } from "../ygo/rules.ts";
import type { Facts, Program, Setup } from "../ygo/types.ts";
import { CARDS as OLDER } from "./ygo-staples-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

const of = (attribute: string, race: string, facts: Facts): Facts => ({ ...facts, attribute, race });
const E = "Effect", T = "Tuner", SYN = "Synchro";
const saber = (name: string, level: number, atk: number, ...kinds: string[]) =>
  of("EARTH", "Beast-Warrior", monster(name, level, atk, 900, E, ...kinds));
const wing = (name: string, level: number, atk: number, ...kinds: string[]) =>
  of("DARK", "Winged Beast", monster(name, level, atk, 900, E, ...kinds));
const sworn = (name: string, level: number, atk: number, ...kinds: string[]) =>
  of("LIGHT", "Warrior", monster(name, level, atk, 900, E, ...kinds));

const MONSTERS: readonly Facts[] = [
  saber("XX-Saber Faultroll", 6, 2300), saber("XX-Saber Darksoul", 3, 200), saber("X-Saber Airbellum", 3, 1500, T),
  saber("XX-Saber Fulhelmknight", 3, 1200, T), saber("XX-Saber Boggart Knight", 4, 1700),
  saber("XX-Saber Emmersblade", 3, 1200), saber("X-Saber Pashuul", 2, 200, T),
  saber("XX-Saber Hyunlei", 6, 2200, SYN), saber("XX-Saber Gottoms", 9, 3200, SYN),
  wing("Blackwing - Gale the Whirlwind", 3, 1200, T), wing("Blackwing - Shura the Blue Flame", 4, 1700),
  wing("Blackwing - Sirocco the Dawn", 5, 2100), wing("Blackwing - Blizzard the Far North", 2, 1200, T),
  wing("Blackwing - Bora the Spear", 4, 1600), wing("Blackwing - Kalut the Moon Shadow", 3, 1300),
  wing("Blackwing - Vayu the Emblem of Honor", 1, 700, T),
  sworn("Ryko, Lightsworn Hunter", 2, 300, "Flip"), sworn("Lyla, Lightsworn Sorceress", 4, 1600),
  sworn("Lumina, Lightsworn Summoner", 3, 900), sworn("Wulf, Lightsworn Beast", 4, 2000),
  sworn("Celestia, Lightsworn Angel", 5, 2200), sworn("Garoth, Lightsworn Warrior", 4, 1800),
  sworn("Jain, Lightsworn Paladin", 4, 1700),
  of("LIGHT", "Dragon", monster("Judgment Dragon", 8, 2900, 2500, E)),
  of("LIGHT", "Thunder", monster("Thunder King Rai-Oh", 4, 1700, 700, E)),
  of("DARK", "Fiend", monster("Doomcaliber Knight", 4, 1800, 1700, E)),
  of("EARTH", "Rock", monster("Fossil Dyna Pachycephalo", 4, 1100, 1200, E, "Flip")),
  of("DARK", "Zombie", monster("Plaguespreader Zombie", 2, 300, 300, E, T)),
  of("EARTH", "Warrior", monster("Goyo Guardian", 6, 2700, 1900, SYN, E)),
  of("WATER", "Sea Serpent", monster("Brionac, Dragon of the Ice Barrier", 6, 2200, 1300, SYN, E)),
  of("FIRE", "Dragon", monster("Black Rose Dragon", 7, 2300, 1700, SYN, E)),
  of("DARK", "Machine", monster("Ally of Justice Catastor", 5, 2100, 1100, SYN, E)),
  of("LIGHT", "Warrior", monster("Colossal Fighter", 8, 2700, 900, SYN, E)),
  of("DARK", "Winged Beast", monster("D.D. Crow", 1, 200, 200, E)),
  of("LIGHT", "Fairy", monster("Honest", 4, 1000, 1800, E)),
  of("DARK", "Dragon", monster("Dark Armed Dragon", 7, 2700, 900, E)),
  of("DARK", "Spellcaster", monster("Chaos Sorcerer", 6, 2200, 1900, E)),
  of("DARK", "Warrior", monster("Necro Gardna", 3, 500, 1200, E)),
  of("EARTH", "Beast", monster("Rescue Cat", 4, 200, 200, E)),
  of("DARK", "Warrior", monster("Dark Grepher", 4, 1600, 1500, E)),
  of("EARTH", "Beast", monster("Super-Nimble Mega Hamster", 4, 1000, 1700, E, "Flip")),
  of("DARK", "Zombie", monster("Goblin Zombie", 4, 1000, 1000, E)),
  of("EARTH", "Zombie", monster("Mezuki", 4, 1600, 700, E)),
  of("EARTH", "Machine", monster("Card Trooper", 3, 300, 300, E)),
  of("WIND", "Dragon", monster("Debris Dragon", 4, 900, 1900, E, T)),
  of("FIRE", "Plant", monster("Lonefire Blossom", 3, 400, 1300, E)),
  of("WIND", "Plant", monster("Tytannial, Princess of Camellias", 8, 2700, 2500, E)),
];
const KINDS: Readonly<Record<string, string>> = {
  "Black Whirlwind": "Continuous", "Dimensional Fissure": "Continuous", "Divine Wrath": "Counter",
};
const TRAPS = new Set(["Bottomless Trap Hole", "Typhoon", "Trap Dustshoot", "Gottoms' Emergency Call",
  "Icarus Attack", "Trap Stun", "Beckoning Light", "Mind Crush", "Divine Wrath"]);

const monsters = Object.entries<Program>(playedMonsters).map(([name, program]): [string, Entry] =>
  [name, { facts: MONSTERS.find((f) => f.name === name)!, program }]);
const spells = Object.entries<Program>(playedSpells).map(([name, program]): [string, Entry] =>
  [name, { facts: TRAPS.has(name) ? trap(name) : spell(name, ...(KINDS[name] ? [KINDS[name]] : [])), program }]);
const plain = (facts: Facts): [string, Entry] => [facts.name, { facts, program: [] }];

const OWN = new Map<string, Entry>([
  ...monsters, ...spells,
  plain(of("EARTH", "Warrior", monster("Earth Tuner", 3, 700, 700, "Normal", T))),
  plain(of("EARTH", "Beast", monster("Cub", 3, 900, 900, "Normal"))),
  plain(of("LIGHT", "Dragon", monster("Bright Dragon", 4, 1900, 200, "Normal"))),
  plain(of("DARK", "Zombie", monster("Old Bones", 3, 1400, 100, "Normal"))),
  plain(of("EARTH", "Plant", monster("Weed", 2, 700, 400, "Normal"))),
]);
export const CARDS = new Map<string, Entry>([...OLDER, ...OWN]);

const main = [...OWN].filter(([, { facts }]) => !isExtra(facts)).map(([name]) => name);
const extra = [...OWN].filter(([, { facts }]) => isExtra(facts)).map(([name]) => name);
/** Cards that work together, so that random duels get to use them. */
const about = (words: readonly string[]): string[] =>
  main.filter((name) => words.some((w) => name.includes(w))).flatMap((name) => [name, name]);
const THEMES: readonly (readonly string[])[] = [
  ["X-Saber", "XX-Saber", "Emergency", "Rescue", "Cub", "Hamster", "Trunade", "Bottomless", "Duality", "Slash"],
  ["Blackwing", "Whirlwind", "Icarus", "Honest", "Typhoon", "Mind Control", "Trap Stun", "Sarcophagus"],
  ["Lightsworn", "Judgment", "Brigade", "Recharge", "Beckoning", "Honest", "Gardna", "Avarice"],
  ["Zombie", "Mezuki", "Old Bones", "Dark Armed", "Sorcerer", "Grepher", "Crow", "Burial", "Trooper", "Brain Control", "Doomcaliber", "Wrath"],
  ["Debris", "Weed", "Lonefire", "Tytannial", "Rai-Oh", "Earth Tuner", "Bright", "Fissure", "Dustshoot", "Ryko", "Fossil", "Mind Crush"],
];
export const deck = (theme: number): Setup => ({
  main: [...about(THEMES[theme]!), ...Array(12).fill("Small"), ...Array(6).fill("Cub")].slice(0, 45), extra,
});
/** Everything that is in none of the decks, which would go untried. */
export const untried = main.filter((name) => !THEMES.some((words) => words.some((w) => name.includes(w))));
