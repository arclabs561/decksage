// A Yu-Gi-Oh! player that follows a short list of priorities. It reads only what
// `observe` shows its seat, the options it is offered, and what is printed on a
// card whose name it can see.

import type { Decision, Option } from "../core/core.ts";
import type { Outcome } from "../ygo/game.ts";
import type { Library } from "../ygo/rules.ts";
import type { Judged } from "./lookahead.ts";
import type { Maker, View } from "./player.ts";

export interface Seen {
  readonly id: number;
  readonly name: string;
  readonly kinds: readonly string[];
  readonly atk: number | null;
  readonly def: number | null;
  readonly level: number | null;
  readonly down: boolean;
  readonly pos?: "attack" | "defence";
}
export interface Side {
  readonly life: number;
  readonly hand: number;
  readonly deck: number;
  readonly monsters: readonly Seen[];
  readonly spells: readonly Seen[];
  readonly grave: readonly Seen[];
}
export interface Board {
  readonly turn: number;
  readonly myTurn: boolean;
  readonly hand: readonly Seen[];
  readonly me: Side;
  readonly opponent: Side;
  readonly battle: { readonly attacker: number; readonly target: number | null } | null;
  readonly chain: readonly { readonly name: string; readonly mine: boolean }[];
}
export const board = (view: View): Board => view as unknown as Board;

/** What a face-down monster is taken to be worth, in attack or defence points. */
const UNKNOWN = 1500;
const strength = (c: Seen): number =>
  c.down && c.atk === null ? UNKNOWN : (c.pos === "defence" ? c.def : c.atk) ?? 0;
const biggest = (cards: readonly Seen[]): number => Math.max(0, ...cards.map(strength));

/** Cards that draw, search or fill the graveyard: there is no reason to wait. */
const ALWAYS = new Set([
  "Pot of Duality", "Pot of Avarice", "Solar Recharge", "Charge of the Light Brigade",
  "Reinforcement of the Army", "Black Whirlwind", "Pot of Greed", "Graceful Charity",
]);
/** Cards that answer a monster, and so need one of the other player's to be worth it. */
const REMOVES_ONE = new Set(["Smashing Ground", "Mind Control", "Brain Control", "Fissure", "Hammer Shot"]);
const REMOVES_SPELL = new Set(["Mystical Space Typhoon", "Typhoon", "Dust Tornado", "De-Spell"]);
const HITS_BOTH = new Set(["Dark Hole", "Raigeki", "Black Rose Dragon"]);
/** Answers that are only worth a threat: a monster at least this strong, or lethal damage. */
const THREAT = 1600;

export function rules(library: Library): Maker<Outcome> {
  return () => {
    let turn = 0;
    const done = new Map<string, number>();
    let placing = "";
    return ({ decision, view }) => {
      const b = board(view);
      if (b.turn !== turn) [turn, placing] = [b.turn, ""], done.clear();
      const chosen = choose(library, decision, b, done, placing);
      const option = decision.options[chosen[0]!];
      if (decision.kind === "main" && option) {
        const key = `${option.kind} ${option.data["id"]}`;
        done.set(key, (done.get(key) ?? 0) + 1);
        placing = option.label;
      }
      return chosen;
    };
  };
}

/** What a look-ahead player needs to know about Yu-Gi-Oh! */
export function judged(library: Library): Judged {
  return {
    searched: new Set(["main", "attack", "attack again", "respond", "target", "destroy", "may", "add to hand", "summon"]),
    fetches: new Set(["add to hand", "summon"]),
    rank: (decision, view) => {
      const scores = decision.options.map((o) => rate(library, decision, o, board(view), ""));
      return scores.map((_, i) => i).sort((x, y) => scores[y]! - scores[x]!);
    },
    value: (view) => value(board(view)),
  };
}

