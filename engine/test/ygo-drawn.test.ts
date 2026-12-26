// The ten cards drawn at random. Cards they need but that nobody has programmed
// are stood in for by made-up ones.

import assert from "node:assert/strict";
import { test } from "node:test";
import { drawn } from "../ygo/cards/drawn.ts";
import type { Entry } from "../ygo/rules.ts";
import type { Facts, State } from "../ygo/types.ts";
import type { Start } from "./ygo-table.ts";
import { LIBRARY, Table, monster, randomGame, set, spell, trap } from "./ygo-table.ts";

const FACTS: readonly Facts[] = [
  trap("Xyz Bento"),
  spell("Myutant Blast", "Equip"),
];
const plain = (f: Facts): [string, Entry] => [f.name, { facts: f, program: [] }];
const CARDS = new Map<string, Entry>([
  ...FACTS.map((f): [string, Entry] =>
    [f.name, { facts: f, program: drawn[f.name as keyof typeof drawn] }]),
  plain(monster("Some Xyz", 4, 2000, 1500, "Xyz")),
  plain(monster("Myutant Dark", 8, 2000, 2000)),
  plain(monster("Myutant Dark Too", 8, 2100, 2000)),
  plain({ ...monster("Myutant Light", 8, 2200, 2000), attribute: "LIGHT" }),
  plain(monster("Myutant Small", 4, 500, 500)),
]);
const table = (me: Start, foe: Start = {}): Table => new Table(me, foe, CARDS);
const stateOf = (t: Table, name: string): State => t.g.thing(t.find(name, "monster"))!.state;
const fromExtra: State = { came: { how: "special", from: "extra" } };

test("Xyz Bento puts a beaten monster under an Xyz, and lets it go when the Xyz leaves", () => {
  const t = table({ monster: ["Some Xyz"], spell: [set("Xyz Bento")] }, { monster: ["Small", "Huge"] })
    .turns(1, "battle", "Some Xyz -> Small", "activate:Xyz Bento");
  assert.deepEqual([t.names("material", 1), t.names("grave", 1)], [["Small"], []]);
  t.turns(1, "1 battle", "Huge -> Some Xyz");
  assert.deepEqual([t.names("material", 1), t.names("grave", 1)], [[], ["Small"]]);
});

test("Xyz Bento needs something of theirs to have just gone", () => {
  const t = table({ monster: ["Some Xyz"], spell: [set("Xyz Bento")] }, { grave: ["Small"] });
  assert.throws(() => t.turns(1, "activate:Xyz Bento"), /never came up/);
});

test("Xyz Bento turns only a monster from the Extra Deck", () => {
  const t = table({ grave: ["Xyz Bento"] }, { monster: ["Small", ["Some Xyz", fromExtra]] })
    .turns(1, "activate:Xyz Bento");
  assert.deepEqual([stateOf(t, "Some Xyz").pos, t.names("banished", 0)], ["defence", ["Xyz Bento"]]);
});

const special = (name: string): readonly [string, State] => [name, { came: { how: "special", from: "hand" } }];

test("Myutant Blast goes only on a large Myutant, and goes when that changes hands", () => {
  const none = table({ monster: ["Myutant Small", "Huge"], hand: ["Myutant Blast"] });
  assert.throws(() => none.turns(1, "activate:Myutant Blast"), /never came up/);
  const t = table({ monster: ["Myutant Dark"], hand: ["Myutant Blast"] }, { hand: ["Snatch Steal"] })
    .turns(1, "activate:Myutant Blast");
  assert.deepEqual(t.names("spell", 0), ["Myutant Blast"]);
  t.turns(1, "1 activate:Snatch Steal");
  assert.deepEqual([t.names("monster", 1), t.names("grave", 0)], [["Myutant Dark"], ["Myutant Blast"]]);
});

test("Myutant Blast banishes a Special Summoned monster before damage, and no other", () => {
  const t = table({ monster: ["Myutant Dark"], hand: ["Myutant Blast"] }, { monster: [special("Huge")] })
    .turns(1, "activate:Myutant Blast", "battle", "Myutant Dark -> Huge", "yes");
  assert.deepEqual([t.names("banished", 1), t.names("monster", 0), t.life], [["Huge"], ["Myutant Dark"], [8000, 8000]]);
  const normal = table({ monster: ["Myutant Dark"], hand: ["Myutant Blast"] }, { monster: ["Small"] });
  assert.throws(() => normal.turns(1, "activate:Myutant Blast", "battle", "Myutant Dark -> Small", "yes"), /never came up/);
});

test("Myutant Blast trades its monster for one of another attribute from the deck", () => {
  const deck = ["Small", "Myutant Dark Too", "Myutant Light", "Small", "Small"];
  const t = table({ monster: ["Myutant Dark"], hand: ["Myutant Blast"], deck })
    .turns(1, "activate:Myutant Blast", "activate:Myutant Blast", "position:defence");
  assert.deepEqual([t.names("monster", 0), t.names("grave", 0), t.names("banished", 0)],
    [["Myutant Light"], ["Myutant Dark"], ["Myutant Blast"]]);
  assert.equal(stateOf(t, "Myutant Light").pos, "defence");
});

test("random duels with the drawn cards end", () => {
  const library = new Map([...LIBRARY, ...CARDS]);
  const all = [...library.keys()];
  const deck = { main: Array.from({ length: 60 }, (_, i) => all[i % all.length]!), extra: [] };
  for (let seed = 1; seed <= 60; seed++) assert.ok(randomGame(library, deck, seed).session.result);
});
