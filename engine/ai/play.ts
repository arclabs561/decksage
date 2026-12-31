// Plays one game between two players and prints it. `node play.ts [ygo|fow] rules random 7`

import { arena } from "./arena.ts";
import { run } from "./player.ts";

const { game, rest: [a = "rules", b = "random", seed = "1"] } = await arena(process.argv.slice(2));
const table = game.matchup(Number(seed))(Number(seed));
const names = [`1 (${a})`, `2 (${b})`];

let turn = 0;
const result = run(table, [game.player(a), game.player(b)], Number(seed), ({ player, kind, options }, chosen) => {
  const seen = game.sheet(table.view(player));
  if (seen.turn !== turn) {
    turn = seen.turn;
    console.log(`\nTurn ${turn}, player ${names[seen.myTurn ? player : 1 - player]}`);
    for (const p of [0, 1] as const) {
      const [first, ...more] = game.sheet(table.view(p)).lines;
      console.log([`  ${names[p]}: ${first}`, ...more.map((line) => `    ${line}`)].join("\n"));
    }
  }
  // Declining and picking a place say nothing worth a line.
  const said = chosen.map((i) => options[i]!).filter((o) => !["pass", "no", "no block", "place", "position"].includes(o.kind));
  if (said.length) {
    console.log(`  ${player + 1} ${kind}: ${said.map((o) => `${["card", "end", "battle", "number", "materials", "attack player", "attack resonator", o.label].includes(o.kind) ? "" : `${o.kind} `}${o.label}${o.kind === "attack player" ? " -> player" : ""}`).join(", ")}`);
  }
});
console.log(result
  ? `\n${result.winner === null ? "A draw" : `Player ${names[result.winner]} wins`} in ${result.turns} turns: ${result.reason}. Life ${result.life.join(" to ")}.`
  : "\nStopped: the game went on too long.");
