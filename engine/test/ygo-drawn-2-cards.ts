// The second ten cards drawn at random, with made-up stand-ins for cards they need.

import { drawn2 } from "../ygo/cards/drawn-2.ts";
import { destroy, monster as anyMonster, once, stays, target } from "../ygo/effects.ts";
import type { Entry } from "../ygo/rules.ts";
import { isExtra } from "../ygo/rules.ts";
import type { Facts, Setup } from "../ygo/types.ts";
import { ALL } from "./ygo-drawn-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

const FACTS: readonly Facts[] = [
  monster("The Man with the Mark", 4, 1100, 900, "Effect"),
  monster("Sari of the Silverwing Axe", 3, 600, 200, "Effect"),
];
const plain = (f: Facts): [string, Entry] => [f.name, { facts: f, program: [] }];
const lasting = (f: Facts): [string, Entry] => [f.name, { facts: f, program: stays({}) }];
export const CARDS = new Map<string, Entry>([
  ...ALL,
  ...FACTS.map((f): [string, Entry] =>
    [f.name, { facts: f, program: drawn2[f.name as keyof typeof drawn2] }]),
  lasting(spell("Temple of the Kings", "Continuous")),
  lasting({ ...spell("Temple Guide", "Continuous"), mentions: ["Temple of the Kings"] }),
  ["Pointed Blow", {
    facts: trap("Pointed Blow"), program: once({ targets: [anyMonster()], run: (c) => destroy(c, target(c)) }),
  }],
  plain(monster("Some Apophis", 4, 1200, 1000)),
]);

const names = (extra: boolean): string[] =>
  [...CARDS].filter(([, entry]) => isExtra(entry.facts) === extra).map(([name]) => name);
/** Every card, starting with those of this round, which come up more often. */
const main = [...names(false).filter((name) => !ALL.has(name)), ...names(false)];
export const DECK_2: Setup = {
  main: Array.from({ length: 60 }, (_, i) => main[i % main.length]!), extra: names(true),
};
