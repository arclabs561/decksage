// Made-up cards for Fusion and Pendulum Summons.

import { fusion } from "../ygo/cards/fusion.ts";
import { destroy, linkWith, monster as anyMonster, once, spellOrTrap, target } from "../ygo/effects.ts";
import type { Entry } from "../ygo/rules.ts";
import { isExtra } from "../ygo/rules.ts";
import type { Facts, Setup } from "../ygo/types.ts";
import { CARDS as DRAWN } from "./ygo-drawn-2-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

const plain = (f: Facts): [string, Entry] => [f.name, { facts: f, program: [] }];
const pendulum = (name: string, level: number, scale: number): [string, Entry] =>
  plain({ ...monster(name, level, 800, 800, "Normal", "Pendulum"), scale });
const made = (name: string, ...materials: string[]): [string, Entry] =>
  plain({ ...monster(name, 6, 2600, 1000, "Fusion"), materials });

const OWN = new Map<string, Entry>([
  ["Polymerization", { facts: spell("Polymerization"), program: fusion["Polymerization"] }],
  ["Spirit Reaper", { facts: monster("Spirit Reaper", 3, 300, 200, "Effect"), program: fusion["Spirit Reaper"] }],
  ["Nightmare Horse", { facts: monster("Nightmare Horse", 2, 500, 400, "Effect"), program: fusion["Nightmare Horse"] }],
  made("Mixed", "Small", "Middle"),
  made("Twins", "Small", "Small"),
  pendulum("Low", 5, 1),
  pendulum("High", 5, 6),
  // As the real data has some of them, with a level of 0 where there is none.
  ["Zero", {
    facts: { ...monster("Zero", 0, 900, 0, "Effect", "Link"), def: null, arrows: ["Bottom"] }, program: [linkWith(1)],
  }],
  ["Two Ways", {
    facts: { ...monster("Two Ways", 0, 900, 0, "Effect", "Link"), arrows: ["Bottom-Left", "Bottom-Right"] },
    program: [linkWith(2)],
  }],
  ["Upward", { facts: { ...monster("Upward", 0, 900, 0, "Effect", "Link"), arrows: ["Top"] }, program: [linkWith(1)] }],
  ["Any Blow", { facts: trap("Any Blow"), program: once({ targets: [anyMonster()], run: (c) => destroy(c, target(c)) }) }],
  ["Scale Blow", { facts: trap("Scale Blow"), program: once({ targets: [spellOrTrap()], run: (c) => destroy(c, target(c)) }) }],
]);
export const CARDS = new Map<string, Entry>([...DRAWN, ...OWN]);

const own = [...[...OWN].filter(([, { facts }]) => !isExtra(facts)).map(([name]) => name),
  "Small", "Middle", "Solemn Judgment"];
/** Mostly the cards above, so that these summons come up in random duels. */
export const DECK: Setup = {
  main: Array.from({ length: 50 }, (_, i) => own[i % own.length]!),
  extra: ["Mixed", "Twins", "Zero", "Two Ways", "Mixed", "Twins"],
};
