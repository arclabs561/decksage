// A duel set up by hand, and a way to play it by naming choices. Every number
// here is made up: the real cards' facts stay in the private database.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Decision } from "../core/core.ts";
import { Session } from "../core/core.ts";
import { design } from "../ygo/cards/design.ts";
import { newGame, playGame } from "../ygo/game.ts";
import { Over, turn } from "../ygo/play.ts";
import type { Entry, Library } from "../ygo/rules.ts";
import type { Facts, Game, Id, Play, Player, Setup, State, Zone } from "../ygo/types.ts";

const BLANK = { attribute: null, race: null, level: null, atk: null, def: null };
export const monster = (
  name: string, level: number, atk: number, def: number, ...kinds: string[]
): Facts => ({ ...BLANK, name, level, atk, def, attribute: "DARK", race: "Fiend", kinds: ["Monster", ...kinds] });
export const spell = (name: string, ...kinds: string[]): Facts =>
  ({ ...BLANK, name, kinds: ["Spell", ...(kinds.length ? kinds : ["Normal"])] });
export const trap = (name: string, ...kinds: string[]): Facts =>
  ({ ...BLANK, name, kinds: ["Trap", ...(kinds.length ? kinds : ["Normal"])] });

const FACTS: readonly Facts[] = [
  monster("Jinzo", 6, 2500, 1400, "Effect"),
  monster("Man-Eater Bug", 2, 500, 700, "Effect", "Flip"),
  monster("Sangan", 3, 900, 700, "Effect"),
  monster("Kuriboh", 1, 200, 300, "Effect"),
  trap("Skill Drain", "Continuous"),
  trap("Solemn Judgment", "Counter"),
  trap("Call of the Haunted", "Continuous"),
  spell("Snatch Steal", "Equip"),
  spell("Swords of Revealing Light"),
  spell("Mystical Space Typhoon", "Quick-Play"),
];
const vanilla = (f: Facts): Entry => ({ facts: f, program: [] });

export const LIBRARY: Library = new Map<string, Entry>([
  ...FACTS.map((f): [string, Entry] =>
    [f.name, { facts: f, program: design[f.name as keyof typeof design] }]),
  ["Small", vanilla(monster("Small", 4, 1000, 1000, "Normal"))],
  ["Middle", vanilla(monster("Middle", 4, 1800, 1000, "Normal"))],
  ["Wall", vanilla(monster("Wall", 4, 100, 2000, "Normal"))],
  ["Huge", vanilla(monster("Huge", 7, 3000, 2500, "Normal"))],
]);

/** Plays at random, from its own numbers and not the game's. */
export function randomGame(library: Library, deck: Setup, seed: number) {
  const match = { library, decks: [deck, deck], seed } as const;
  const g = newGame(match);
  const silent = watch(g);
  const session = new Session(playGame(g, match));
  let n = seed * 7919 + 1;
  const roll = (below: number) => (n = (n * 48271) % 2147483647) % below;
  while (session.decision) {
    const { options, least, most } = session.decision;
    const all = options.map((_, i) => ({ i, by: roll(1 << 20) })).sort((a, b) => a.by - b.by);
    session.answer(all.slice(0, least + roll(most - least + 1)).map(({ i }) => i));
    assert.ok(session.answers.length < 20_000, "the game does not end");
  }
  assert.deepEqual([...silent], []);
  return { match, g, session };
}

/** It may destroy a card, so it does not say that it will. */
const MIGHT = ["Ryko, Lightsworn Hunter"];

/**
 * Names cards whose activated effect destroyed something on the field, summoned, or
 * took a card from a deck or graveyard without saying so beforehand, which cards like
 * Stardust Dragon and Ash Blossom rely on.
 */
function watch(g: Game): Set<string> {
  const silent = new Set<string>();
  const { do: does } = g;
  g.do = function* (...events) {
    const { cause } = g.table;
    const top = g.all("chain").at(-1);
    const item = cause && top !== undefined ? g.thing(top)!.state.item! : null;
    const chain = g.all("chain").map((id) => g.thing(id)!.state.item!);
    // Neither a monster whose summon was negated nor a card whose activation was is on the field.
    const absent = [...(g.table.attempt?.ids ?? []), ...chain.filter((link) => link.refused).map((link) => link.source)];
    const done = yield* does.apply(g, events);
    if (!item || item.source !== cause!.id) return done;
    const name = g.known(item.source).card;
    if (done.some((e) => e.type === "summon") && !item.effect.summons) silent.add(`${name} summoned`);
    const gone = done.some((e) => e.type === "move" && e.how === "destroy" && (e.from === "monster" || e.from === "spell") &&
      !absent.includes(e.id));
    if (gone && !item.effect.destroys && !MIGHT.includes(name)) silent.add(`${name} destroyed`);
    for (const e of done) {
      if (e.type !== "move" || (e.from !== "deck" && e.from !== "grave")) continue;
      // This one banishes itself in place of another card's destruction.
      if (g.known(e.id).card === "Phantasm Spiral Assault") continue;
      const counts = e.from === "deck"
        ? ["hand", "monster", "grave"].includes(e.to)
        : ["hand", "deck", "extra", "banished", "monster"].includes(e.to);
      if (counts && !item.effect.takes?.includes(e.from)) silent.add(`${name} took from the ${e.from}`);
    }
    return done;
  };
  return silent;
}

