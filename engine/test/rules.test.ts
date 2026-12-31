// The rules themselves, on cards that only have keywords.

import assert from "node:assert/strict";
import { test } from "node:test";
import { Session } from "../core/core.ts";
import {
  activate, card, destroy, draw, enter, firstStrike, flying, judgment, pierce, precision, ruler, swiftness,
} from "../fow/effects.ts";
import { parseCost } from "../fow/facts.ts";
import { missing, newGame, observe, playGame } from "../fow/game.ts";
import type { Entry } from "../fow/rules.ts";
import type { Ability, Player } from "../fow/types.ts";
import { BASICS, Table, facts, randomGame, resonator } from "./table.ts";

const made = (name: string, atk: number, def: number, ...abilities: Ability[]): [string, Entry] =>
  [name, { facts: resonator(name, atk, def), program: card(...abilities) }];
const CARDS = [
  made("Flyer", 300, 300, flying), made("Piercer", 500, 500, pierce),
  made("Sniper", 500, 500, precision), made("Fencer", 300, 300, firstStrike),
  made("Runner", 300, 300, swiftness),
  made("Reader", 100, 100, enter({ run: (c) => draw(c, 1) })),
  ["Judge", {
    facts: facts({ name: "Judge", types: ["Ruler"] }, { name: "Judge, Risen", types: ["J-Ruler"], atk: 800, def: 800 }),
    program: ruler([judgment("{1}")]),
  }],
  ["Lamp", {
    facts: facts({ name: "Lamp", types: ["Regalia"], cost: "{1}" }),
    program: card(activate("read", { rest: true }, { run: (c) => draw(c, 1) })),
  }],
] satisfies [string, Entry][];
const RESTED = { rested: true };

test("the first turn draws nothing, and the second does", () => {
  const t = new Table([], {}).turns(1);
  assert.deepEqual([t.names("hand", 0).length, t.names("hand", 1).length], [0, 0]);
  t.turns(1);
  assert.equal(t.names("hand", 1).length, 1);
});

test("a new resonator cannot attack unless it is swift", () => {
  const play = (name: string) => new Table(CARDS, { hand: [name], stones: 1 })
    .turns(1, `play:${name}`, "battle", "attack player").g.table.life[1];
  assert.equal(play("Runner"), 3700);
  assert.throws(() => play("Small"), /never came up/);
});

test("an attack can only be aimed at a rested resonator, except with precision", () => {
  const attack = (by: string, state = {}) =>
    new Table(CARDS, { field: [by] }, { field: [["Small", state]] })
      .turns(1, "battle", "attack resonator").names("graveyard", 1);
  assert.deepEqual(attack("Big", RESTED), ["Small"]);
  assert.deepEqual(attack("Sniper"), ["Small"]);
  assert.throws(() => attack("Big"), /never came up/);
});

test("only a flyer blocks a flyer", () => {
  const block = (by: string) => new Table(CARDS, { field: ["Flyer"] }, { field: [by] })
    .turns(1, "battle", "attack player", "block").names("graveyard").length;
  assert.equal(block("Flyer"), 2);
  assert.throws(() => block("Small"), /never came up/);
});

test("pierce sends the excess through, and first strike hits first", () => {
  const t = new Table(CARDS, { field: ["Piercer"] }, { field: ["Small"] })
    .turns(1, "battle", "attack player", "block");
  assert.deepEqual([t.g.table.life[1], t.names("field")], [3800, ["Piercer"]]);
  const f = new Table(CARDS, { field: ["Fencer"] }, { field: ["Small"] })
    .turns(1, "battle", "attack player", "block");
  assert.deepEqual([f.names("field"), f.g.table.life[1]], [["Fencer"], 4000]);
});

test("when the blocker leaves before damage, the attack goes on", () => {
  const t = new Table(CARDS, { field: ["Big"], hand: ["Fire Bolt"], stones: 1 }, { field: ["Small"] })
    .turns(1, "battle", "attack player", "block", "play:Fire Bolt", "Small");
  assert.equal(t.g.table.life[1], 3100);
});

