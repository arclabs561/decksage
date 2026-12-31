// What both players know of each other's hidden cards, because they saw them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { roller, run } from "../ai/player.ts";
import type { Maker } from "../ai/player.ts";
import { rules } from "../ai/ygo-rules.ts";
import { deal } from "../ai/ygo.ts";
import type { Duel } from "../ai/ygo.ts";
import { newGame, observe } from "../ygo/game.ts";
import type { Outcome } from "../ygo/game.ts";
import { printed } from "../ygo/rules.ts";
import type { Event, Game, Id } from "../ygo/types.ts";
import { DECK, LIBRARY } from "./ygo-table.ts";

/** A game with these cards of player 0's in the deck, the first on top. */
function start(...cards: string[]): Game {
  const decks = [{ main: cards.toReversed(), extra: [] }, { main: ["Wall"], extra: [] }] as const;
  const match = { library: LIBRARY, decks, seed: 1, arranged: { first: 0 as const } };
  const g = newGame(match);
  happen(g, { type: "setup", decks, shuffle: false });
  return g;
}
/** Makes it happen, and returns the id a card that moved has now. */
function happen(g: Game, e: Event): Id {
  const step = g.do(e).next();
  assert.ok(step.done, "nobody should be asked anything");
  return step.value.flatMap((x) => (x.type === "move" ? [x.now!] : []))[0]!;
}
const top = (g: Game): Id => g.zone("deck", 0).at(-1)!;
const known = (g: Game): string[] => g.table.shown.map((s) => s.name);
const search = (g: Game): Id => happen(g, { type: "move", id: top(g), to: "hand" });
const draw = (g: Game): Id => happen(g, { type: "draw", player: 0 });
const set = (g: Game, id: Id): Id => happen(g, { type: "summon", id, how: "set", as: 0, pos: "defence" });
const summon = (g: Game, id: Id): Id => happen(g, { type: "summon", id, how: "normal", as: 0, pos: "attack" });

test("a card taken from the deck is known, and one that is drawn is not", () => {
  const g = start("Small", "Middle");
  search(g);
  draw(g);
  assert.deepEqual(known(g), ["Small"]);
  const { opponent, me } = observe(g, 1) as Record<string, { shown: { name: string }[] }>;
  assert.deepEqual(opponent!.shown.map((s) => s.name), ["Small"]);
  assert.deepEqual(me!.shown, []);
});

test("a card is known until one with its name turns up, whichever copy that was", () => {
  for (const which of [0, 1]) {
    const g = start("Small", "Small");
    const copies = [draw(g), search(g)];
    summon(g, copies[which]!);
    assert.deepEqual(known(g), [], `copy ${which}`);
  }
});

test("setting a card face-down gives nothing away, whichever card it was", () => {
  for (const which of [0, 1]) {
    const g = start("Middle", "Small");
    const cards = [draw(g), search(g)];
    const before = g.table.shown;
    set(g, cards[which]!);
    assert.deepEqual(g.table.shown, before, `card ${which}`);
  }
});

test("a card that was face-down before the search is not taken for the one searched for", () => {
  const g = start("Small", "Small");
  const old = set(g, draw(g));
  search(g);
  happen(g, { type: "flip", id: old, pos: "attack" });
  assert.deepEqual(known(g), ["Small"]);
});

test("a hidden card that goes back to the deck could have been the known one", () => {
  const g = start("Middle", "Small");
  const drawn = draw(g);
  search(g);
  happen(g, { type: "move", id: drawn, to: "deck" });
  assert.deepEqual(known(g), []);
});

test("a monster turned face-down is still known, there and back in the hand, until it is seen again", () => {
  const g = start("Small", "Middle");
  const id = summon(g, draw(g));
  assert.deepEqual(known(g), []);
  happen(g, { type: "turn down", id });
  assert.deepEqual(g.table.shown.map((s) => [s.name, s.id]), [["Small", id]]);
  happen(g, { type: "flip", id, pos: "attack" });
  assert.deepEqual(known(g), []);
  happen(g, { type: "turn down", id });
  const back = happen(g, { type: "move", id, to: "hand" });
  assert.deepEqual(g.table.shown.map((s) => [s.name, s.id]), [["Small", undefined]]);
  summon(g, back);
  assert.deepEqual(known(g), []);
});

/** Whether every known card really is somewhere it is said it could be, no card being used twice. */
function holds(g: Game): boolean {
  const used = new Set<Id>();
  const name = (id: Id) => printed(g, id).name;
  return [...g.table.shown].sort((a, b) => Number(b.id !== undefined) - Number(a.id !== undefined) || b.at - a.at).every((s) => {
    const down = (["monster", "spell"] as const).flatMap((z) => g.all(z))
      .filter((id) => g.thing(id)!.controller === s.player && g.thing(id)!.state.down);
    const places = s.id !== undefined ? down.filter((id) => id === s.id)
      : [...down.filter((id) => g.thing(id)!.since > s.at), ...g.zone("hand", s.player)];
    const at = places.find((id) => !used.has(id) && name(id) === s.name);
    if (at !== undefined) used.add(at);
    return at !== undefined;
  });
}

test("what is known is always true, and imagined games agree with it", () => {
  let checked = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const table: Duel = deal(LIBRARY, [DECK, DECK], seed);
    const careful: Maker<Outcome> = (seat, roll) => {
      const quick = rules(LIBRARY)(seat, roll);
      return (asked) => {
        assert.ok(holds(table.g), `seed ${seed}`);
        const theirs = table.g.table.shown.filter((s) => s.player !== seat);
        if (theirs.length && checked < 400) {
          checked++;
          const world = table.imagine(seat, roller(checked));
          assert.ok(holds(world.g), `seed ${seed}, imagined`);
        }
        return quick(asked);
      };
    };
    run(table, [careful, careful], seed);
  }
  assert.ok(checked > 20, `${checked}`);
});