/** A guess at who is ahead, from life, cards and the monsters on the field. */
export function value(b: Board): number {
  const cards = (s: Side) => s.hand + s.monsters.length + s.spells.length;
  const force = (s: Side) => s.monsters.reduce((n, c) => n + strength(c), 0);
  const lead = (b.me.life - b.opponent.life) / 4000 +
    (cards(b.me) - cards(b.opponent)) * 0.35 + (force(b.me) - force(b.opponent)) / 3000;
  return 1 / (1 + Math.exp(-lead));
}

function choose(
  library: Library, d: Decision, b: Board, done: ReadonlyMap<string, number>, placing: string,
): number[] {
  const scored = d.options.map((option, i) => {
    let value = rate(library, d, option, b, placing);
    // Something that can be done again and again is left alone after a few times.
    if (d.kind === "main" && (done.get(`${option.kind} ${option.data["id"]}`) ?? 0) >= 3) value = -Infinity;
    return { i, value };
  }).sort((x, y) => y.value - x.value);
  // Take as few as allowed, unless more of them are still good.
  const wanted = scored.filter((s) => s.value > 0).length;
  const count = Math.max(d.least, Math.min(d.most, wanted));
  return scored.slice(0, count).map((s) => s.i);
}

function rate(library: Library, d: Decision, o: Option, b: Board, placing: string): number {
  const mine = [...b.hand, ...b.me.monsters, ...b.me.spells, ...b.me.grave];
  const theirs = [...b.opponent.monsters, ...b.opponent.spells, ...b.opponent.grave];
  const seen = (id: unknown): Seen | undefined => mine.find((c) => c.id === id) ?? theirs.find((c) => c.id === id);
  const facts = (name: string) => library.get(name)?.facts;
  const worth = (): number => {
    const card = seen(o.data["id"]);
    if (card?.down && card.atk === null) return UNKNOWN;
    const known = card ?? facts(o.label);
    return known?.kinds.includes("Monster") ? Math.max(known.atk ?? 0, known.def ?? 0) + 1 : 1000;
  };
  const foes = b.opponent.monsters;
  const id = o.data["id"];
  const isTheirs = theirs.some((c) => c.id === id);

  switch (d.kind) {
    case "main": return main(o, b, seen(id), facts(o.label));
    case "attack":
    case "attack again": return attack(o, b);
    case "respond": return respond(o, b);
    case "may": return o.kind === "yes" ? 1 : 0;
    case "position": {
      const card = facts(placing);
      const stand = !card || (card.atk ?? 0) >= biggest(foes.filter((c) => !c.down));
      return (o.label === "attack") === stand ? 1 : 0;
    }
    // Giving something up: the least useful first.
    case "tribute":
    case "discard": return -worth();
    case "materials": {
      const ids = o.data["ids"] as readonly number[];
      return -ids.reduce((sum, m) => sum + strength(seen(m)!), 0);
    }
    case "target":
    case "destroy": {
      // The other player's best; of one's own on the field, the weakest; from a graveyard, the best.
      if (isTheirs) return 10_000 + worth();
      const onField = [...b.me.monsters, ...b.me.spells].some((c) => c.id === id);
      return onField ? 5_000 - worth() : worth();
    }
    case "how many": return Number(o.label) || 1;
    case "declare": return b.opponent.grave.some((c) => c.name === o.label) ? 1 : 0;
    case "place":
    case "which effect first": return 0;
    default: return worth();
  }
}

