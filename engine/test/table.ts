// A game set up by hand, and a way to play it by naming choices. Every number
// here is made up: the real cards' facts stay in the private database.

import assert from "node:assert/strict";
import type { Decision } from "../core/core.ts";
import { Session } from "../core/core.ts";
import { side } from "../fow/facts.ts";
import { chant, damage, jResonator, target, will } from "../fow/effects.ts";
import type { Deck } from "../fow/game.ts";
import { newGame, playGame } from "../fow/game.ts";
import { Over, turn } from "../fow/play.ts";
import type { Entry, Library } from "../fow/rules.ts";
import type { Facts, Game, Id, Play, Player, Program, Ref, State } from "../fow/types.ts";

export const facts = (front: Parameters<typeof side>[0], back?: Parameters<typeof side>[0]): Facts =>
  back ? { front: side(front), back: side(back) } : { front: side(front) };

export const resonator = (
  name: string, atk: number, def: number, more: Partial<Parameters<typeof side>[0]> = {},
): Facts => facts({ name, types: ["Resonator"], cost: "{1}", atk, def, ...more });

export const chantCard = (name: string, cost: string, more: object = {}): Facts =>
  facts({ name, types: ["Chant"], cost, ...more });

const nothing: Program = { front: [], back: [] };
export const vanilla = (f: Facts): Entry => ({ facts: f, program: nothing });

const stone = (name: string, ...colours: string[]): [string, Entry] => [
  name, { facts: facts({ name, types: ["Magic Stone"] }), program: { front: [will(...colours)], back: [] } },
];

const bolt = (name: string, attribute: string): [string, Entry] => [name, {
  facts: chantCard(name, "{1}", { attributes: [attribute] }),
  program: chant({ targets: [jResonator()], run: (c) => damage(c, target(c), 300) },
    { kind: "keyword", name: "Quickcast" }),
}];

export const BASICS: Library = new Map<string, Entry>([
  stone("Any Stone", "W", "R", "U", "G", "B", "M"),
  ["Plain Ruler", vanilla(facts({ name: "Plain Ruler", types: ["Ruler"] }))],
  ["Small", vanilla(resonator("Small", 300, 300))],
  ["Big", vanilla(resonator("Big", 900, 900))],
  ["Fire Imp", vanilla(resonator("Fire Imp", 200, 400, { attributes: ["R"] }))],
  ["Person", vanilla(resonator("Person", 200, 200, { races: ["Human"] }))],
  bolt("Fire Bolt", "R"),
  bolt("Water Bolt", "U"),
]);

/** Plays at random, from its own numbers and not the game's. */
export function randomGame(library: Library, deck: Deck, seed: number) {
  const match = { library, decks: [deck, deck], seed } as const;
  const g = newGame(match);
  const session = new Session(playGame(g, match));
  let n = seed * 7919 + 1;
  const roll = (below: number) => (n = (n * 48271) % 2147483647) % below;
  while (session.decision) {
    const { options, least, most } = session.decision;
    const all = options.map((_, i) => i).sort(() => roll(2) - 0.5);
    session.answer(all.slice(0, least + roll(most - least + 1)));
    assert.ok(session.answers.length < 20_000, "the game does not end");
  }
  return { match, g, session };
}

/** What starts where. A name can be given with a state, such as rested. */
type Card = string | readonly [string, State];
export interface Start {
  readonly field?: readonly Card[];
  readonly hand?: readonly string[];
  readonly graveyard?: readonly string[];
  readonly deck?: readonly string[];
  readonly ruler?: string;
  readonly stones?: number;
  readonly life?: number;
  readonly outside?: readonly string[];
}

export class Table {
  readonly g: Game;

