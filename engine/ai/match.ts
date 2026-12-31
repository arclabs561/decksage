// Compares two players over paired games. `node match.ts [ygo|fow] a b firstSeed pairs`
// Each seed is one pair: the same decks in the same seats, with the players swapped.
// `node match.ts sum file...` scores the lines that earlier runs printed.

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { arena } from "./arena.ts";
import { pair, score } from "./player.ts";

if (process.argv[2] === "sum") {
  const lines = process.argv.slice(3).flatMap((file: string) => readFileSync(file, "utf8").trim().split("\n"))
    .map((line: string) => JSON.parse(line) as { seed: number; points: number; unfinished: number });
  if (new Set(lines.map((l: { seed: number }) => l.seed)).size !== lines.length) throw new Error("a seed is counted twice");
  console.log(JSON.stringify(score(lines)));
} else if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { game, rest: [a = "rules", b = "random", first = "1", count = "100"] } = await arena(process.argv.slice(2));
  const results = [];
  const start = process.cpuUsage();
  for (let seed = Number(first); seed < Number(first) + Number(count); seed++) {
    const result = pair(game.matchup(seed), game.player(a), game.player(b), seed);
    results.push(result);
    // One line per pair, so that runs over different seeds can be joined.
    console.log(JSON.stringify({ a, b, seed, ...result }));
  }
  const cpu = process.cpuUsage(start);
  console.error(JSON.stringify({ a, b, first: Number(first), ...score(results), cpuSeconds: (cpu.user + cpu.system) / 1e6 }));
}
