// Joining programs to card facts. The last test needs the private card database:
// DECKSAGE_YGO_FACTS names its yugioh_facts.json.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { newGame } from "../ygo/game.ts";
import type { Programs, Row } from "../ygo/library.ts";
import { OURS, fingerprint, join } from "../ygo/library.ts";
import { named } from "../ygo/effects.ts";
import { isExtra } from "../ygo/rules.ts";
import type { Setup } from "../ygo/types.ts";
import { monster, randomGame, spell } from "./ygo-table.ts";

const written = "Draw a card.";
const programs: Programs = {
  programs: { Drawer: [], Changed: [], Half: [], Gone: [] },
  writtenFor: Object.fromEntries(["Drawer", "Changed", "Half", "Gone"].map((n) => [n, fingerprint(written)])),
  unfinished: { Half: "Fusion Summon" },
};
const rows: Row[] = [
  { ...spell("Drawer"), text: "Draw  a card.\n" },
  { ...spell("Changed"), text: "Draw two cards." },
  { ...spell("Half"), text: written },
  { ...spell("Unwritten"), text: written },
  { ...monster("Plain", 4, 1000, 1000, "Normal"), text: "It likes cards." },
  { ...monster("Scales", 4, 1000, 1000, "Normal", "Pendulum"), text: "It likes scales." },
];

test("only cards whose program was written for today's text can be played", () => {
  const { library, review } = join(rows, programs);
  assert.deepEqual([...library].filter(([, e]) => e.program).map(([name]) => name), ["Drawer", "Plain"]);
  assert.deepEqual(review, ["Changed", "Gone"]);
  const deck: Setup = { main: ["Drawer", "Plain", "Changed", "Half", "Unwritten", "Scales"], extra: [] };
  assert.throws(() => newGame({ library, decks: [deck, deck], seed: 1 }), /Changed; Half; Scales; Unwritten/);
});

test("a card knows the names its text mentions", () => {
  const { library } = join([{ ...spell("Guide"), text: 'Add 1 "Some Temple" or "Some Tomb" to your hand.' }]);
  assert.deepEqual(library.get("Guide")!.facts.mentions, ["Some Temple", "Some Tomb"]);
});

const path = process.env["DECKSAGE_YGO_FACTS"];
test("our programs fit the real cards, and duels with them end", { skip: !path && "no card database" }, () => {
  const real = JSON.parse(readFileSync(path!, "utf8")) as Row[];
  const { library, review } = join(real);
  assert.deepEqual(review, []);
  const ready = Object.keys(OURS.programs).filter((name) => !(name in OURS.unfinished));
  assert.deepEqual(ready.filter((name) => !library.get(name)?.program), []);
  const plain = [...library].filter(([, e]) => e.program?.length === 0 && !isExtra(e.facts)).map(([name]) => name);
  const main = ready.filter((name) => !isExtra(library.get(name)!.facts));
  const extra = ready.filter((name) => isExtra(library.get(name)!.facts));
  for (let seed = 1; seed <= 40; seed++) {
    const others = Array.from({ length: 60 - main.length }, (_, i) => plain[(seed * 97 + i * 31) % plain.length]!);
    assert.ok(randomGame(library, { main: [...main, ...others], extra }, seed).session.result);
  }
});

test("no two playable scales would allow a Pendulum Summon, which is not built", { skip: !path && "no card database" }, () => {
  const { library } = join(JSON.parse(readFileSync(path!, "utf8")) as Row[]);
  const scales = [...library.values()].flatMap(({ facts, program }) => (program && facts.scale !== undefined ? [facts.scale] : []));
  assert.ok(scales.length > 0);
  assert.ok(Math.max(...scales) - Math.min(...scales) < 2);
});

test("a card belongs to the groups that its text says it always does", () => {
  const row = (name: string, text: string): Row => ({ ...monster(name, 4, 1000, 1000, "Normal"), text });
  const { library } = join([
    row("One", 'Old. (This card is always treated as an "Apple" card.)'),
    row("Three", 'This card is always treated as a "Pear", "Plum", and "Fig" card. "Kiwi" is not in it.'),
    row("None", 'This card\'s name is always treated as "Apple".'),
  ]);
  assert.deepEqual(["One", "Three", "None"].map((n) => library.get(n)!.facts.treatedAs),
    [["Apple"], ["Pear", "Plum", "Fig"], []]);
  assert.ok(named({ ...library.get("Three")!.facts, abilities: [] }, "Plum"));
});
