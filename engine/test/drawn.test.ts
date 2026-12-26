// The ten cards drawn at random, each doing everything it says.

import assert from "node:assert/strict";
import { test } from "node:test";
import { CARDS } from "./drawn-cards.ts";
import { Table } from "./table.ts";

test("Alvarez raises your Vampires, and leaves to bring one back", () => {
  const t = new Table(CARDS,
    { field: ["Alvarez, the Demon Castle", "Bat", "Small"], graveyard: ["Bat", "Small"], stones: 1 },
    { field: ["Bat"], graveyard: ["Bat"] });
  const sizes = () => t.g.all("field").map((id) => t.g.face(id)).filter((f) => f.name === "Bat")
    .map((f) => f.atk);
  assert.deepEqual(sizes(), [300, 100]);
  t.turns(1, "activate");
  assert.deepEqual(sizes(), [100, 100]);
  assert.deepEqual(t.names("hand", 0), ["Bat"]);
  assert.deepEqual(t.names("graveyard", 0), ["Small", "Alvarez, the Demon Castle"]);
});

test("Alvarez cannot be played off with no Vampire to bring back, or no will", () => {
  const offer = (graveyard: string[], stones: number) => () => new Table(CARDS,
    { field: ["Alvarez, the Demon Castle"], graveyard, stones }).turns(1, "activate");
  assert.throws(offer(["Small"], 1), /never came up/);
  assert.throws(offer(["Bat"], 0), /never came up/);
});

test("Summoning finds one Fairy Tale resonator, or up to two with the right ruler", () => {
  const start = (ruler: string) => new Table(CARDS, {
    ruler, hand: ["Summoning from the Fairy Tale World"], stones: 1,
    deck: ["Small", "Tale", "Big", "Other Tale", "Bat"],
  });
  const one = start("Plain Ruler").turns(1, "play", "Other Tale");
  assert.deepEqual(one.names("hand", 0), ["Other Tale"]);
  assert.deepEqual(one.names("deck", 0).sort(), ["Bat", "Big", "Small", "Tale"]);
  assert.throws(() => start("Plain Ruler").turns(1, "play", "Tale+Other Tale"), /choose 0 to 1/);
  assert.throws(() => start("Plain Ruler").turns(1, "play", "Big"), /never came up/);
  const two = start("Millium").turns(1, "play", "Tale+Other Tale");
  assert.deepEqual(two.names("hand", 0), ["Tale", "Other Tale"]);
  const none = start("Millium").turns(1, "play");
  assert.deepEqual(none.names("hand", 0), []);
});
