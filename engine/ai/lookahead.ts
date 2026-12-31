// A player that tries its choices out. For each of a few worlds, with the cards
// it cannot see dealt again, it makes each candidate choice, lets a quick player
// play both seats for a while, and judges where that leaves it. Nothing here
// knows a game.

import type { Decision } from "../core/core.ts";
import { random, roller } from "./player.ts";
import type { Maker, Player2, Sim, View, Winner } from "./player.ts";

export interface Judged {
  /** Indexes of the options, best first as far as can be told without trying. */
  rank(decision: Decision, view: View): readonly number[];
  /** How good a position is for this player, from 0 (lost) to 1 (won). */
  value(view: View): number;
  /** The kinds of decision worth the time. The rest are left to the quick player. */
  readonly searched: ReadonlySet<string>;
  /** Those that fetch a card. What it does matters more than its rank, so more of them can be tried. */
  readonly fetches?: ReadonlySet<string>;
}

export interface Effort {
  readonly worlds: number;
  /** How many choices are tried, the quick player's among them. */
  readonly width: number;
  /** How many turns after the present one are played out. */
  readonly turns: number;
  /** How much better than the quick player's choice another has to look. */
  readonly margin: number;
  /** How many choices are tried when fetching a card. As many as `width` if left out. */
  readonly fetch?: number;
}

export const EFFORT: Effort = { worlds: 4, width: 4, turns: 1, margin: 0.03, fetch: 99 };

/**
 * A player by name: `random`, `rules` or `lookahead`, which can be given its
 * effort as in `lookahead:8,6,1,0.05` for worlds, width, turns and margin, with
 * a fifth number for how many cards are tried when fetching one.
 */
export function named<R extends Winner>(name: string, rules: Maker<R>, judged: Judged): Maker<R> {
  if (name === "random") return random<R>();
  if (name === "rules") return rules;
  const [kind, numbers] = name.split(":");
  if (kind !== "lookahead") throw new Error(`no player called ${name}: random, rules or lookahead`);
  if (!numbers) return lookahead(rules, judged, EFFORT);
  const [worlds, width, turns, margin, fetch] = numbers.split(",").map(Number) as [number, number, number, number, number?];
  return lookahead(rules, judged, { worlds, width, turns, margin, ...(fetch === undefined ? {} : { fetch }) });
}

export function lookahead<R extends Winner>(quick: Maker<R>, judged: Judged, effort: Effort): Maker<R> {
  return (seat, roll) => {
    const usual = quick(seat, roll);
    const done = new Map<string, number>();
    let turn: unknown;
    return (asked) => {
      const fallback = usual(asked);
      const { decision, view } = asked;
      const { options, least, most } = decision;
      if (view["turn"] !== turn) [turn] = [view["turn"]], done.clear();
      const key = (i: number) => `${decision.kind} ${options[i]!.kind} ${options[i]!.data["id"]}`;
      // Only single picks are searched.
      if (!judged.searched.has(decision.kind) || options.length < 2 || least !== 1 || most !== 1) return fallback;

      const own = fallback[0]!;
      const tried = [own, ...judged.rank(decision, view)
        // Something that can be done again and again is left alone after a few times.
        .filter((i) => i !== own && (done.get(key(i)) ?? 0) < 3)
        // Two options that read the same are two copies of one thing.
        .filter((i, at, all) => !sameAs(decision, i, own) && !all.slice(0, at).some((j) => sameAs(decision, i, j)))]
        .slice(0, judged.fetches?.has(decision.kind) ? effort.fetch ?? effort.width : effort.width);
      if (tried.length < 2) return fallback;

      const totals = tried.map(() => 0);
      for (let world = 0; world < effort.worlds; world++) {
        // One number for the world, so that every choice is tried in the same one.
        const deal = roll(1 << 30);
        tried.forEach((choice, at) => {
          const sim = asked.imagine(roller(deal));
          sim.session.answer([choice]);
          totals[at]! += playOut(sim, seat, quick, judged, effort.turns, deal);
        });
      }
      let best = 0;
      totals.forEach((total, at) => {
        if (total > totals[best]! && total - totals[0]! > effort.margin * effort.worlds) best = at;
      });
      const chosen = tried[best]!;
      done.set(key(chosen), (done.get(key(chosen)) ?? 0) + 1);
      return [chosen];
    };
  };
}

/** Two copies of one card. Face-down cards read the same and may not be. */
const sameAs = ({ options }: Decision, i: number, j: number): boolean => {
  const a = options[i]!, b = options[j]!;
  return a.kind === b.kind && a.label === b.label && !a.label.includes("face-down");
};

function playOut<R extends Winner>(
  sim: Sim<R>, seat: Player2, quick: Maker<R>, judged: Judged, turns: number, seed: number,
): number {
  const { session } = sim;
  const players = ([0, 1] as const).map((p) => quick(p, roller(seed + p)));
  const until = (sim.view(seat)["turn"] as number) + turns;
  for (let n = 0; session.decision && n < 200; n++) {
    const decision = session.decision;
    const view = sim.view(decision.player);
    if ((view["turn"] as number) > until) break;
    session.answer(players[decision.player]!({
      decision, view,
      imagine: () => { throw new Error("the quick player does not look ahead"); },
    }));
  }
  const result = session.result;
  if (result) return result.winner === null ? 0.5 : result.winner === seat ? 1 : 0;
  return judged.value(sim.view(seat));
}