  constructor(cards: Iterable<readonly [string, Entry]>, me: Start, foe: Start = {}, first: Player = 0) {
    const library: Library = new Map([...BASICS, ...cards]);
    const starts = [me, foe] as const;
    const placed = starts.map((s) => [
      ...(s.field ?? []).map((c) => (typeof c === "string" ? [c, "field", {}] : [c[0], "field", c[1]])),
      ...(s.hand ?? []).map((c) => [c, "hand", {}]),
      ...(s.graveyard ?? []).map((c) => [c, "graveyard", {}]),
    ]) as [string, "field" | "hand" | "graveyard", State][][];
    const decks = starts.map((s, p) => ({
      rulers: [s.ruler ?? "Plain Ruler"],
      main: [...(s.deck ?? Array(10).fill("Small")), ...placed[p]!.map(([name]) => name)],
      stones: Array(10).fill("Any Stone"),
      outside: s.outside ?? [],
    })) as [never, never];
    this.g = newGame({ library, decks, seed: 1, arranged: { first } });
    this.do(this.g.do({ type: "setup", decks, shuffle: false }));
    for (const p of [0, 1] as const) {
      const start = starts[p]!;
      for (const [name, to, state] of placed[p]!) {
        const id = this.g.zone("deck", p).findLast((i) => this.g.known(i).card === name)!;
        this.do(this.g.do({ type: "move", id, to, as: p, ...(to === "field" ? { state } : {}) }));
      }
      for (let i = 0; i < (start.stones ?? 0); i++) {
        this.do(this.g.do({ type: "move", id: this.g.zone("stone deck", p).at(-1)!, to: "stones" }));
      }
      const change = (start.life ?? 4000) - 4000;
      if (change) this.do(this.g.do({ type: "life", player: p, change }));
    }
    this.g.takeFired();
  }

  do(play: Play<unknown>, ...choices: string[]): void {
    run(play, choices);
  }

  /** Plays whole turns, making these choices when they come up. */
  turns(count: number, ...choices: string[]): this {
    const g = this.g;
    run((function* () {
      try {
        for (let i = 0; i < count; i++) yield* turn(g);
      } catch (error) {
        if (!(error instanceof Over)) throw error;
      }
    })(), choices);
    return this;
  }

  find(name: string, zone: "field" | "hand" | "graveyard" | "removed" | "ruler" | "deck" | "items" | "outside" = "field"): Id {
    const id = this.g.all(zone).find((i) => this.g.face(i).name === name);
    assert.ok(id !== undefined, `${name} is not in ${zone}: ${this.names(zone)}`);
    return id;
  }

  names(zone: "field" | "hand" | "graveyard" | "removed" | "ruler" | "deck" | "items" | "outside", player?: Player): string[] {
    const ids = player === undefined ? this.g.all(zone)
      : zone === "field" ? this.g.all(zone).filter((i) => this.g.thing(i)!.controller === player)
      : this.g.zone(zone, player);
    return ids.map((i) => this.g.face(i).name);
  }

  size(name: string): [number | null, number | null] {
    const { atk, def } = this.g.face(this.find(name));
    return [atk, def];
  }

  damageOn(name: string): number {
    return this.g.thing(this.find(name))!.state.damage ?? 0;
  }

  /** Damage from a card, outside any turn. */
  hit(source: string, to: Ref, amount: number): void {
    this.do(this.g.do({ type: "damage", source: this.find(source), target: to, amount }));
  }
}

/**
 * Answers each decision with the next choice if it is on offer there. Otherwise
 * it passes, declines or takes the first option. A choice is "label", "kind" or
 * "kind:label", and several at once are joined with "+". All must get used.
 */
function run(play: Play<unknown>, choices: readonly string[]): void {
  const left = [...choices];
  const session = new Session(play);
  const seen: string[] = [];
  while (session.decision) {
    const d: Decision = session.decision;
    seen.push(`${d.player} ${d.kind}: ${d.options.map((o) => o.label).join(" | ")}`);
    const wanted = left[0]?.split("+").map((w) => match(d, w));
    if (wanted && wanted.every((i) => i >= 0)) {
      left.shift();
      session.answer(wanted);
    } else if (d.kind === "may") session.answer([1]);
    else session.answer(d.options.slice(0, d.least).map((_, i) => i));
  }
  assert.deepEqual(left, [], `these choices never came up; the decisions were\n${seen.join("\n")}`);
}

const match = (d: Decision, wanted: string): number =>
  d.options.findIndex((o) =>
    [o.label, o.kind, `${o.kind}:${o.label}`, `${d.player} ${o.label}`, `${d.player} ${o.kind}`]
      .includes(wanted));