export const DECK: Setup = {
  main: [...LIBRARY.keys()].flatMap((name) => [name, name, name]).slice(0, 42),
  extra: [],
};

/** A test of many random duels. In files of their own, so that they run side by side. */
export function randomDuels(from: number, to: number, library = LIBRARY, deck = DECK): void {
  test(`random duels ${from} to ${to} end, repeat exactly, and replay from their answers`, () => {
    const reasons = new Set<string>();
    for (let seed = from; seed <= to; seed++) {
      const { match, session } = randomGame(library, deck, seed);
      reasons.add(session.result!.reason);
      if (seed % 20) continue;
      assert.deepEqual(randomGame(library, deck, seed).session.answers, session.answers);
      const again = new Session(playGame(newGame(match), match), session.answers);
      assert.deepEqual(again.result, session.result);
    }
    assert.ok(reasons.has("no life left"));
  });
}

/** What starts where. A name can be given with a state, such as face-down. */
export type Card = string | readonly [string, State];
export interface Start {
  readonly monster?: readonly Card[];
  readonly spell?: readonly Card[];
  readonly hand?: readonly string[];
  readonly grave?: readonly string[];
  readonly deck?: readonly string[];
  readonly extra?: readonly string[];
  readonly life?: number;
}

export const set = (name: string): Card => [name, { down: true, pos: "defence" }];
export const guard = (name: string): Card => [name, { pos: "defence" }];

export class Table {
  readonly g: Game;
  readonly silent: Set<string>;

  constructor(me: Start, foe: Start = {}, cards: Iterable<readonly [string, Entry]> = []) {
    const starts = [me, foe] as const;
    const zones = ["monster", "spell", "hand", "grave"] as const;
    const placed = starts.map((s) => zones.flatMap((zone) => (s[zone] ?? []).map((c) => {
      const [name, state] = typeof c === "string" ? [c, {}] : c;
      const full = { pos: "attack", live: zone === "spell" && !state.down, ...state };
      return { name, zone, state: zone === "monster" || zone === "spell" ? (full as State) : {} };
    })));
    const decks = starts.map((s, p) => ({
      main: [...(s.deck ?? Array(10).fill("Small")), ...placed[p]!.map((c) => c.name)], extra: s.extra ?? [],
    })) as [never, never];
    this.g = newGame({ library: new Map([...LIBRARY, ...cards]), decks, seed: 1, arranged: { first: 0 } });
    const g = this.g;
    const start = placed;
    run((function* () {
      yield* g.do({ type: "setup", decks, shuffle: false });
      // Two turns have passed, so cards that were set can be used.
      yield* g.do({ type: "turn" }, { type: "turn" });
      for (const p of [0, 1] as const) {
        for (const { name, zone, state } of start[p]!) {
          const id = g.zone("deck", p).findLast((i) => g.known(i).card === name)!;
          yield* g.do({ type: "move", id, to: zone, as: p, state: { ...("pos" in state ? { arrived: 0 } : {}), ...state } });
        }
        yield* g.do({ type: "life", player: p, change: (starts[p]!.life ?? 8000) - 8000 });
      }
      yield* g.do({ type: "forget" });
    })(), []);
    g.takeFired();
    this.silent = watch(g);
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
    assert.deepEqual([...this.silent], []);
    return this;
  }

  names(zone: Zone, player: Player): string[] {
    return this.g.all(zone).filter((i) => this.g.thing(i)!.controller === player)
      .map((i) => this.g.face(i).name);
  }

  find(name: string, zone: Zone): Id {
    const id = this.g.all(zone).find((i) => this.g.known(i).card === name);
    assert.ok(id !== undefined, `${name} is not in ${zone}`);
    return id;
  }

  get life(): readonly [number, number] {
    return this.g.table.life;
  }
}

/**
 * Answers each decision with the next choice if it is on offer there. Otherwise
 * it passes, declines, ends the phase or takes the first option. A choice is
 * "label", "kind" or "kind:label", with the player in front if it matters. All
 * must get used.
 */
function run(play: Play<unknown>, choices: readonly string[]): void {
  const left = [...choices];
  const session = new Session(play);
  const seen: string[] = [];
  while (session.decision) {
    const d: Decision = session.decision;
    seen.push(`${d.player} ${d.kind}: ${d.options.map((o) => `${o.kind}:${o.label}`).join(" | ")}`);
    const wanted = left[0] === undefined ? -1 : match(d, left[0]);
    const idle = d.options.findIndex((o) => ["pass", "no", "end"].includes(o.kind));
    if (wanted >= 0) {
      left.shift();
      // If more are needed, the first of the others make up the number.
      const rest = d.options.map((_, i) => i).filter((i) => i !== wanted);
      session.answer([wanted, ...rest.slice(0, d.least - 1)]);
    } else if (idle >= 0) session.answer([idle]);
    else session.answer(d.options.slice(0, d.least).map((_, i) => i));
  }
  assert.deepEqual(left, [], `these choices never came up; the decisions were\n${seen.join("\n")}`);
}

const match = (d: Decision, wanted: string): number =>
  d.options.findIndex((o) =>
    [o.label, o.kind, `${o.kind}:${o.label}`].flatMap((w) => [w, `${d.player} ${w}`]).includes(wanted));
