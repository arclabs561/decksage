// How fast games are, and how much there is to choose from. `node measure.ts [games] [player]`

import { run } from "./player.ts";
import { DECKS } from "./ygo-decks.ts";
import { players } from "./ygo-players.ts";
import { deal, loadLibrary } from "./ygo.ts";

const games = Number(process.argv[2] ?? 100);
const library = loadLibrary();
const player = players(library)(process.argv[3] ?? "random");
const names = Object.keys(DECKS);
const sizes: number[] = [];
const kinds = new Map<string, { n: number; options: number }>();
let decisions = 0, turns = 0, unfinished = 0;
const start = process.cpuUsage(), clock = performance.now();
for (let seed = 1; seed <= games; seed++) {
  const decks = [DECKS[names[seed % 3]!]!, DECKS[names[(seed + 1 + (seed % 2)) % 3]!]!] as const;
  const result = run(deal(library, decks, seed), [player, player], seed, (d) => {
    decisions++;
    sizes.push(d.options.length);
    const k = kinds.get(d.kind) ?? { n: 0, options: 0 };
    kinds.set(d.kind, { n: k.n + 1, options: k.options + d.options.length });
  });
  if (result) turns += result.turns;
  else unfinished++;
}
const cpu = process.cpuUsage(start);
const seconds = (cpu.user + cpu.system) / 1e6;
sizes.sort((a, b) => a - b);
const at = (q: number) => sizes[Math.floor(q * (sizes.length - 1))];
console.log({
  games, unfinished, cpuSeconds: +seconds.toFixed(1), wallSeconds: +((performance.now() - clock) / 1000).toFixed(1),
  gamesPerCpuSecond: +(games / seconds).toFixed(2), choicesPerCpuSecond: Math.round(decisions / seconds),
  decisionsPerGame: +(decisions / games).toFixed(1), turnsPerGame: +(turns / (games - unfinished)).toFixed(1),
  options: { mean: +(decisions && sizes.reduce((a, b) => a + b, 0) / decisions).toFixed(1), median: at(0.5), p90: at(0.9), p99: at(0.99), max: at(1) },
  byKind: Object.fromEntries([...kinds].map(([k, v]) => [k, `${(v.n / games).toFixed(1)}/game, ${(v.options / v.n).toFixed(1)} options`])),
});
