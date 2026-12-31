// The players by name, and which decks meet for a seed.

import type { Outcome } from "../ygo/game.ts";
import type { Library } from "../ygo/rules.ts";
import { lookahead } from "./lookahead.ts";
import type { Effort } from "./lookahead.ts";
import { random } from "./player.ts";
import type { Maker } from "./player.ts";
import { DECKS } from "./ygo-decks.ts";
import { judged, rules } from "./ygo-rules.ts";
import { deal } from "./ygo.ts";

export const EFFORT: Effort = { worlds: 4, width: 4, turns: 1, margin: 0.03 };

/** `lookahead` can be given its effort, as in `lookahead:8,6,1,0.05`: worlds, width, turns, margin. */
export function players(library: Library): (name: string) => Maker<Outcome> {
  return (name) => {
    if (name === "random") return random<Outcome>();
    if (name === "rules") return rules(library);
    const [kind, numbers] = name.split(":");
    if (kind === "lookahead") {
      const [worlds, width, turns, margin] = numbers?.split(",").map(Number) ?? [];
      return lookahead(rules(library), judged(library), numbers
        ? { worlds: worlds!, width: width!, turns: turns!, margin: margin! } : EFFORT);
    }
    throw new Error(`no player called ${name}: random, rules or lookahead`);
  };
}

/** Deals a seed's duel. Seeds go round all nine pairings of the decks, mirrors too. */
export function matchup(library: Library, seed: number) {
  const names = Object.values(DECKS);
  const decks = [names[seed % 3]!, names[Math.floor(seed / 3) % 3]!] as const;
  return (s: number) => deal(library, decks, s);
}
