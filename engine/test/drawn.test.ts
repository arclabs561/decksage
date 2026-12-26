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