test("when the attacked resonator leaves, the battle ends", () => {
  const t = new Table(CARDS, { field: ["Big"], hand: ["Fire Bolt"], stones: 1 },
    { field: [["Small", RESTED]] })
    .turns(1, "battle", "attack resonator", "play:Fire Bolt", "Small");
  assert.deepEqual([t.g.table.life[1], t.damageOn("Big")], [4000, 0]);
});

test("a target that has gone is skipped", () => {
  const t = new Table(CARDS, { field: ["Small"], hand: ["Fire Bolt", "Water Bolt"], stones: 2 },
    { field: ["Big"] })
    .turns(1, "play:Fire Bolt", "Small", "play:Water Bolt", "Small");
  // The second bolt resolves first, and is put away before the rules look for the dead.
  assert.deepEqual(t.names("graveyard", 0), ["Water Bolt", "Small", "Fire Bolt"]);
});

test("damage and counters settle the way the rules say", () => {
  const t = new Table(CARDS, { field: ["Big"] });
  const id = t.find("Big");
  t.do(t.g.do({ type: "counters", id, name: "+100/+100", change: 2 }));
  t.do(t.g.do({ type: "counters", id, name: "-100/-100", change: 3 }));
  t.turns(1);
  assert.deepEqual(t.g.thing(id)!.state.counters, { "+100/+100": 0, "-100/-100": 1 });
  assert.deepEqual(t.size("Big"), [800, 800]);
});

test("losing at the same time is a draw, and an empty deck loses", () => {
  const t = new Table([], { life: 100 }, { life: 100 });
  t.do(t.g.do({ type: "life", player: 0, change: -100 }, { type: "life", player: 1, change: -100 }));
  t.turns(1);
  assert.equal(t.g.table.lost.length, 2);
  const empty = new Table([], {}, { deck: [] }).turns(2);
  assert.deepEqual(empty.g.table.lost, [{ player: 1, reason: "no card left to draw" }]);
});

test("an empty deck is only fatal in a player's own draw phase", () => { // [1202.2]
  const t = new Table(CARDS, { hand: ["Reader"], stones: 1, deck: [] }).turns(1, "play:Reader");
  assert.deepEqual(t.g.table.lost, []);
});

test("no magic stone is called after judgment, though one can be before it", () => { // [710.2]
  const t = () => new Table(CARDS, { ruler: "Judge", stones: 1 });
  assert.throws(() => t().turns(1, "judgment", "stone"), /never came up/);
  // Calling one rests the ruler, and only a recovered ruler can do judgment.
  assert.throws(() => t().turns(1, "stone", "judgment"), /never came up/);
  assert.ok(t().turns(3, "judgment", "1 pass", "stone"));
});

test("a ruler keeps its counters and stays rested as it goes to the field and back", () => { // [302.3, 1022.2]
  const t = new Table(CARDS, { ruler: "Judge", stones: 1 });
  t.do(t.g.do({ type: "counters", id: t.find("Judge", "ruler"), name: "limit", change: 2 }));
  t.turns(1, "judgment");
  const risen = t.find("Judge, Risen");
  assert.deepEqual([t.g.thing(risen)!.state.counters, t.g.thing(risen)!.state.rested], [{ limit: 2 }, false]);
  t.do(t.g.do({ type: "rest", id: risen }));
  t.do(destroy({ g: t.g, self: risen, you: 0 }, [risen]));
  const { counters, rested, astral } = t.g.thing(t.find("Judge", "ruler"))!.state;
  assert.deepEqual([counters, rested, astral], [{ limit: 2 }, true, true]);
});

test("a regalia can be rested for its ability on the turn it arrives", () => { // [905.3]
  const t = new Table(CARDS, { hand: ["Lamp"], stones: 1 }).turns(1, "play:Lamp", "activate");
  assert.equal(t.names("hand", 0).length, 1);
});

