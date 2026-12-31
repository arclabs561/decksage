// The computer players, on made-up cards. The last test needs the private card
// database: DECKSAGE_YGO_FACTS names its yugioh_facts.json.

import assert from "node:assert/strict";
import { test } from "node:test";
import { Session } from "../core/core.ts";
import type { Decision, Play } from "../core/core.ts";
import { lookahead, named } from "../ai/lookahead.ts";
import type { Judged } from "../ai/lookahead.ts";
import { pair, random, roller, run, score } from "../ai/player.ts";
import type { Maker, Table, Winner } from "../ai/player.ts";
import { DECKS } from "../ai/ygo-decks.ts";
import { board, judged, rules } from "../ai/ygo-rules.ts";
import { deal, loadLibrary } from "../ai/ygo.ts";
import type { Duel } from "../ai/ygo.ts";
import { missing } from "../ygo/game.ts";
import type { Outcome } from "../ygo/game.ts";
import type { Id, Player, Setup } from "../ygo/types.ts";
import { DECK, LIBRARY } from "./ygo-table.ts";

// Different cards in the two decks, so that a mix-up between them would show.
const OTHER: Setup = { main: DECK.main.toReversed(), extra: [] };
const table = (seed: number): Duel => deal(LIBRARY, [DECK, OTHER], seed);

/** A duel some way in, stopped where player 0 has something to decide. */
function midway(seed: number, after: number): Duel {
  const d = table(seed);
  const players = [0, 1].map((p) => rules(LIBRARY)(p as Player, roller(seed + p)));
  for (let n = 0; d.session.decision && (n < after || d.session.decision.player !== 0); n++) {
    const decision = d.session.decision;
    d.session.answer(players[decision.player]!({
      decision, view: d.view(decision.player), imagine: () => assert.fail("rules do not look ahead"),
    }));
  }
  assert.ok(d.session.decision, "the duel ended too soon");
  return d;
}

const names = (d: Duel, ids: readonly Id[]) => ids.map((id) => d.g.rulebook.base({ ...d.g.thing(id)!, state: {} }).name);
const hidden = (d: Duel) => [...d.g.zone("hand", 1), ...d.g.zone("deck", 1)];

test("dealing again changes what a player cannot see, and nothing they can", () => {
  let moved = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const d = midway(seed, 30), world = d.imagine(0, roller(seed));
    assert.deepEqual(world.view(0), d.view(0));
    assert.deepEqual(world.session.decision, d.session.decision);
    assert.deepEqual(names(world, world.g.zone("hand", 0)), names(d, d.g.zone("hand", 0)));
    assert.deepEqual(names(world, hidden(world)).toSorted().length, names(d, hidden(d)).length);
    if (String(names(world, hidden(world))) !== String(names(d, hidden(d)))) moved++;
    for (const id of world.g.all("monster")) {
      assert.ok(world.g.rulebook.base({ ...world.g.thing(id)!, state: {} }).kinds.includes("Monster"));
    }
  }
  assert.ok(moved > 8);
});

test("what is dealt does not depend on where the hidden cards really are", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const d = midway(seed, 30);
    const elsewhere = d.imagine(0, roller(seed + 100));
    const one = d.imagine(0, roller(seed)), two = elsewhere.imagine(0, roller(seed));
    assert.deepEqual(names(two, hidden(two)), names(one, hidden(one)));
    assert.deepEqual(names(two, two.g.zone("deck", 0)), names(one, one.g.zone("deck", 0)));
  }
});

test("a look-ahead player chooses the same whatever the hidden cards are", () => {
  const effort = { worlds: 2, width: 3, turns: 0, margin: 0 };
  for (let seed = 1; seed <= 4; seed++) {
    const d = midway(seed, 20);
    const chosen = (from: Duel) => lookahead(rules(LIBRARY), judged(LIBRARY), effort)(0, roller(seed))({
      decision: from.session.decision!, view: from.view(0), imagine: (roll) => from.imagine(0, roll),
    });
    assert.deepEqual(chosen(d.imagine(0, roller(seed + 100))), chosen(d));
  }
});

