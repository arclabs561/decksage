// Joining Force of Will programs to card facts. The last tests need the private
// card list: DECKSAGE_FOW_CARDS names it, as it does for the Python player.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { card } from "../fow/effects.ts";
import { newGame } from "../fow/game.ts";
import type { Programs, Row } from "../fow/library.ts";
import { OURS, fingerprint, join, rowsOf } from "../fow/library.ts";
import { randomGame } from "./table.ts";

const row = (id: string, name: string, abilities: string[] = [], more: Partial<Row> = {}): Row => ({
  id, name, type: ["Resonator"], race: [], colour: ["W"], cost: "{W}{1}", ATK: "500", DEF: "400", abilities, ...more,
});
const ruler = { type: ["Ruler"], cost: "", ATK: "", DEF: "" };
const special = { type: ["Special Magic Stone"], cost: "", ATK: "", DEF: "" };

const drawer = row("A-1", "Drawer", ["Draw a card."]);
const front = row("A-2", "Ruler", ["Judge."], ruler);
const back = row("A-2J", "Ruler, Awake", ["Win."], { type: ["J-Ruler"], cost: "" });
const programs: Programs = {
  programs: { Drawer: card(), Changed: card(), Gone: card(), "Ruler / Ruler, Awake": card() },
  writtenFor: {
    Drawer: fingerprint(drawer), Changed: fingerprint(drawer), Gone: fingerprint(drawer),
    "Ruler / Ruler, Awake": fingerprint(front, back),
  },
};
const playable = (...rows: Row[]) => [...join(rows, programs).library].filter(([, e]) => e.program).map(([name]) => name);

test("only cards whose program was written for today's text can be played", () => {
  const { review } = join([drawer, row("A-3", "Changed", ["Draw two cards."]), front, back], programs);
  assert.deepEqual(review, ["Changed", "Gone"]);
  assert.deepEqual(playable(drawer, row("A-3", "Changed", ["Draw two cards."]), front, back), ["Drawer", "Ruler / Ruler, Awake"]);
  assert.deepEqual(playable(front, { ...back, abilities: ["Lose."] }), []);
});

test("a later printing with other text takes over, and a Paradoxical reprint is another card", () => {
  assert.deepEqual(playable(drawer, row("B-1", "Drawer", ["Draw a card, then discard one."])), []);
  assert.deepEqual(playable(row("B-1", "Drawer", ["Draw a card, then discard one."]), drawer), ["Drawer"]);
  const again = row("C-1", "Drawer", ["Draw nine cards."], { type: ["Paradoxical", "Resonator"] });
  assert.deepEqual(playable(drawer, again), ["Drawer"]);
});

test("a resonator with only keywords needs no program, and one with anything else does", () => {
  const { library } = join([
    row("D-1", "Plain"), row("D-2", "Bird", ["[Flying] [Swiftness]", "[Pierce] (Its damage goes through.)"]),
    row("D-3", "Shy", ["[Barrier] (Chant)"]), row("D-4", "Wordy", ["[Flying]", "Draw a card."]),
    row("D-5", "Odd", ["[Flying] (Chant)"]), row("D-6", "Quiet Chant", [], { type: ["Chant"] }),
    row("D-7", "Gap", [], { cost: "" }), row("D-8", "Old Archer", ["[Target Attack]"]),
  ]);
  assert.deepEqual(["Plain", "Bird", "Shy", "Wordy", "Odd", "Quiet Chant", "Gap", "Old Archer"].map((n) => library.get(n)!.program?.front),
    [[], ["Flying", "Swiftness", "Pierce"].map((name) => ({ kind: "keyword", name })), undefined, undefined, undefined, undefined, undefined,
      [{ kind: "keyword", name: "Precision" }]]);
});

test("a stone that only produces will is played, whatever else its type line says", () => {
  const { library } = join([
    row("E-1", "Fire Magic Stone", ["Produce {W}."], { ...special, type: ["Basic Magic Stone"] }),
    row("E-2", "Two", ["This card has the wind magic stone type and the fire magic stone type.", "{Rest}: Produce {G} or {R}."], special),
    row("E-3", "Busy", ["{Rest}: Produce {G}.", "{Rest}, {G}: Draw a card."], special),
    row("E-4", "Grey", ["{Rest}: Produce {1}."], special),
  ]);
  assert.deepEqual(["Fire Magic Stone", "Two", "Busy", "Grey"].map((n) => library.get(n)!.program?.front),
    [[{ kind: "will", colours: ["R"] }], [{ kind: "will", colours: ["G", "R"] }], undefined, undefined]);
});

test("facts are read as printed, and a cost the rules do not know leaves the card out", () => {
  const { library } = join([row("F-1", "One"), row("F-2", "Strange", [], { cost: "{Q}" })]);
  const { name, cost, atk, def } = library.get("One")!.facts.front;
  assert.deepEqual({ name, cost, atk, def }, { name: "One", cost: { colours: ["W"], generic: 1, x: 0 }, atk: 500, def: 400 });
  assert.equal(library.has("Strange"), false);
});

const path = process.env["DECKSAGE_FOW_CARDS"];
const skip = !(path && existsSync(path)) && "no card list";
test("our programs fit the real cards, and games with them end", { skip }, () => {
  const { library, review } = join(rowsOf(JSON.parse(readFileSync(path!, "utf8"))));
  assert.deepEqual(review, []);
  const names = [...library].filter(([, e]) => e.program).map(([name]) => name);
  const type = (name: string) => library.get(name)!.facts.front.types.join();
  const rulers = names.filter((n) => type(n) === "Ruler");
  const stones = names.filter((n) => type(n) === "Basic Magic Stone");
  const own = Object.keys(OURS.programs).filter((n) => !rulers.includes(n));
  const others = names.filter((n) => type(n) === "Resonator" && !own.includes(n));
  assert.ok(others.length > 50);
  for (let seed = 1; seed <= 8; seed++) {
    const main = [...own, ...Array.from({ length: 40 - own.length }, (_, i) => others[(seed * 13 + i * 7) % others.length]!)];
    const deck = { rulers: [rulers[seed % rulers.length]!], main, stones: [...stones, ...stones] };
    assert.ok(randomGame(library, deck, seed).session.result);
  }
  assert.throws(() => newGame({ library, decks: [{ rulers, main: ["Aesop, the Prince's Tutor"], stones }, { rulers, main: [], stones }], seed: 1 }), /Aesop/);
});