/** More than zero is worth doing; ending the turn is zero. */
function main(o: Option, b: Board, card: Seen | undefined, facts: { atk: number | null; def: number | null; kinds: readonly string[]; level: number | null } | undefined): number {
  const foes = b.opponent.monsters;
  const threat = biggest(foes.filter((c) => !c.down));
  const atk = card?.atk ?? facts?.atk ?? 0;
  switch (o.kind) {
    case "synchro": case "xyz": case "link": case "fusion": return 900 + atk / 100;
    case "special summon": return 800 + atk / 100;
    case "pendulum": return 750;
    case "activate": {
      if (ALWAYS.has(o.label)) return 950;
      if (REMOVES_ONE.has(o.label)) return foes.length ? 700 : 0;
      if (REMOVES_SPELL.has(o.label)) return b.opponent.spells.length ? 650 : 0;
      if (HITS_BOTH.has(o.label)) {
        const total = (cards: readonly Seen[]) => cards.reduce((n, c) => n + strength(c), 0);
        return total(foes) > total(b.me.monsters) + 500 ? 720 : 0;
      }
      if (o.label === "Monster Reborn") return 690;
      // Quick-Play spells in hand are kept for later. A monster's effect is used.
      if (facts?.kinds.includes("Quick-Play")) return 0;
      return 600;
    }
    case "summon": return atk >= threat ? 500 + atk / 100 : foes.length ? 0 : 400 + atk / 100;
    case "set": {
      if (!facts?.kinds.includes("Monster")) {
        return facts?.kinds.includes("Trap") || facts?.kinds.includes("Quick-Play") ? 300 : 0;
      }
      const flip = facts.kinds.includes("Flip");
      return flip ? 520 : (facts.atk ?? 0) < threat ? 390 + (facts.def ?? 0) / 100 : 100;
    }
    case "flip": return atk >= threat ? 350 : 0;
    case "to attack": return (card?.atk ?? 0) > threat ? 340 : 0;
    case "to defence": return (card?.atk ?? 0) < threat && (card?.def ?? 0) > (card?.atk ?? 0) - 500 ? 330 : 0;
    case "battle": return b.me.monsters.some((c) => !c.down && c.pos === "attack" && ((c.atk ?? 0) > 0)) ? 50 : 0;
    default: return 0;
  }
}

/** Attacking pays when it destroys something and costs nothing, or reaches the player. */
function attack(o: Option, b: Board): number {
  if (o.kind !== "attack") return 0;
  const by = b.me.monsters.find((c) => c.id === o.data["attacker"]);
  const atk = by?.atk ?? 0;
  if (o.data["target"] === null) return atk >= b.opponent.life ? 100_000 : atk;
  const at = b.opponent.monsters.find((c) => c.id === o.data["target"]);
  if (!at) return 0;
  // A face-down monster is a risk that a strong enough attacker takes.
  if (at.down) return atk >= THREAT ? 800 : -1;
  const theirs = strength(at);
  if (at.pos === "defence") return atk > theirs ? 2_000 + (at.atk ?? 0) : -1;
  if (atk > theirs) return 3_000 + theirs + (atk - theirs);
  // Two monsters for one: worth it only if theirs is the better one.
  return atk === theirs && by && atk >= 2_000 ? 1 : -1;
}

/** Passing is zero. Answers are kept for something worth answering. */
function respond(o: Option, b: Board): number {
  if (o.kind !== "activate") return 0;
  const top = b.chain.at(-1);
  // Never on top of one's own card, and one answer to a chain is enough.
  if (top?.mine) return -1;
  const attacking = b.battle && !b.myTurn ? b.opponent.monsters.find((c) => c.id === b.battle!.attacker) : undefined;
  if (o.label === "Honest") return b.battle ? 100 : -1;
  if (top) return 100;
  if (attacking) {
    const lethal = b.battle!.target === null && (attacking.atk ?? 0) >= b.me.life;
    return lethal || (attacking.atk ?? 0) >= THREAT || b.battle!.target !== null ? 100 : -1;
  }
  if (REMOVES_SPELL.has(o.label)) return b.opponent.spells.some((c) => c.down) && !b.myTurn ? 50 : -1;
  if (o.label === "Book of Moon") return -1;
  // Offered for something just summoned, or at a quiet moment of their turn.
  return !b.myTurn && biggest(b.opponent.monsters) >= THREAT ? 80 : -1;
}
