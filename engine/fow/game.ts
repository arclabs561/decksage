// Setting up a game, playing it to the end, and what each player can see.

import { Game } from "../core/core.ts";
import { gainWillCoin } from "./effects.ts";
import { Over, card, controlled, turn } from "./play.ts";
import type { Library } from "./rules.ts";
import { rulebook } from "./rules.ts";
import type { Fow, Game as FowGame, Id, Play, Player } from "./types.ts";
import { other } from "./types.ts";

export interface Deck {
  readonly rulers: readonly string[];
  readonly main: readonly string[];
  readonly stones: readonly string[];
  /** Cards that effects can bring in from outside the game. */
  readonly outside?: readonly string[];
}

export interface Outcome {
  readonly winner: Player | null;
  readonly turns: number;
  readonly reason: string;
  readonly life: readonly [number, number];
}

export interface Match {
  readonly library: Library;
  readonly decks: readonly [Deck, Deck];
  readonly seed: number;
  /** Plays the decks in the order given, top card last, with this player first. */
  readonly arranged?: { readonly first: Player };
}

/** Cards with rules text that nobody has written a program for. */
export function missing(library: Library, decks: readonly Deck[]): string[] {
  const names = new Set(decks.flatMap((d) => [...d.rulers, ...d.main, ...d.stones, ...(d.outside ?? [])]));
  return [...names].filter((name) => !library.get(name)?.program).sort();
}

export function newGame(match: Match): FowGame {
  const refused = missing(match.library, match.decks);
  if (refused.length) throw new Error(`no program for: ${refused.join("; ")}`);
  return new Game<Fow>(rulebook(match.library), {
    turn: 0, active: match.arranged?.first ?? 0, phase: "setup", life: [4000, 4000],
    battle: null, lost: [], spent: [], used: [], astral: [[], []], answered: false,
  }, match.seed);
}

export function* playGame(g: FowGame, match: Match): Play<Outcome> {
  yield* g.do({ type: "setup", decks: match.decks, shuffle: !match.arranged });
  // Every ruler has [Energize]. In Origin and Wanderer the coin has a ruler's colour instead [1119].
  yield* gainWillCoin({ g, self: 0, you: other(g.table.active) }, "1");
  for (const player of [0, 1] as const) {
    for (let i = 0; i < 5; i++) yield* g.do({ type: "draw", player });
  }
  if (!match.arranged) {
    for (const player of [g.table.active, other(g.table.active)]) yield* mulligan(g, player);
  }
  try {
    for (;;) yield* turn(g);
  } catch (error) {
    if (!(error instanceof Over)) throw error;
  }
  const { lost, turn: turns, life } = g.table;
  const losers = new Set(lost.map((l) => l.player));
  const winner = losers.size === 2 ? null : other(lost[0]!.player);
  return { winner, turns, life, reason: lost[0]!.reason };
}

function* mulligan(g: FowGame, player: Player): Play {
  const hand = g.zone("hand", player);
  const options = hand.map((id) => card(g, id));
  const at = yield { player, kind: "mulligan", options, least: 0, most: hand.length };
  if (!at.length) return;
  yield* g.do(...at.map((i) => ({ type: "move", id: hand[i]!, to: "deck" }) as const));
  yield* g.do({ type: "shuffle", zone: "deck", player });
  for (let i = 0; i < at.length; i++) yield* g.do({ type: "draw", player });
}

/** What one player can see. Hidden cards are only counted. */
export function observe(g: FowGame, player: Player): Record<string, unknown> {
  const show = (id: Id) => {
    const { abilities, cost, ...face } = g.face(id);
    const { item, made, ...state } = g.thing(id)!.state;
    const keywords = abilities.flatMap((a) => (a.kind === "keyword" ? [a.name] : []));
    // Last, because a card's facts can come with the number their database gives it.
    return { ...face, keywords, ...state, id };
  };
  const side = (p: Player) => ({
    life: g.table.life[p],
    hand: g.zone("hand", p).length,
    deck: g.zone("deck", p).length,
    stoneDeck: g.zone("stone deck", p).length,
    field: controlled(g, p).map(show),
    stones: controlled(g, p, "stones").map(show),
    rulers: controlled(g, p, "ruler").map(show),
    graveyard: g.zone("graveyard", p).map(show),
    removed: g.zone("removed", p).map(show),
    items: g.zone("items", p).map(show),
    expelled: g.zone("outside", p).filter((id) => g.thing(id)!.state.expelled).map(show),
  });
  const { turn: turns, phase, active, battle } = g.table;
  return {
    turn: turns, phase, myTurn: active === player, battle,
    hand: g.zone("hand", player).map(show),
    outside: g.zone("outside", player).map(show),
    me: side(player),
    opponent: side(other(player)),
    // A card being cast is there before what it does has been settled.
    chase: g.all("chase").flatMap((id) => {
      const { item } = g.thing(id)!.state;
      if (!item) return [];
      const { source, what, targets } = item;
      return { id, name: g.face(source).name, what, targets, mine: g.thing(id)!.controller === player };
    }),
  };
}
