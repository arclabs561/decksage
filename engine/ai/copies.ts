// Dealing a game so that the cards a player cannot see can be dealt again. Every
// copy in a deck gets its own name inside the game, so that one copy can stand
// for a different card without touching the others. The core stays as it is.

import { Session } from "../core/core.ts";
import type { Id, Play } from "../core/core.ts";
import type { Player2, Roll, Table, View } from "./player.ts";

const MARK = "\u0000";
const real = (token: string): string => token.split(MARK)[0]!;

class Copies<E> extends Map<string, E> {
  override get(name: string): E | undefined {
    return super.get(real(name));
  }
}

// Made once for each library, which has thousands of cards.
const copied = new WeakMap<object, object>();
export function withCopies<E>(library: ReadonlyMap<string, E>): ReadonlyMap<string, E> {
  let found = copied.get(library) as Copies<E> | undefined;
  if (!found) copied.set(library, (found = new Copies(library)));
  return found;
}

/** Gives every card of the lists a name of its own. */
export function labeller(): (names: readonly string[]) => string[] {
  let n = 0;
  return (names) => names.map((name) => `${name}${MARK}${n++}`);
}

/**
 * Places whose cards a player cannot tell apart, so that what is in them can be
 * shuffled together. Put the places that take only some cards first.
 */
export interface Hidden {
  readonly places: readonly Id[];
  readonly fits?: (place: Id, name: string) => boolean;
}

interface Dealable {
  readonly rulebook: { base(thing: never): unknown };
  thing(id: Id): { readonly card: string } | undefined;
}

export interface Spec<G extends Dealable, R> {
  newGame(): G;
  play(g: G): Play<R>;
  view(g: G, player: Player2): View;
  hidden(g: G, viewer: Player2): readonly Hidden[];
}

export interface Dealt<G, R> extends Table<R> {
  readonly g: G;
}

export function dealt<G extends Dealable, R>(spec: Spec<G, R>): Dealt<G, R> {
  const open = (answers: readonly (readonly number[])[], from: ReadonlyMap<string, string>) => {
    const g = spec.newGame();
    const swap = new Map<string, string>();
    const book = g.rulebook as unknown as { base: (thing: { card: string }) => unknown };
    const base = book.base;
    book.base = (thing) => base(swap.size ? { ...thing, card: swap.get(thing.card) ?? thing.card } : thing);
    const session = new Session(spec.play(g), answers);
    // Only now: the answers so far were given about the cards as they really were.
    for (const [at, token] of from) swap.set(at, token);
    return { g, session, swap };
  };
  const sim = ({ g, session, swap }: ReturnType<typeof open>): Dealt<G, R> => ({
    g, session,
    view: (player) => spec.view(g, player),
    // From a copy, this starts from the copy's cards, though only before it is played on.
    imagine: (viewer, roll) => {
      const copy = open(session.answers, swap);
      redeal(g, spec.hidden(copy.g, viewer), copy.swap, roll);
      return sim(copy);
    },
  });
  return sim(open([], new Map()));
}

function redeal<G extends Dealable>(g: G, hidden: readonly Hidden[], swap: Map<string, string>, roll: Roll): void {
  const slot = (id: Id) => g.thing(id)!.card;
  for (const { places, fits } of hidden) {
    // Sorted first, so that what is dealt does not depend on where the cards really are.
    const tokens = places.map((id) => swap.get(slot(id)) ?? slot(id)).sort((a, b) => (a < b ? -1 : 1));
    const pool = shuffled(tokens, roll);
    // All are chosen before any changes, since the changes are what the places are read from.
    const chosen = places.map((id) => {
      const at = fits ? pool.findIndex((token) => fits(id, real(token))) : 0;
      return [slot(id), pool.splice(Math.max(0, at), 1)[0]!] as const;
    });
    for (const [at, token] of chosen) swap.set(at, token);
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