test("the second player starts with a will coin, which pays for one will of no colour", () => { // [1119]
  const match = { library: new Map([...BASICS, ...CARDS]), decks: [deck, deck], seed: 3 } as const;
  const g = newGame(match);
  const session = new Session(playGame(g, match));
  assert.equal(session.decision!.kind, "mulligan");
  const second = g.table.active === 0 ? 1 : 0;
  assert.deepEqual(g.all("items").map((id) => [g.thing(id)!.controller, g.face(id).name]), [[second, "Will Coin"]]);
  const coin = g.face(g.all("items")[0]!).abilities;
  assert.deepEqual(coin, [{ kind: "will", colours: ["1"] }]);
});

test("costs are read, or refused", () => {
  assert.deepEqual(parseCost("{W}{B}{3}"), { colours: ["B", "W"], generic: 3, x: 0 });
  assert.throws(() => parseCost("{Q}"), /not supported/);
  assert.throws(() => parseCost("two"), /not understood/);
});

test("the last cards of one hand are discarded down to seven", () => {
  const t = new Table([], { hand: Array(9).fill("Small") }).turns(1);
  assert.deepEqual([t.names("hand", 0).length, t.names("graveyard", 0).length], [7, 2]);
});

const deck = { rulers: ["Plain Ruler"], stones: Array(10).fill("Any Stone") as string[],
  main: ["Small", "Big", "Fire Imp", "Person", "Reader", "Flyer", "Fire Bolt", "Runner"]
    .flatMap((n) => Array(5).fill(n) as string[]) };
const library = new Map([...BASICS, ...CARDS]);

test("the seed and the answers are enough to get back to the same place", () => {
  for (let seed = 1; seed <= 10; seed++) {
    const { match, g, session } = randomGame(library, deck, seed);
    const again = newGame(match);
    const half = session.answers.slice(0, session.answers.length >> 1);
    const resumed = new Session(playGame(again, match), half);
    for (const a of session.answers.slice(half.length)) resumed.answer(a);
    assert.deepEqual(resumed.result, session.result);
    assert.deepEqual(observe(again, 0), observe(g, 0));
  }
});

test("no card is lost or made in a random game", () => {
  const zones = ["deck", "stone deck", "hand", "ruler", "field", "stones", "chase", "graveyard", "removed"];
  for (let seed = 1; seed <= 20; seed++) {
    const { g } = randomGame(library, deck, seed);
    for (const player of [0, 1] as Player[]) {
      const cards = zones.flatMap((z) => g.zone(z, player)).filter((id) => g.known(id).card);
      assert.equal(cards.length, 51);
    }
  }
});

test("neither player is shown the other's hand", () => {
  const { g } = randomGame(library, deck, 3);
  const seen = observe(g, 0) as { opponent: { hand: unknown; deck: unknown } };
  assert.deepEqual([typeof seen.opponent.hand, typeof seen.opponent.deck], ["number", "number"]);
});

test("the board can be looked at during every choice, even while a card is being cast", () => {
  let casting = 0;
  for (let seed = 1; seed <= 5; seed++) {
    const { match, session } = randomGame(library, deck, seed);
    const g = newGame(match);
    const again = new Session(playGame(g, match));
    for (const answer of session.answers) {
      if (g.all("chase").some((id) => !g.thing(id)!.state.item)) casting++;
      for (const player of [0, 1] as const) observe(g, player);
      again.answer(answer);
    }
  }
  assert.ok(casting > 0);
});

test("a card with no program is refused by name", () => {
  const untold = new Map([...library, ["Mystery", { facts: facts({ name: "Mystery", types: ["Chant"] }) }]]) as
    Map<string, Entry>;
  const decks = [{ ...deck, main: [...deck.main, "Mystery"] }, deck] as const;
  assert.deepEqual(missing(untold, decks), ["Mystery"]);
  assert.throws(() => newGame({ library: untold, decks, seed: 1 }), /no program for: Mystery/);
});
