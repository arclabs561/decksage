// The Force of Will computer players, on made-up cards.

import assert from "node:assert/strict";
import { test } from "node:test";
import { rules } from "../ai/fow-rules.ts";
import { deal } from "../ai/fow.ts";
import { pair, random, roller, score } from "../ai/player.ts";
import type { Deck } from "../fow/game.ts";
import type { Id, Player } from "../fow/types.ts";
import { BASICS } from "./table.ts";

const deck = (...main: string[]): Deck => ({
  rulers: ["Plain Ruler"], main: main.flatMap((name) => Array<string>(10).fill(name)),
  stones: Array<string>(10).fill("Any Stone"),
});
const MINE = deck("Small", "Big", "Fire Imp", "Fire Bolt");
const THEIRS = deck("Small", "Person", "Big", "Water Bolt");

test("dealing again keeps what a Force of Will player sees, wherever the hidden cards were", () => {
  let moved = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const d = deal(BASICS, [MINE, THEIRS], seed);
    const players = [0, 1].map((p) => rules(BASICS)(p as Player, roller(seed + p)));
    for (let n = 0; d.session.decision && (n < 25 || d.session.decision.player !== 0); n++) {
      const { decision } = d.session;
      d.session.answer(players[decision.player]!({
        decision, view: d.view(decision.player), imagine: () => assert.fail("rules do not look ahead"),
      }));
    }
    const names = (world: typeof d, ids: readonly Id[]) =>
      ids.map((id) => world.g.rulebook.base({ ...world.g.thing(id)!, zone: "hand" }).name);
    const hidden = (world: typeof d) => [...world.g.zone("hand", 1), ...world.g.zone("deck", 1)];
    const world = d.imagine(0, roller(seed));
    assert.deepEqual(world.view(0), d.view(0));
    if (String(names(world, hidden(world))) !== String(names(d, hidden(d)))) moved++;
    const elsewhere = d.imagine(0, roller(seed + 100)).imagine(0, roller(seed));
    assert.deepEqual(names(elsewhere, hidden(elsewhere)), names(world, hidden(world)));
  }
  assert.ok(moved > 3);
});

test("the Force of Will rule player beats random choices", () => {
  const results = Array.from({ length: 20 }, (_, seed) =>
    pair((s) => deal(BASICS, [MINE, MINE], s), rules(BASICS), random(), seed + 1));
  const better = score(results);
  assert.ok(better.low > 0.6, `${better.rate}`);
});
