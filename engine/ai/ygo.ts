// Yu-Gi-Oh! for computer players: dealing a duel, and dealing its hidden cards again.

import { readFileSync } from "node:fs";
import { Session } from "../core/core.ts";
import { newGame, observe, playGame } from "../ygo/game.ts";
import type { Outcome } from "../ygo/game.ts";
import { join } from "../ygo/library.ts";
import type { Row } from "../ygo/library.ts";
import { isMonster, printed } from "../ygo/rules.ts";
import type { Entry, Library } from "../ygo/rules.ts";
import type { Game, Id, Player, Setup } from "../ygo/types.ts";
import { other } from "../ygo/types.ts";
import type { Roll, Table } from "./player.ts";

export function loadLibrary(path = process.env["DECKSAGE_YGO_FACTS"]): Library {
  if (!path) throw new Error("set DECKSAGE_YGO_FACTS to the card database's yugioh_facts.json");
  const rows = JSON.parse(readFileSync(path, "utf8")) as (Row & { id?: unknown })[];
  // The database's own card number is left out: `observe` spreads a card's facts
  // over the id of the thing on the board, so this column would replace it.
  return join(rows.map(({ id: _, ...row }) => row)).library;
}

// Every copy in a deck gets its own name inside the game, so that one copy can
// stand for a different card without touching the others.
const MARK = "\u0000";
const real = (token: string): string => token.split(MARK)[0]!;

class Copies extends Map<string, Entry> {
  override get(name: string): Entry | undefined {
    return super.get(real(name));
  }
}

// Made once for each library, which has thousands of cards.
const copied = new WeakMap<Library, Copies>();
const withCopies = (library: Library): Copies => {
  let found = copied.get(library);
  if (!found) copied.set(library, (found = new Copies(library)));
  return found;
};

export interface Duel extends Table<Outcome> {
  readonly g: Game;
}

export function deal(library: Library, decks: readonly [Setup, Setup], seed: number): Duel {
  let n = 0;
  const copies = (names: readonly string[]) => names.map((name) => `${name}${MARK}${n++}`);
  const match = {
    library: withCopies(library), seed,
    decks: decks.map((d) => ({ main: copies(d.main), extra: copies(d.extra) })) as unknown as [Setup, Setup],
  };
  const open = (answers: readonly (readonly number[])[]) => {
    const g = newGame(match);
    const swap = new Map<string, string>();
    const book = g.rulebook as { base: Game["rulebook"]["base"] };
    const base = book.base;
    book.base = (thing) => base(swap.size ? { ...thing, card: swap.get(thing.card) ?? thing.card } : thing);
    const session = new Session(playGame(g, match), answers);
    return { g, session, swap };
  };
  const sim = ({ g, session, swap }: ReturnType<typeof open>): Duel => ({
    g, session,
    view: (player) => observe(g, player),
    // From a copy, this starts from the copy's cards, though only before it is played on.
    imagine: (viewer, roll) => {
      const copy = open(session.answers);
      for (const [slot, token] of swap) copy.swap.set(slot, token);
      redeal(copy.g, viewer, copy.swap, roll);
      return sim(copy);
    },
  });
  return sim(open([]));
}

/**
 * Deals again what `viewer` cannot see: the other player's hand, deck and
 * face-down cards, and the order of both decks. It assumes their deck list is
 * known, and forgets cards of theirs that were shown before.
 */
export function redeal(g: Game, viewer: Player, swap: Map<string, string>, roll: Roll): void {
  const foe = other(viewer);
  const down = (zone: "monster" | "spell") =>
    g.all(zone).filter((id) => g.thing(id)!.state.down && g.thing(id)!.owner === foe);
  const slot = (id: Id) => g.thing(id)!.card;
  const card = (id: Id) => swap.get(slot(id)) ?? slot(id);
  const monsters = down("monster"), spells = down("spell");
  const rest = [...g.zone("hand", foe), ...g.zone("deck", foe)];
  for (const slots of [[...monsters, ...spells, ...rest], [...g.zone("deck", viewer)]]) {
    const tokens = slots.map(card);
    // Sorted first, so that what is dealt does not depend on where the cards really are.
    const pool = shuffled(tokens.toSorted((a, b) => (a < b ? -1 : 1)), roll);
    const take = (fits: (token: string) => boolean): string => {
      const at = pool.findIndex(fits);
      return pool.splice(Math.max(0, at), 1)[0]!;
    };
    const kind = new Map(slots.map((id) => [card(id), isMonster(printed(g, id))]));
    // All are chosen before any changes, since the changes are what the cards are read from.
    const dealt = slots.map((id) => {
      const wanted = monsters.includes(id) ? true : spells.includes(id) ? false : null;
      return [slot(id), take((token) => wanted === null || kind.get(token) === wanted)] as const;
    });
    for (const [at, token] of dealt) swap.set(at, token);
  }
}

function shuffled<T>(items: readonly T[], roll: Roll): T[] {
  const all = [...items];
  for (let i = all.length - 1; i > 0; i--) {
    const j = roll(i + 1);
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return all;
}
