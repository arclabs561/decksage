// Yu-Gi-Oh! for the commands: its players, which decks meet, and what to print.

import type { Outcome } from "../ygo/game.ts";
import type { Arena } from "./arena.ts";
import { named } from "./lookahead.ts";
import { DECKS } from "./ygo-decks.ts";
import { board, judged, rules } from "./ygo-rules.ts";
import type { Seen } from "./ygo-rules.ts";
import { deal, loadLibrary } from "./ygo.ts";

const monsters = (cards: readonly Seen[]) => cards
  .map((c) => `${c.down ? "[face-down] " : ""}${c.name}${c.atk === null ? "" : ` ${c.atk}/${c.def}`}${c.pos === "defence" ? " def" : ""}`)
  .join(", ") || "-";

export function load(library = loadLibrary()): Arena<Outcome> {
  return {
    player: (name) => named(name, rules(library), judged(library)),
    // Seeds go round all nine pairings of the decks, mirrors too.
    matchup: (seed) => {
      const names = Object.values(DECKS);
      const decks = [names[seed % 3]!, names[Math.floor(seed / 3) % 3]!] as const;
      return (s) => deal(library, decks, s);
    },
    sheet: (view) => {
      const { turn, myTurn, me, hand } = board(view);
      return { turn, myTurn, lines: [
        `${me.life} life, deck ${me.deck}. Hand: ${hand.map((c) => c.name).join(", ") || "-"}`,
        `monsters: ${monsters(me.monsters)}. spells and traps: ${me.spells.map((c) => c.name).join(", ") || "-"}`,
      ] };
    },
  };
}
