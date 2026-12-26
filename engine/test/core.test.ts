// What makes the North Star checkable: the core and the rulebook name no card,
// and cards reach the game only through the shared effects.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { Session } from "../core/core.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the core imports nothing and uses no word of any game", () => {
  const core = read("core/core.ts");
  assert.doesNotMatch(core, /^import/m);
  assert.doesNotMatch(core, /resonator|ruler|stone|chase|graveyard|damage|draw|battle|\blife\b|\bfield\b|monster|spell|\btrap|summon|\bgrave/i);
});

test("card programs import only the shared effects", () => {
  for (const game of ["fow", "ygo"]) {
    for (const file of readdirSync(new URL(`../${game}/cards/`, import.meta.url))) {
      const from = [...read(`${game}/cards/${file}`).matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
      assert.deepEqual([...new Set(from)], ["../effects.ts"], file);
    }
  }
});

test("an answer that is not on offer is refused and changes nothing", () => {
  const session = new Session((function* () {
    const options = ["a", "b", "c"].map((label) => ({ kind: "k", label, data: {} }));
    return yield { player: 0, kind: "pick", options, least: 1, most: 2 };
  })());
  for (const bad of [[], [3], [-1], [0.5], [1, 1], [0, 1, 2]]) {
    assert.throws(() => session.answer(bad), /choose|not a choice/);
  }
  session.answer([2, 0]);
  assert.deepEqual([session.result, session.answers], [[2, 0], [[2, 0]]]);
});
