// Whether trying every card is worth it when fetching one. `node fetches.ts firstSeed games playouts [player]`
// Two look-ahead players that differ only in that are asked about each fetch in games between rule players. Where they
// pick differently, both picks are played to the end from there by the rule player, in the same re-dealt copies.
// One line per difference: the seed, both picks and the share of playouts each won.

import { run, roller } from "./player.ts";
import type { Maker, Player2, Sim } from "./player.ts";
import type { Outcome } from "../ygo/game.ts";
import { named } from "./lookahead.ts";
import { judged, rules } from "./ygo-rules.ts";
import { load } from "./ygo-arena.ts";
import { loadLibrary } from "./ygo.ts";

const [first = 1, games = 10, playouts = 40] = process.argv.slice(2).map(Number);
const library = loadLibrary(), game = load(library), quick = rules(library), judge = judged(library);
const wide = named(`${process.argv[5] ?? "lookahead:4,4,1,0.03"},99`, quick, judge);
const narrow = named(`${process.argv[5] ?? "lookahead:4,4,1,0.03"}`, quick, judge);

function finish(sim: Sim<Outcome>, seat: Player2, seed: number): number {
  const players = ([0, 1] as const).map((p) => quick(p, roller(seed + p)));
  for (let n = 0; sim.session.decision && n < 5_000; n++) {
    const decision = sim.session.decision;
    sim.session.answer(players[decision.player]!({
      decision, view: sim.view(decision.player), imagine: () => { throw new Error("not asked for"); },
    }));
  }
  const winner = sim.session.result?.winner ?? null;
  return winner === null ? 0.5 : winner === seat ? 1 : 0;
}

let fetches = 0, over = 0;
for (let seed = first; seed < first + games; seed++) {
  const found: string[] = [];
  const watched: Maker<Outcome> = (seat, roll) => {
    // The game goes on as the rule player would have it, which is quick, and only fetches are thought about.
    const usual = quick(seat, roll);
    let nth = 0;
    return (asked) => {
      const { decision } = asked;
      const played = usual(asked);
      if (!judge.fetches!.has(decision.kind) || decision.most !== 1) return played;
      fetches++;
      if (new Set(decision.options.map((o) => o.label)).size <= 4) return played;
      over++;
      const at = seed * 1000 + 500 * seat + nth++;
      // The same random numbers, so that both players try their choices in the same worlds.
      const [a, b] = [narrow, wide].map((make) => make(seat, roller(at))(asked)[0]!) as [number, number];
      if (decision.options[a]!.label === decision.options[b]!.label) return played;
      const won = [a, b].map((pick) => {
        let points = 0;
        for (let i = 0; i < playouts; i++) {
          const sim = asked.imagine(roller(at * 7919 + i));
          sim.session.answer([pick]);
          points += finish(sim, seat, i * 2);
        }
        return points / playouts;
      });
      found.push(JSON.stringify({ seed, kind: decision.kind, narrow: decision.options[a]!.label, wide: decision.options[b]!.label, won }));
      return played;
    };
  };
  run(game.matchup(seed)(seed), [watched, watched], seed);
  for (const line of found) console.log(line);
}
console.error(JSON.stringify({ first, games, fetches, over }));
