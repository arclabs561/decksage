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
  programs: { Drawer: [], Changed: [], Gone: [] },
  writtenFor: Object.fromEntries(["Drawer", "Changed", "Gone"].map((n) => [n, fingerprint(written)])),
};
const rows: Row[] = [
  { ...spell("Drawer"), text: "Draw  a card.\n" },
  { ...spell("Changed"), text: "Draw two cards." },
  { ...spell("Unwritten"), text: written },
  { ...monster("Plain", 4, 1000, 1000, "Normal"), text: "It likes cards." },
  { ...monster("Scales", 4, 1000, 1000, "Normal", "Pendulum"), text: "It likes scales." },
  { ...monster("Busy Scales", 4, 1000, 1000, "Normal", "Pendulum"), text: "[ Pendulum Effect ] Draw a card.\n\n[ Monster Effect ] It likes scales." },
  { ...monster("Both", 6, 2000, 1000, "Fusion"), text: '"Plain" + "Scales" + "Plain"\r\n\r\n(This card is always treated as an "Apple" card.)' },
  { ...monster("Extra Words", 6, 2000, 1000, "Fusion"), text: '"Plain" + "Scales"\nMust be Fusion Summoned.' },
  { ...monster("Lost Half", 6, 2000, 1000, "Fusion"), text: '"Plain" + "Nobody"' },
  { ...monster("Any Two", 6, 2000, 1000, "Fusion"), text: "2 Normal Monsters" },
  { ...monster("Half Named", 6, 2000, 1000, "Fusion"), text: '"Plain" + 1 EARTH monster' },
];

test("only cards whose program was written for today's text can be played", () => {
  const { library, review } = join(rows, programs);
  assert.deepEqual([...library].filter(([, e]) => e.program).map(([name]) => name), ["Drawer", "Plain", "Scales", "Both"]);
  assert.deepEqual(review, ["Changed", "Gone"]);
  const deck: Setup = { main: ["Drawer", "Plain", "Changed", "Unwritten", "Scales"], extra: ["Both", "Lost Half"] };
  assert.throws(() => newGame({ library, decks: [deck, deck], seed: 1 }), /for: Changed; Lost Half; Unwritten$/);
});

test("a Fusion Monster knows its materials if it names every one", () => {
  const { library } = join(rows, programs);
  assert.deepEqual(["Both", "Extra Words", "Any Two", "Half Named"].map((n) => library.get(n)!.facts.materials),
    [["Plain", "Scales", "Plain"], ["Plain", "Scales"], undefined, undefined]);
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
  const ready = Object.keys(OURS.programs);
  assert.deepEqual(ready.filter((name) => !library.get(name)?.program), []);
  const plain = [...library].filter(([, e]) => e.program?.length === 0 && !isExtra(e.facts)).map(([name]) => name);
  const main = ready.filter((name) => !isExtra(library.get(name)!.facts));
  const extra = ready.filter((name) => isExtra(library.get(name)!.facts));
  for (let seed = 1; seed <= 40; seed++) {
    const others = Array.from({ length: 60 - main.length }, (_, i) => plain[(seed * 97 + i * 31) % plain.length]!);
    assert.ok(randomGame(library, { main: [...main, ...others], extra }, seed).session.result);
  }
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
