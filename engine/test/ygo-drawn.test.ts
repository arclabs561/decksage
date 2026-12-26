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
];
const plain = (f: Facts): [string, Entry] => [f.name, { facts: f, program: [] }];
const CARDS = new Map<string, Entry>([
  ...FACTS.map((f): [string, Entry] =>
    [f.name, { facts: f, program: drawn[f.name as keyof typeof drawn] }]),
  plain(monster("Some Xyz", 4, 2000, 1500, "Xyz")),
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

test("random duels with the drawn cards end", () => {
  const library = new Map([...LIBRARY, ...CARDS]);
  const all = [...library.keys()];
  const deck = { main: Array.from({ length: 60 }, (_, i) => all[i % all.length]!), extra: [] };
  for (let seed = 1; seed <= 60; seed++) assert.ok(randomGame(library, deck, seed).session.result);
});
