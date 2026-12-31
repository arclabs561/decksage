// Plays one game between two players and prints it. `node play.ts rules random 7`

import { run } from "./player.ts";
import { board } from "./ygo-rules.ts";
import type { Seen } from "./ygo-rules.ts";
import { matchup, players } from "./ygo-players.ts";
import { loadLibrary } from "./ygo.ts";

const [a = "rules", b = "random", seed = "1"] = process.argv.slice(2);
const library = loadLibrary();
const made = players(library);
const table = matchup(library, Number(seed))(Number(seed));
const names = [`1 (${a})`, `2 (${b})`];

const monsters = (cards: readonly Seen[]) => cards
  .map((c) => `${c.down ? "[face-down] " : ""}${c.name}${c.atk === null ? "" : ` ${c.atk}/${c.def}`}${c.pos === "defence" ? " def" : ""}`)
  .join(", ") || "-";

let turn = 0;
const result = run(table, [made(a), made(b)], Number(seed), ({ player, kind, options }, chosen) => {
  const seen = board(table.view(player));
  if (seen.turn !== turn) {
    turn = seen.turn;
    const active = seen.myTurn ? player : 1 - player;
    console.log(`\nTurn ${turn}, player ${names[active]}`);
    for (const p of [0, 1] as const) {
      const { me, hand } = board(table.view(p));
      console.log(`  ${names[p]}: ${me.life} life, deck ${me.deck}. Hand: ${hand.map((c) => c.name).join(", ") || "-"}`);
      console.log(`    monsters: ${monsters(me.monsters)}. spells and traps: ${me.spells.map((c) => c.name).join(", ") || "-"}`);
    }
  }
  // Declining and picking a place say nothing worth a line.
  const said = chosen.map((i) => options[i]!).filter((o) => !["pass", "no", "place", "position"].includes(o.kind));
  if (said.length) {
    console.log(`  ${player + 1} ${kind}: ${said.map((o) => `${["card", "end", "battle", "number", "materials", o.label].includes(o.kind) ? "" : `${o.kind} `}${o.label}`).join(", ")}`);
  }
});
console.log(result
  ? `\n${result.winner === null ? "A draw" : `Player ${names[result.winner]} wins`} in ${result.turns} turns: ${result.reason}. Life ${result.life.join(" to ")}.`
  : "\nStopped: the game went on too long.");
