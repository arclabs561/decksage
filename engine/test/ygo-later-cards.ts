// The cards played most from 2011 on with made-up numbers, and made-up cards to use them on.

import { laterSpells } from "../ygo/cards/later-spells.ts";
import { destroysTargets, monster as monsterTarget } from "../ygo/effects.ts";
import type { Entry } from "../ygo/rules.ts";
import { isExtra } from "../ygo/rules.ts";
import type { Facts, Program, Setup } from "../ygo/types.ts";
import { CARDS as OLDER } from "./ygo-staples-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

const psychic = (name: string, level: number): Facts =>
  ({ ...monster(name, level, 800, 700, "Effect"), race: "Psychic" });

const SPELL_KINDS: Readonly<Record<string, string>> = {
  "Forbidden Lance": "Quick-Play", "Enemy Controller": "Quick-Play", "Emergency Teleport": "Quick-Play",
  "Fire Formation - Tenki": "Continuous", "Forbidden Droplet": "Quick-Play", "Moon Mirror Shield": "Equip",
};
const TRAPS: Readonly<Record<string, string>> = {
  "Fiendish Chain": "Continuous", "Vanity's Emptiness": "Continuous", "Breakthrough Skill": "Normal",
  "Anti-Spell Fragrance": "Continuous", "Macro Cosmos": "Continuous", "Evenly Matched": "Normal",
  "Infinite Impermanence": "Normal",
  "Gozen Match": "Continuous", "Rivalry of Warlords": "Continuous",
};

const spells = Object.entries<Program>(laterSpells).map(([name, program]): [string, Entry] =>
  [name, { facts: name in TRAPS ? trap(name, TRAPS[name]!) : spell(name, ...(SPELL_KINDS[name] ? [SPELL_KINDS[name]] : [])), program }]);
const plain = (facts: Facts): [string, Entry] => [facts.name, { facts, program: [] }];

const OWN = new Map<string, Entry>([
  ...spells,
  plain(monster("Worker", 4, 1500, 900, "Effect")),
  ["Zapper", { facts: monster("Zapper", 4, 1200, 1200, "Effect"), program:
    [{ kind: "use", effect: { targets: [monsterTarget((s, _, id) => id !== s.self)], ...destroysTargets } }] }],
  plain(monster("Pip", 1, 300, 200, "Normal")),
  plain(psychic("Mind", 3)),
  plain(psychic("Great Mind", 4)),
  plain({ ...monster("Scout", 4, 1400, 900, "Effect"), race: "Beast-Warrior" }),
  plain({ ...monster("Chief", 5, 2000, 900, "Effect"), race: "Beast-Warrior" }),
  plain(monster("Helios - The Primordial Sun", 4, 100, 100, "Effect")),
  plain(monster("Pair", 5, 2200, 1500, "Fusion")),
  plain(monster("Grand", 6, 2600, 1500, "Fusion")),
]);
export const CARDS = new Map<string, Entry>([...OLDER, ...OWN]);

const main = [...OWN].filter(([, { facts }]) => !isExtra(facts)).map(([name]) => name);
const extra = [...OWN].filter(([, { facts }]) => isExtra(facts)).map(([name]) => name);
/** Every new card twice, with things for them to work on. */
export const deck: Setup = {
  main: [
    ...main, ...main,
    "Small", "Small", "Middle", "Middle", "Huge", "Raigeki", "Book of Moon", "Mystical Space Typhoon",
    "Monster Reborn", "Change of Heart",
  ],
  extra: [...extra, ...extra],
};
