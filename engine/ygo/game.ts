// Setting up a duel, playing it to the end, and what each player can see.

import { Game } from "../core/core.ts";
import { Over, turn } from "./play.ts";
import type { Library } from "./rules.ts";
import { controlled, isExtra, printed, rulebook } from "./rules.ts";
import type { Game as Duel, Id, Play, Player, Setup, Ygo, Zone } from "./types.ts";
import { other } from "./types.ts";

export interface Outcome {
  readonly winner: Player | null;
  readonly turns: number;
  readonly reason: string;
  readonly life: readonly [number, number];
}

export interface Match {
  readonly library: Library;
  readonly decks: readonly [Setup, Setup];
  readonly seed: number;
  /** Plays the decks in the order given, top card last, with this player first. */
  readonly arranged?: { readonly first: Player };
}

/** Cards that nobody has written a program for. */
export function missing(library: Library, decks: readonly Setup[]): string[] {
  const names = new Set(decks.flatMap((d) => [...d.main, ...d.extra]));
  return [...names].filter((name) => !library.get(name)?.program).sort();
}

export function newGame(match: Match): Duel {
  const refused = missing(match.library, match.decks);
  if (refused.length) throw new Error(`no program for: ${refused.join("; ")}`);
  const asks = match.decks.some((d) => d.main.some((name) =>
    match.library.get(name)!.program!.some((a) => a.kind === "card" && a.effect.declares)));
  const names = !asks ? [] : [...match.library].filter(([, e]) => e.program && !isExtra(e.facts)).map(([name]) => name).sort();
  return new Game<Ygo>(rulebook(match.library), {
    turn: 0, active: match.arranged?.first ?? 0, phase: "draw", moment: "open",
    life: [8000, 8000], attempt: null, battle: null, cause: null, banished: 0, specials: [0, 0], tried: [0, 0], fresh: true, names, placed: false, lost: [], spent: [], activated: [0, 0], shown: [], recent: [],
  }, match.seed);
}

export function* playGame(g: Duel, match: Match): Play<Outcome> {
  yield* g.do({ type: "setup", decks: match.decks, shuffle: !match.arranged });
  for (const player of [0, 1] as const) {
    for (let i = 0; i < 5; i++) yield* g.do({ type: "draw", player });
  }
  yield* g.do({ type: "forget" });
  g.takeFired();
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

/** What one player can see. Hidden cards are only counted, or shown as face-down. */
export function observe(g: Duel, player: Player): Record<string, unknown> {
  const show = (id: Id) => {
    const thing = g.thing(id)!;
    const own = thing.controller === player && thing.state.down;
    const { abilities: _, claimed: __, ...face } = own ? printed(g, id) : g.face(id);
    const { down = false, pos, place, linked, counters } = thing.state;
    const materials = g.all("material")
      .filter((m) => g.thing(m)!.state.linked === id).map((m) => g.face(m).name);
    // The id last, because a card's facts can come with the number their database gives it.
    return { ...face, down, pos, place, linked, counters, materials, id };
  };
  const side = (p: Player) => {
    const cards = (zone: Zone) => controlled(g, p, zone).map(show);
    return {
      life: g.table.life[p],
      hand: g.zone("hand", p).length,
      shown: g.table.shown.filter((s) => s.player === p).map(({ name, id }) => ({ name, id })),
      deck: g.zone("deck", p).length,
      extra: g.zone("extra", p).length,
      faceUpExtra: g.zone("extra", p).filter((id) => g.thing(id)!.state.up).map(show),
      monsters: cards("monster"),
      spells: cards("spell"),
      grave: g.zone("grave", p).map(show),
      banished: g.zone("banished", p).map(show),
    };
  };
  const { turn: turns, phase, active, battle } = g.table;
  return {
    turn: turns, phase, myTurn: active === player, battle,
    hand: g.zone("hand", player).map(show),
    extra: g.zone("extra", player).map(show),
    me: side(player),
    opponent: side(other(player)),
    chain: g.all("chain").map((id) => {
      const { source, card, targets, declared } = g.thing(id)!.state.item!;
      return { name: g.face(source).name, card, targets, declared, mine: g.thing(id)!.controller === player };
    }),
  };
}
