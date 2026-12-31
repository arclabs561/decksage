// The ten cards drawn at random. Cards they need but that nobody has programmed
// are stood in for by made-up ones.

import { drawn } from "../ygo/cards/drawn.ts";
import {
  canSummon, change, choose, destroysAll, equip, inGrave, monster as anyMonster, once, stays, summon, target, xyz, yours,
} from "../ygo/effects.ts";
import type { Entry } from "../ygo/rules.ts";
import { isExtra } from "../ygo/rules.ts";
import type { Facts, Setup } from "../ygo/types.ts";
import { LIBRARY, monster, spell, trap } from "./ygo-table.ts";

const FACTS: readonly Facts[] = [
  spell("Restoration of the Monarchs", "Equip"),
  spell("Reverse Breaker", "Equip"),
  trap("Xyz Bento"),
  trap("Synchro Transmission"),
  trap("Phantasm Spiral Assault"),
  spell("Myutant Blast", "Equip"),
  monster("Reaper on the Nightmare", 5, 800, 600, "Fusion", "Effect"),
  monster("Chaos Archfiend", 8, 3000, 2000, "Synchro", "Effect"),
  monster("Raidraptor - Necro Vulture", 4, 1000, 1600, "Effect"),
  monster("Brotherhood of the Fire Fist - Ram", 3, 900, 900, "Effect"),
];
const plain = (f: Facts): [string, Entry] => [f.name, { facts: f, program: [] }];
export const CARDS = new Map<string, Entry>([
  ...FACTS.map((f): [string, Entry] =>
    [f.name, { facts: f, program: drawn[f.name as keyof typeof drawn] }]),
  ["Damage Step Pointer", {
    facts: trap("Damage Step Pointer"),
    program: once({ during: ["damage"], targets: [anyMonster()], *run() {} }),
  }],
  plain(monster("Some Utopia", 4, 2500, 2000)),
  plain(monster("Some Monarch", 6, 2400, 1000)),
  plain(monster("Almost Monarch", 6, 2400, 1100)),
  ["Loud Monarch", {
    facts: monster("Loud Monarch", 8, 2800, 1000, "Effect"),
    program: [change("adjust", (_, f) => f.name === "Small", () => ({ atk: 1 }))],
  }],
  plain(monster("Some Xyz", 4, 2000, 1500, "Xyz")),
  plain(monster("Myutant Dark", 8, 2000, 2000)),
  plain(monster("Myutant Dark Too", 8, 2100, 2000)),
  plain({ ...monster("Myutant Light", 8, 2200, 2000), attribute: "LIGHT" }),
  plain(monster("Myutant Small", 4, 500, 500)),
  ["Some Rank Four", { facts: monster("Some Rank Four", 4, 2300, 1000, "Xyz"), program: [xyz(2)] }],
  ["Rank-Up-Magic Stand-In", {
    facts: spell("Rank-Up-Magic Stand-In"),
    program: once({
      summons: true,
      *run(c) {
        const there = c.g.zone("extra", c.you).filter((id) => c.g.face(id).kinds.includes("Xyz"));
        for (const id of yield* choose(c, "summon", there)) yield* summon(c, id, "attack", c.you, "xyz");
      },
    }),
  }],
  plain(monster("Phantasm Spiral Dragon", 8, 2900, 2900, "Normal")),
  ...["One", "Two", "Three"].map((n): [string, Entry] => [`Phantasm Spiral ${n}`, {
    facts: spell(`Phantasm Spiral ${n}`, "Equip"), program: equip(anyMonster()),
  }]),
  ["Umi", { facts: spell("Umi", "Field"), program: stays({}) }],
  ["Wipe", {
    facts: spell("Wipe"),
    program: once(destroysAll((c) => c.g.all("monster"))),
  }],
  ...["Red", "Blue", "Green"].map((n): [string, Entry] => [`Fire Formation - ${n}`, {
    facts: spell(`Fire Formation - ${n}`, "Continuous"), program: stays({}),
  }]),
  ...["Fire Fist Caller", "Plain Caller"].map((name): [string, Entry] => [name, {
    facts: monster(name, 4, 1500, 1000, "Effect"),
    program: [{
      kind: "use",
      effect: {
        once: "card",
        targets: [inGrave((s, f, id) => yours(s, id) && f.level === 3 && canSummon(s, id))],
        summons: true,
        takes: ["grave"],
        *run(c) {
          for (const id of target(c)) yield* summon(c, id, "attack");
        },
      },
    }],
  }]),
  plain({ ...monster("Light Tuner", 4, 900, 900, "Tuner"), attribute: "LIGHT" }),
  plain(monster("Dark Tuner", 4, 900, 900, "Tuner")),
  plain(monster("Some Chaos Synchro", 8, 2700, 2000, "Synchro")),
]);

export const ALL = new Map([...LIBRARY, ...CARDS]);
const names = (extra: boolean): string[] =>
  [...ALL].filter(([, entry]) => isExtra(entry.facts) === extra).map(([name]) => name);
const main = names(false);
export const ALL_DECK: Setup = {
  main: Array.from({ length: 60 }, (_, i) => main[i % main.length]!), extra: names(true),
};
