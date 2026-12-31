// What remembering the other player's cards is worth. `node memory.ts firstSeed games playouts [player]`
// In games between two rule players, some of the choices made while a hidden card of the other player's is known are
// put to two look-ahead players, one that remembers it and one that does not. Where they pick differently, both picks
// are played to the end by the rule player: in the same re-dealt copies, and once in the real game.
// One line per difference: the seed, both picks, the share of playouts each won, and the real results.

import { finish, roller, run } from "./player.ts";
import type { Asked, Maker } from "./player.ts";
import type { Outcome } from "../ygo/game.ts";
import { named } from "./lookahead.ts";
import { DECKS } from "./ygo-decks.ts";
import { judged, rules } from "./ygo-rules.ts";
import { deal, loadLibrary } from "./ygo.ts";

/** One in so many of these choices is looked at, so that the same time covers more games. */
const EVERY = 4;
const [first = 1, games = 10, playouts = 20] = process.argv.slice(2).map(Number);
const library = loadLibrary(), quick = rules(library), judge = judged(library);
const thinker = named(process.argv[5] ?? "lookahead", quick, judge);
const all = Object.values(DECKS);

let choices = 0, put = 0;
for (let seed = first; seed < first + games; seed++) {
  const decks = [all[seed % 3]!, all[Math.floor(seed / 3) % 3]!] as const;
  const table = deal(library, decks, seed);
  const sample = roller(seed);
  /** The same game again, so far. */
  const again = (forgetful: boolean) => {
    const copy = deal(library, decks, seed, forgetful);
    for (const answer of table.session.answers) copy.session.answer(answer);
    return copy;
  };
  const watched: Maker<Outcome> = (seat, roll) => {
    const usual = quick(seat, roll);
    return (asked) => {
      const { decision } = asked;
      const played = usual(asked);
      if (!judge.searched.has(decision.kind) || decision.options.length < 2 || decision.least !== 1 || decision.most !== 1) return played;
      if (!table.g.table.shown.some((s) => s.player !== seat)) return played;
      choices++;
      if (sample(EVERY) !== 0) return played;
      const at = seed * 1000 + put++;
      const other = again(true);
      const without: Asked<Outcome> = { decision, view: asked.view, imagine: (r) => other.imagine(seat, r) };
      const [forgets, remembers] = [without, asked].map((a) => thinker(seat, roller(at))(a)[0]!) as [number, number];
      if (forgets === remembers) return played;
      const won = [forgets, remembers].map((pick) => {
        let points = 0;
        for (let i = 0; i < playouts; i++) {
          const sim = asked.imagine(roller(at * 7919 + i));
          sim.session.answer([pick]);
          points += finish(sim, seat, quick, i * 2);
        }
        return points / playouts;
      });
      const real = [forgets, remembers].map((pick) => {
        const copy = again(false);
        copy.session.answer([pick]);
        return finish(copy, seat, quick, 0);
      });
      const label = (i: number) => `${decision.options[i]!.kind} ${decision.options[i]!.label}`;
      console.log(JSON.stringify({ seed, kind: decision.kind, forgets: label(forgets), remembers: label(remembers), won, real }));
      return played;
    };
  };
  run(table, [watched, watched], seed);
}
console.error(JSON.stringify({ first, games, choices, asked: put }));
