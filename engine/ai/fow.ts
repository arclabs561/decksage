// Force of Will for computer players: cards, decks, dealing a game and what in it
// is hidden.

import { readFileSync } from "node:fs";
import { newGame, observe, playGame } from "../fow/game.ts";
import type { Deck, Outcome } from "../fow/game.ts";
import { join, rowsOf } from "../fow/library.ts";
import type { Library } from "../fow/rules.ts";
import type { Game, Player } from "../fow/types.ts";
import { other } from "../fow/types.ts";
import { dealt, labeller, withCopies } from "./copies.ts";
import type { Dealt, Hidden } from "./copies.ts";

export function loadLibrary(path = process.env["DECKSAGE_FOW_CARDS"]): Library {
  if (!path) throw new Error("set DECKSAGE_FOW_CARDS to the card list's cards.json");
  return join(rowsOf(JSON.parse(readFileSync(path, "utf8")))).library;
}

export type Duel = Dealt<Game, Outcome>;

export function deal(library: Library, decks: readonly [Deck, Deck], seed: number): Duel {
  const label = labeller();
  const match = {
    library: withCopies(library), seed,
    decks: decks.map((d) => ({ rulers: label(d.rulers), main: label(d.main), stones: label(d.stones) })) as
      unknown as [Deck, Deck],
  };
  return dealt({ newGame: () => newGame(match), play: (g) => playGame(g, match), view, hidden });
}

/**
 * `observe`, which fails while a spell is being cast: the card is on the chase
 * before what it does there is known. Such a card is left off until it is.
 */
function view(g: Game, player: Player): ReturnType<typeof observe> {
  const cast = {
    all: (zone: string) => g.all(zone).filter((id) => zone !== "chase" || g.thing(id)!.state.item),
    zone: (zone: string, owner: Player) => g.zone(zone, owner),
    face: (id: number) => g.face(id),
    thing: (id: number) => g.thing(id),
    table: g.table,
  };
  return observe(cast as unknown as Game, player);
}

/**
 * What `viewer` cannot see: the other player's hand and decks, and the order of
 * their own. The other deck list is taken to be known.
 */
function hidden(g: Game, viewer: Player): Hidden[] {
  const foe = other(viewer);
  return [
    { places: [...g.zone("hand", foe), ...g.zone("deck", foe)] },
    ...[foe, viewer].map((p) => ({ places: [...g.zone("stone deck", p)] })),
    { places: [...g.zone("deck", viewer)] },
  ];
}

const COLOURS = { fire: "R", water: "U", wind: "G" } as const;

/**
 * A deck for each of three colours, made from the cards that can be played: ten
 * resonators spread from cheap to dear, four of each, a ruler and basic stones.
 * No ban list is checked.
 */
export function decks(library: Library): Readonly<Record<string, Deck>> {
  const playable = [...library].filter(([, e]) => e.program).map(([name, e]) => ({ ...e.facts.front, name }));
  const only = (card: (typeof playable)[number], colour: string) => card.attributes.join("") === colour;
  const price = (card: (typeof playable)[number]) => (card.cost?.colours.length ?? 0) + (card.cost?.generic ?? 0);
  return Object.fromEntries(Object.entries(COLOURS).map(([name, colour]) => {
    const resonators = playable
      .filter((c) => c.types.join() === "Resonator" && only(c, colour) && c.atk !== null && c.def !== null &&
        c.cost !== null && !c.cost.x && c.cost.colours.every((s) => s === colour))
      .sort((a, b) => price(a) - price(b) || (a.name < b.name ? -1 : 1));
    const picked = Array.from({ length: 10 }, (_, i) => resonators[Math.floor((i * resonators.length) / 10)]!.name);
    const stone = playable.find((c) => c.types.join() === "Basic Magic Stone" &&
      c.name.startsWith(name[0]!.toUpperCase() + name.slice(1)))!.name;
    const rulers = playable.filter((c) => c.types.join() === "Ruler");
    const ruler = (rulers.find((c) => only(c, colour)) ?? rulers[0]!).name;
    return [name, {
      rulers: [ruler], main: picked.flatMap((card) => Array<string>(4).fill(card)), stones: Array<string>(10).fill(stone),
    }];
  }));
}
