// The second ten cards drawn at random, with made-up stand-ins for cards they need.

import { drawn2 } from "../ygo/cards/drawn-2.ts";
import {
  canSummon, change, destroysTargets, equip, inGrave, linked, linkWith, monster as anyMonster, once, search,
  spellOrTrap, stays, summon, target, toHand,
} from "../ygo/effects.ts";
import type { Entry } from "../ygo/rules.ts";
import { isExtra } from "../ygo/rules.ts";
import type { Facts, Setup } from "../ygo/types.ts";
import { ALL } from "./ygo-drawn-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

/** A Link Monster, which has arrows, and neither a level nor DEF. */
function pointing(name: string, atk: number, ...arrows: string[]): Facts {
  return { ...monster(name, 0, atk, 0, "Effect", "Link"), level: null, def: null, arrows };
}
const wind = (f: Facts): Facts => ({ ...f, attribute: "WIND" });

/** An EARTH Warrior. */
function knight(f: Facts): Facts {
  return { ...f, attribute: "EARTH", race: "Warrior" };
}

const pendulum = (name: string, scale: number): Facts =>
  ({ ...monster(name, 2, 700, 700, "Pendulum", "Effect"), scale });

const FACTS: readonly Facts[] = [
  monster("The Man with the Mark", 4, 1100, 900, "Effect"),
  monster("Sari of the Silverwing Axe", 3, 600, 200, "Effect"),
  { ...pointing("Harpie Conductor", 1500, "Bottom-Left", "Bottom-Right"), attribute: "WIND" },
  knight(monster("Puppet Queen", 6, 1700, 1600, "Effect")),
  pointing("Dharc the Dark Charmer, Gloomy", 1600, "Bottom-Left", "Bottom-Right"),
  spell("Evil Eye Domain - Pareidolia", "Field"),
  trap("Subsurface Stage Divers"),
  pendulum("Vaylantz Buster Baron", 1),
  monster("Salamangreat Gazelle", 3, 1400, 900, "Effect"),
  monster("Cannonball Spear Shellfish", 2, 1100, 900, "Effect"),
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
    facts: trap("Pointed Blow"), program: once({ targets: [anyMonster()], ...destroysTargets }),
  }],
  ["Spell Blow", {
    facts: trap("Spell Blow"),
    program: once({ during: ["open", "calculation"], targets: [spellOrTrap()], ...destroysTargets }),
  }],
  plain(monster("Some Apophis", 4, 1200, 1000)),
  plain(pendulum("Vaylantz Page", 1)),
  plain(monster("Salamangreat Cub", 2, 600, 600)),
  lasting(spell("Salamangreat Den", "Continuous")),
  ["Boost", { facts: spell("Boost", "Equip"), program: equip(anyMonster(), change("adjust",
    (s, _, id) => id === linked(s), (_, f) => ({ atk: (f.atk ?? 0) + 500 }))) }],
  plain(monster("Tame Evil Eye", 3, 900, 1200)),
  lasting(spell("Evil Eye of Selene", "Continuous")),
  plain(wind(monster("Harpie Chick", 3, 700, 700))),
  plain(wind(monster("Breeze", 3, 800, 700))),
  plain(knight(monster("Puppet King", 7, 2100, 1900))),
  plain(knight(monster("Other Knight", 7, 2000, 1900))),
  ["Call Up", { facts: spell("Call Up"), program: once({ takes: ["deck"], *run(c) { yield* search(c, () => true); } }) }],
  ["Pointer", { facts: pointing("Pointer", 1200, "Bottom", "Top"), program: [linkWith(1)] }],
  ["Triple", { facts: pointing("Triple", 1300, "Left", "Bottom", "Right"), program: [linkWith(2)] }],
  ["Let Go", {
    facts: trap("Let Go"), program: once({ targets: [anyMonster()], run: (c) => toHand(c, target(c)) }),
  }],
  ["Come Back", {
    facts: spell("Come Back"),
    program: once({
      targets: [inGrave((s, _, id) => canSummon(s, id))],
      summons: true,
      takes: ["grave"],
      *run(c) {
        for (const id of target(c)) yield* summon(c, id);
      },
    }),
  }],
]);

const names = (extra: boolean): string[] =>
  [...CARDS].filter(([, entry]) => isExtra(entry.facts) === extra).map(([name]) => name);
/** Every card, starting with those of this round, which come up more often. */
const main = [...names(false).filter((name) => !ALL.has(name)), ...names(false)];
export const DECK_2: Setup = {
  main: Array.from({ length: 60 }, (_, i) => main[i % main.length]!), extra: names(true),
};
