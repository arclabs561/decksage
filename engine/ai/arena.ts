// What the commands need of a game, and picking one by the first word given.

import type { Maker, Table, View, Winner } from "./player.ts";

export interface Ending extends Winner {
  readonly turns: number;
  readonly reason: string;
  readonly life: readonly [number, number];
}

export interface Arena<R extends Winner = Ending> {
  player(name: string): Maker<R>;
  /** The decks that meet for a seed, ready to be dealt. */
  matchup(seed: number): (seed: number) => Table<R>;
  /** One player's own side, to be printed, from that player's view. */
  sheet(view: View): { readonly turn: number; readonly myTurn: boolean; readonly lines: readonly string[] };
}

/** `ygo` unless the first word is `fow`. Returns the words that are left. */
export async function arena(words: readonly string[]): Promise<{ game: Arena; rest: readonly string[] }> {
  const [first] = words;
  const rest = first === "ygo" || first === "fow" ? words.slice(1) : words;
  const module = first === "fow" ? await import("./fow-arena.ts") : await import("./ygo-arena.ts");
  return { game: module.load(), rest };
}
