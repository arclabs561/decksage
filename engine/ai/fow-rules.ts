// A Force of Will player that follows a short list of priorities. It reads only
// what `observe` shows its seat, the options it is offered, and what is printed
// on a card whose name it can see.

import type { Decision, Option } from "../core/core.ts";
import type { Outcome } from "../fow/game.ts";
import type { Library } from "../fow/rules.ts";
import type { Judged } from "./lookahead.ts";
import type { Maker, View } from "./player.ts";

export interface Seen {
  readonly id: number;
  readonly name: string;
  readonly types: readonly string[];
  readonly atk: number | null;
  readonly def: number | null;
  readonly damage?: number;
  readonly rested?: boolean;
  readonly keywords: readonly string[];
}
export interface Side {
  readonly life: number;
  readonly hand: number;
  readonly deck: number;
  readonly field: readonly Seen[];
  readonly stones: readonly Seen[];
  readonly rulers: readonly Seen[];
}
export interface Board {
  readonly turn: number;
  readonly myTurn: boolean;
  readonly hand: readonly Seen[];
  readonly me: Side;
  readonly opponent: Side;
  readonly battle: { readonly attacker: number; readonly target: number | string } | null;
  readonly chase: readonly { readonly name: string; readonly mine: boolean }[];
}
export const board = (view: View): Board => view as unknown as Board;

const resonators = (cards: readonly Seen[]) => cards.filter((c) => c.atk !== null && c.def !== null);
const toughness = (c: Seen) => (c.def ?? 0) - (c.damage ?? 0);
const size = (c: Seen) => (c.atk ?? 0) + (c.def ?? 0);

export function rules(library: Library): Maker<Outcome> {
  return () => {
    let turn = 0;
    const done = new Map<string, number>();
    return ({ decision, view }) => {
      const b = board(view);
      if (b.turn !== turn) [turn] = [b.turn], done.clear();
      const key = (o: Option) => `${o.kind} ${o.label}`;
      const scored = decision.options.map((o, i) => ({
        i,
        // Something that can be done again and again is left alone after a few times.
        value: decision.kind === "priority" && (done.get(key(o)) ?? 0) >= 4 ? -Infinity : rate(library, decision, o, b),
      })).sort((x, y) => y.value - x.value);
      const wanted = scored.filter((s) => s.value > 0).length;
      const chosen = scored.slice(0, Math.max(decision.least, Math.min(decision.most, wanted))).map((s) => s.i);
      const first = decision.options[chosen[0]!];
      if (first && decision.kind === "priority" && first.kind !== "pass") done.set(key(first), (done.get(key(first)) ?? 0) + 1);
      return chosen;
    };
  };
}

/** What a look-ahead player needs to know about Force of Will. */
export function judged(library: Library): Judged {
  return {
    searched: new Set(["priority", "attack", "block", "target", "may"]),
    rank: (decision, view) => {
      const scores = decision.options.map((o) => rate(library, decision, o, board(view)));
      return scores.map((_, i) => i).sort((x, y) => scores[y]! - scores[x]!);
    },
    value: (view) => value(board(view)),
  };
}

/** A guess at who is ahead, from life, cards and what is on the field. */
export function value(b: Board): number {
  const force = (s: Side) => resonators(s.field).reduce((n, c) => n + size(c), 0);
  const cards = (s: Side) => s.hand + s.field.length + s.stones.length * 0.5;
  const lead = (b.me.life - b.opponent.life) / 1000 + (force(b.me) - force(b.opponent)) / 1200 +
    (cards(b.me) - cards(b.opponent)) * 0.3;
  return 1 / (1 + Math.exp(-lead));
}

function rate(library: Library, d: Decision, o: Option, b: Board): number {
  const mine = [...b.hand, ...b.me.field, ...b.me.stones, ...b.me.rulers];
  const theirs = [...b.opponent.field, ...b.opponent.stones, ...b.opponent.rulers];
  const seen = (id: unknown): Seen | undefined => mine.find((c) => c.id === id) ?? theirs.find((c) => c.id === id);
  const price = (name: string) => {
    const cost = library.get(name)?.facts.front.cost;
    return cost ? cost.colours.length + cost.generic : 0;
  };
  switch (d.kind) {
    case "priority": return priority(o, b, price);
    case "attack": return attack(o, b, seen);
    case "block": {
      const coming = seen(b.battle?.attacker);
      if (o.kind === "no block" || !coming) return 0;
      const by = seen(o.data["id"])!;
      const survives = toughness(by) > (coming.atk ?? 0), kills = (by.atk ?? 0) >= toughness(coming);
      const lethal = typeof b.battle!.target === "string" && (coming.atk ?? 0) >= b.me.life;
      if (survives) return 300 + (kills ? 100 : 0);
      if (kills && size(coming) > size(by)) return 200;
      // Anything is worth giving up to stay alive, the smallest first.
      return lethal ? 100 - size(by) / 1000 : -1;
    }
    case "mulligan": return price(o.label) > 3 ? 1 : -1;
    case "may": return o.kind === "yes" ? 1 : 0;
    case "X": return o.data["x"] as number;
    case "pay with life": return -(o.data["life"] as number);
    case "discard": return price(o.label);
    case "target": {
      const player = o.data["player"];
      if (player !== undefined) return 1;
      const card = seen(o.data["id"]);
      return (theirs.some((c) => c.id === o.data["id"]) ? 10_000 : 0) + (card ? size(card) : 0);
    }
    default: return 0;
  }
}

function priority(o: Option, b: Board, price: (name: string) => number): number {
  // Never on top of one's own card.
  if (b.chase.at(-1)?.mine) return o.kind === "pass" ? 1 : -1;
  switch (o.kind) {
    case "stone": return 1_000;
    case "play": return 400 + price(o.label);
    case "judgment": return 300;
    case "activate": return 200;
    case "battle": {
      const ready = resonators(b.me.field).filter((c) => !c.rested);
      const guards = resonators(b.opponent.field).filter((c) => !c.rested);
      const pays = ready.some((a) => !guards.some((g) => toughness(a) <= (g.atk ?? 0) && toughness(g) > (a.atk ?? 0)));
      return pays ? 100 : -1;
    }
    default: return 0;
  }
}

/** Attacking pays when it wins, costs nothing, or takes the last of their life. */
function attack(o: Option, b: Board, seen: (id: unknown) => Seen | undefined): number {
  if (o.kind === "forfeit") return 0;
  const by = seen(o.data["attacker"])!;
  const atk = by.atk ?? 0;
  if (o.kind === "attack player") {
    const guards = resonators(b.opponent.field).filter((c) => !c.rested);
    if (atk >= b.opponent.life) return 100_000;
    const trap = guards.some((g) => toughness(by) <= (g.atk ?? 0) && toughness(g) > atk);
    return trap ? -1 : atk;
  }
  const at = seen(o.data["target"]);
  if (!at) return -1;
  const kills = atk >= toughness(at), survives = toughness(by) > (at.atk ?? 0);
  if (kills && survives) return 3_000 + size(at);
  return kills && size(at) > size(by) ? 500 : -1;
}
