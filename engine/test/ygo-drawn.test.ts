// The ten cards drawn at random. Cards they need but that nobody has programmed
// are stood in for by made-up ones.

import assert from "node:assert/strict";
import { test } from "node:test";
import { drawn } from "../ygo/cards/drawn.ts";
import { change, discardThis, monster as anyMonster, once } from "../ygo/effects.ts";
import type { Entry } from "../ygo/rules.ts";
import type { Facts, State } from "../ygo/types.ts";
import type { Start } from "./ygo-table.ts";
import { LIBRARY, Table, monster, randomGame, set, spell, trap } from "./ygo-table.ts";

const FACTS: readonly Facts[] = [
  spell("Restoration of the Monarchs", "Equip"),
  spell("Reverse Breaker", "Equip"),
  trap("Xyz Bento"),
  spell("Myutant Blast", "Equip"),
  monster("Reaper on the Nightmare", 5, 800, 600, "Fusion", "Effect"),
];
const plain = (f: Facts): [string, Entry] => [f.name, { facts: f, program: [] }];
const CARDS = new Map<string, Entry>([
  ...FACTS.map((f): [string, Entry] =>
    [f.name, { facts: f, program: drawn[f.name as keyof typeof drawn] }]),
  ["Damage Step Pointer", {
    facts: trap("Damage Step Pointer"),
    program: once({ during: ["damage"], targets: [anyMonster()], *run() {} }),
  }],
  plain(monster("Some Utopia", 4, 2500, 2000)),
  plain(monster("Some Monarch", 6, 2400, 1000)),
  plain(monster("Almost Monarch", 6, 2400, 1100)),
  ["Loud Monarch", {
    facts: monster("Loud Monarch", 8, 2800, 1000, "Effect"),
    program: [change("adjust", (_, f) => f.name === "Small", () => ({ atk: 1 }))],
  }],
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

test("Reaper on the Nightmare attacks past monsters, and one card at random goes", () => {
  const t = table({ monster: ["Reaper on the Nightmare"] },
    { monster: ["Huge"], hand: ["Small", "Middle", "Wall"] })
    .turns(1, "battle", "Reaper on the Nightmare -> player");
  assert.deepEqual([t.life, t.names("hand", 1).length, t.names("grave", 1).length], [[8000, 7200], 2, 1]);
});

test("Reaper on the Nightmare survives a battle it loses", () => {
  const t = table({ monster: ["Reaper on the Nightmare"] }, { monster: ["Huge"] }).turns(1)
    .turns(1, "battle", "Huge -> Reaper on the Nightmare");
  assert.deepEqual([t.names("monster", 0), t.life], [["Reaper on the Nightmare"], [5800, 8000]]);
});

test("Reaper on the Nightmare is destroyed after it is targeted, unless it is negated", () => {
  const me = { monster: ["Reaper on the Nightmare"] };
  const steal = table(me, { hand: ["Snatch Steal"] }).turns(1).turns(1, "activate:Snatch Steal");
  assert.deepEqual([steal.names("monster", 1), steal.names("grave", 0)], [[], ["Reaper on the Nightmare"]]);
  const drained = table(me, { hand: ["Snatch Steal"], spell: ["Skill Drain"] })
    .turns(1).turns(1, "activate:Snatch Steal");
  assert.deepEqual(drained.names("monster", 1), ["Reaper on the Nightmare"]);
  assert.throws(() => table(me, { monster: ["Huge"], spell: ["Skill Drain"] })
    .turns(1, "battle", "Reaper on the Nightmare -> player"), /never came up/);
});

test("Reaper on the Nightmare targeted during the damage step still does its damage", () => {
  const t = table({ monster: ["Reaper on the Nightmare"], spell: [set("Damage Step Pointer")] })
    .turns(1, "battle", "Reaper on the Nightmare -> player", "activate:Damage Step Pointer");
  assert.deepEqual([t.life, t.names("monster", 0)], [[8000, 7200], []]);
});

test("Reverse Breaker destroys a trap that cannot be used in answer", () => {
  const me = { monster: ["Some Utopia"], hand: ["Reverse Breaker"] };
  const foe = { monster: ["Small"], spell: [set("Mystical Space Typhoon")] };
  const play = ["activate:Reverse Breaker", "battle", "Some Utopia -> Small"];
  const t = table(me, foe).turns(1, ...play);
  assert.deepEqual([t.names("spell", 1), t.names("spell", 0)], [[], ["Reverse Breaker"]]);
  assert.throws(() => table(me, foe).turns(1, ...play, "1 activate:Mystical Space Typhoon"), /never came up/);
  // Before the attack it can be used as usual.
  const early = table(me, foe).turns(1, play[0]!, "1 activate:Mystical Space Typhoon");
  assert.deepEqual(early.names("spell", 0), []);
});

test("Reverse Breaker leaves monsters free to answer", () => {
  const program = [{ kind: "use", zones: ["hand"], effect: { speed: 2, cost: discardThis, *run() {} } }] as const;
  const t = new Table({ monster: ["Some Utopia"], hand: ["Reverse Breaker"] },
    { spell: [set("Solemn Judgment")], hand: ["Hand Helper"] },
    [...CARDS, ["Hand Helper", { facts: monster("Hand Helper", 1, 0, 0, "Effect"), program }]])
    .turns(1, "activate:Reverse Breaker", "battle", "Some Utopia -> player", "1 activate:Hand Helper");
  assert.deepEqual(t.names("spell", 1), []);
});

test("Restoration of the Monarchs brings back a monster with no effects", () => {
  const t = table({ grave: ["Loud Monarch"], monster: ["Small"], hand: ["Restoration of the Monarchs"] })
    .turns(1, "activate:Restoration of the Monarchs");
  const { pos } = stateOf(t, "Loud Monarch");
  assert.deepEqual([pos, t.g.face(t.find("Small", "monster")).atk], ["defence", 1000]);
  const none = table({ grave: ["Almost Monarch"], hand: ["Restoration of the Monarchs"] });
  assert.throws(() => none.turns(1, "activate:Restoration of the Monarchs"), /never came up/);
});

test("Restoration of the Monarchs takes its monster with it", () => {
  const t = table({ grave: ["Some Monarch"], hand: ["Restoration of the Monarchs"] },
    { hand: ["Mystical Space Typhoon"] })
    .turns(1, "activate:Restoration of the Monarchs").turns(1, "1 activate:Mystical Space Typhoon");
  assert.deepEqual([t.names("monster", 0), t.names("grave", 0).toSorted()],
    [[], ["Restoration of the Monarchs", "Some Monarch"]]);
});

test("a monster under Restoration of the Monarchs pays both tributes alone", () => {
  const t = table({ grave: ["Some Monarch"], hand: ["Restoration of the Monarchs", "Huge"] })
    .turns(1, "activate:Restoration of the Monarchs", "summon:Huge");
  assert.deepEqual([t.names("monster", 0), t.names("spell", 0)], [["Huge"], []]);
  assert.throws(() => table({ monster: ["Some Monarch"], hand: ["Huge"] })
    .turns(1, "summon:Huge"), /never came up/);
});

test("Restoration of the Monarchs can be activated once a turn", () => {
  const twice = Array(2).fill("Restoration of the Monarchs") as string[];
  const t = table({ grave: ["Some Monarch", "Some Monarch"], hand: twice });
  assert.throws(() => t.turns(1, ...twice.map((n) => `activate:${n}`)), /never came up/);
});

test("random duels with the drawn cards end", () => {
  const library = new Map([...LIBRARY, ...CARDS]);
  const all = [...library.keys()];
  const deck = { main: Array.from({ length: 60 }, (_, i) => all[i % all.length]!), extra: [] };
  for (let seed = 1; seed <= 60; seed++) assert.ok(randomGame(library, deck, seed).session.result);
});