test("look-ahead finds the choice that wins when the quick player would not", () => {
  function* coin(): Play<Winner> {
    const options = ["lose", "win"].map((label) => ({ kind: label, label, data: {} }));
    const [at] = yield { player: 0, kind: "main", options, least: 1, most: 1 };
    return { winner: at === 1 ? 0 : 1 };
  }
  const game = (): Table<Winner> => {
    const session = new Session(coin());
    return { session, view: () => ({ turn: 1 }), imagine: () => game() };
  };
  const first: Maker<Winner> = () => () => [0];
  const fair: Judged = { searched: new Set(["main"]), rank: (d: Decision) => d.options.map((_, i) => i), value: () => 0.5 };
  const player = lookahead(first, fair, { worlds: 2, width: 2, turns: 1, margin: 0.1 });
  assert.deepEqual(run(game(), [player, first], 1), { winner: 0 });
});

test("every card is tried when fetching one, however low it ranks, and only then", () => {
  // Six cards, of which only the lowest ranked wins.
  const wins = (kind: string) => {
    function* fetch(): Play<Winner> {
      const options = ["a", "b", "c", "d", "e", "f"].map((label) => ({ kind: "card", label, data: {} }));
      const [at] = yield { player: 0, kind, options, least: 1, most: 1 };
      return { winner: at === 5 ? 0 : 1 };
    }
    const game = (): Table<Winner> => {
      const session = new Session(fetch());
      return { session, view: () => ({ turn: 1 }), imagine: () => game() };
    };
    const first: Maker<Winner> = () => () => [0];
    const sorts: Judged = {
      searched: new Set(["main", "add to hand"]), fetches: judged(LIBRARY).fetches!,
      rank: (d: Decision) => d.options.map((_, i) => i), value: () => 0.5,
    };
    return run(game(), [named("lookahead", first, sorts), first], 1)!.winner === 0;
  };
  assert.equal(wins("add to hand"), true);
  assert.equal(wins("main"), false);
});

test("the rule player beats random players, and random players are even", () => {
  const play = (a: Maker<Outcome>, b: Maker<Outcome>) =>
    score(Array.from({ length: 20 }, (_, seed) => pair((s) => deal(LIBRARY, [DECK, DECK], s), a, b, seed + 1)));
  const better = play(rules(LIBRARY), random());
  assert.ok(better.low > 0.6, `${better.rate}`);
  assert.equal(better.unfinished, 0);
  const even = play(random(), random());
  assert.ok(even.low < 0.5 && even.high > 0.5, `${even.rate}`);
  assert.notEqual(even.points % even.pairs, 0, "the two games of each pair were copies");
});

test("an interval comes from whole pairs, and never closes to nothing", () => {
  const all = score(Array(20).fill({ points: 2, unfinished: 0 }));
  assert.equal(all.rate, 1);
  assert.ok(all.low < 0.95 && all.high === 1);
  const split = score(Array.from({ length: 100 }, (_, i) => ({ points: i % 2 ? 2 : 0, unfinished: 0 })));
  const level = score(Array(100).fill({ points: 1, unfinished: 0 }));
  assert.equal(split.rate, 0.5);
  assert.ok(split.high - split.low > level.high - level.low);
});

test("a view tells what a face-down card of one's own is, and not one of the other player's", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const b = board(midway(seed, 30).view(0));
    for (const c of [...b.opponent.monsters, ...b.opponent.spells]) if (c.down) assert.equal(c.name, "face-down card");
    for (const c of [...b.me.monsters, ...b.me.spells]) assert.notEqual(c.name, "face-down card");
  }
});

const path = process.env["DECKSAGE_YGO_FACTS"];
test("the three decks are legal in size and can be played", { skip: !path && "no card database" }, () => {
  const library = loadLibrary();
  for (const [name, { main, extra }] of Object.entries(DECKS)) {
    assert.equal(main.length, 40, name);
    assert.ok(extra.length <= 15, name);
    const all = [...main, ...extra];
    assert.ok(all.every((card) => all.filter((c) => c === card).length <= 3), name);
  }
  assert.deepEqual(missing(library, Object.values(DECKS)), []);
  // Ids on the board have to be the ones the options use.
  const d = deal(library, [DECKS["sabers"]!, DECKS["lightsworn"]!], 3);
  const ids = new Set(d.g.zone("hand", 0).concat(d.g.zone("hand", 1)));
  assert.ok(board(d.view(d.session.decision!.player)).hand.every((c) => ids.has(c.id)));
});
