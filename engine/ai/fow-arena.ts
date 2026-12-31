// Force of Will for the commands: its players, which decks meet, and what to print.

import type { Outcome } from "../fow/game.ts";
import type { Arena } from "./arena.ts";
import { board, judged, rules } from "./fow-rules.ts";
import type { Seen } from "./fow-rules.ts";
import { deal, decks, loadLibrary } from "./fow.ts";
import { named } from "./lookahead.ts";

const field = (cards: readonly Seen[]) => cards
  .map((c) => `${c.name}${c.atk === null ? "" : ` ${c.atk}/${(c.def ?? 0) - (c.damage ?? 0)}`}${c.rested ? " rested" : ""}`)
  .join(", ") || "-";

export function load(library = loadLibrary()): Arena<Outcome> {
  const all = Object.values(decks(library));
  return {
    player: (name) => named(name, rules(library), judged(library)),
    // Seeds go round all nine pairings of the decks, mirrors too.
    matchup: (seed) => {
      const pairing = [all[seed % 3]!, all[Math.floor(seed / 3) % 3]!] as const;
      return (s) => deal(library, pairing, s);
    },
    sheet: (view) => {
      const { turn, myTurn, me, hand } = board(view);
      return { turn, myTurn, lines: [
        `${me.life} life, deck ${me.deck}, ${me.stones.length} stones. Hand: ${hand.map((c) => c.name).join(", ") || "-"}`,
        `field: ${field(me.field)}. ruler: ${field(me.rulers)}`,
      ] };
    },
  };
}
