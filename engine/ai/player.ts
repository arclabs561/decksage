// Computer players: what one is asked, how a game between two is run, and how two
// are compared. Nothing here knows a game.

import type { Decision, Session } from "../core/core.ts";

export type Player2 = 0 | 1;

/** A random number from zero to one less than `below`, the same for the same seed. */
export type Roll = (below: number) => number;
export function roller(seed: number): Roll {
  let n = seed >>> 0;
  return (below) => {
    n = (n + 0x6d2b79f5) >>> 0;
    let t = Math.imul(n ^ (n >>> 15), n | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * below);
  };
}

export interface Winner { readonly winner: Player2 | null }

/** A game in progress, as the player to move is allowed to know it. */
export interface Sim<Result> {
  readonly session: Session<Result>;
  view(player: Player2): View;
}
/** Whatever a game's `observe` returns. */
export type View = Record<string, unknown>;

export interface Asked<Result> {
  readonly decision: Decision;
  readonly view: View;
  /** A copy of the game with the cards this player cannot see dealt again. */
  imagine(roll: Roll): Sim<Result>;
}

/** Picks indexes of options. */
export type Chooser<Result> = (asked: Asked<Result>) => readonly number[];
/** Makes a chooser for one seat of one game, so that nothing is remembered across either. */
export type Maker<Result> = (seat: Player2, roll: Roll) => Chooser<Result>;

export const random = <R>(): Maker<R> => (_, roll) => ({ decision: { options, least, most } }) => {
  const all = options.map((_, i) => ({ i, by: roll(1 << 30) })).sort((a, b) => a.by - b.by);
  return all.slice(0, least + roll(most - least + 1)).map(({ i }) => i);
};

export interface Table<Result> extends Sim<Result> {
  imagine(player: Player2, roll: Roll): Sim<Result>;
}

/** Plays a game to the end. `told` hears every choice before it is made. */
export function run<R>(
  table: Table<R>, seats: readonly [Maker<R>, Maker<R>], seed: number,
  told?: (decision: Decision, chosen: readonly number[]) => void,
  { limit = 5_000, streams = [0, 1] }: { limit?: number; streams?: readonly number[] } = {},
): R | null {
  const { session } = table;
  const players = seats.map((make, p) => make(p as Player2, roller(seed * 4 + streams[p]! + 1)));
  for (let n = 0; session.decision; n++) {
    if (n >= limit) return null;
    const decision = session.decision;
    const chosen = players[decision.player]!({
      decision,
      // Worked out only if the player looks.
      get view() { return table.view(decision.player); },
      imagine: (roll) => table.imagine(decision.player, roll),
    });
    told?.(decision, chosen);
    session.answer(chosen);
  }
  return session.result;
}

/** Plays a game to the end with one kind of player in both seats. What `seat` scored: 1, 0.5 or 0. */
export function finish<R extends Winner>(sim: Sim<R>, seat: Player2, quick: Maker<R>, seed: number): number {
  const players = ([0, 1] as const).map((p) => quick(p, roller(seed + p)));
  for (let n = 0; sim.session.decision && n < 5_000; n++) {
    const decision = sim.session.decision;
    sim.session.answer(players[decision.player]!({
      decision, view: sim.view(decision.player), imagine: () => { throw new Error("the quick player does not look ahead"); },
    }));
  }
  const winner = sim.session.result?.winner ?? null;
  return winner === null ? 0.5 : winner === seat ? 1 : 0;
}

export interface Score {
  /** Games the first player won, with a draw as half. */
  readonly points: number;
  readonly games: number;
  readonly pairs: number;
  readonly rate: number;
  /** 95% interval, from the spread between pairs. */
  readonly low: number;
  readonly high: number;
  readonly unfinished: number;
}

/** What `a` scored against `b` in two games from one seed, with the seats swapped. */
export function pair<R extends Winner>(
  deal: (seed: number) => Table<R>, a: Maker<R>, b: Maker<R>, seed: number,
): { points: number; unfinished: number } {
  let points = 0, unfinished = 0;
  for (const seat of [0, 1] as const) {
    // Each side has its own random numbers, which go with it when the seats swap.
    const result = run(deal(seed), seat === 0 ? [a, b] : [b, a], seed, undefined,
      { streams: seat === 0 ? [0, 1] : [1, 0] });
    if (!result) unfinished++;
    points += !result || result.winner === null ? 0.5 : result.winner === seat ? 1 : 0;
  }
  return { points, unfinished };
}

/** An interval for the share won, treating each pair as one observation. */
export function score(pairs: readonly { points: number; unfinished: number }[]): Score {
  const n = pairs.length;
  const points = pairs.reduce((s, p) => s + p.points, 0);
  const rate = points / (2 * n);
  const variance = pairs.reduce((s, p) => s + (p.points / 2 - rate) ** 2, 0) / Math.max(1, n - 1);
  // Never narrower than the Wilson interval for n games: no spread between pairs
  // does not mean there is nothing left to learn.
  const z = 1.96, centre = (rate + z * z / (2 * n)) / (1 + z * z / n);
  const wilson = z / (1 + z * z / n) * Math.sqrt(rate * (1 - rate) / n + z * z / (4 * n * n));
  const half = z * Math.sqrt(variance / n);
  return {
    points, games: 2 * n, pairs: n, rate,
    low: Math.max(0, Math.min(rate - half, rate === 0 || rate === 1 ? centre - wilson : rate - half)),
    high: Math.min(1, Math.max(rate + half, rate === 0 || rate === 1 ? centre + wilson : rate + half)),
    unfinished: pairs.reduce((s, p) => s + p.unfinished, 0),
  };
}
