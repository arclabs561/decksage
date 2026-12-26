// What each of the ten cards drawn at random does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { discardThis } from "../ygo/effects.ts";
import type { State } from "../ygo/types.ts";
import { CARDS } from "./ygo-drawn-cards.ts";
import type { Start } from "./ygo-table.ts";
import { Table, guard, monster, set } from "./ygo-table.ts";

const proper: State = { proper: true };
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

test("Xyz Bento can follow a tribute, once the summon it paid for is over", () => {
  const me = { monster: ["Some Xyz"], spell: [set("Xyz Bento"), set("Solemn Judgment")] };
  const foe = { monster: ["Small", "Wall"], hand: ["Huge"] };
  const t = table(me, foe).turns(2, "1 summon:Huge", "0 activate:Xyz Bento");
  assert.equal(t.names("material", 1).length, 1);
  const negated = table(me, foe).turns(2, "1 summon:Huge", "0 activate:Solemn Judgment", "0 activate:Xyz Bento");
  assert.equal(negated.names("material", 1).length, 1);
});

test("Xyz Bento does not need the loss to be the last thing that happened", () => {
  const me = { monster: ["Some Xyz"], spell: [set("Xyz Bento"), set("Mystical Space Typhoon")] };
  const foe = { spell: [set("Call of the Haunted")], grave: ["Small"], hand: ["Swords of Revealing Light"] };
  const t = table(me, foe).turns(2, "1 activate:Call of the Haunted", "1 activate:Swords of Revealing Light",
    "0 activate:Mystical Space Typhoon", "Call of the Haunted", "0 activate:Xyz Bento");
  assert.deepEqual(t.names("material", 1), ["Small"]);
});

test("Xyz Bento turns only a monster from the Extra Deck", () => {
  const t = table({ grave: ["Xyz Bento"] }, { monster: ["Small", ["Some Xyz", fromExtra]] })
    .turns(1, "activate:Xyz Bento");
  assert.deepEqual([stateOf(t, "Some Xyz").pos, t.names("banished", 0)], ["defence", ["Xyz Bento"]]);
});

const special = (name: string): readonly [string, State] => [name, { came: { how: "special", from: "hand" } }];

test("Myutant Blast goes only on a large Myutant, and stays when that changes hands", () => {
  const none = table({ monster: ["Myutant Small", "Huge"], hand: ["Myutant Blast"] });
  assert.throws(() => none.turns(1, "activate:Myutant Blast"), /never came up/);
  const t = table({ monster: ["Myutant Dark"], hand: ["Myutant Blast"] }, { hand: ["Snatch Steal"] })
    .turns(1, "activate:Myutant Blast");
  assert.deepEqual(t.names("spell", 0), ["Myutant Blast"]);
  t.turns(1, "1 activate:Snatch Steal");
  assert.deepEqual([t.names("monster", 1), t.names("grave", 0)], [["Myutant Dark"], []]);
  assert.deepEqual(t.names("spell", 0), ["Myutant Blast"]);
});

test("Myutant Blast does not banish its own player's monster", () => {
  const start = () => table({ monster: ["Myutant Dark", special("Small")], hand: ["Myutant Blast"] },
    { hand: ["Snatch Steal"] });
  const play = ["activate:Myutant Blast", "1 activate:Snatch Steal", "1 battle", "Myutant Dark -> Small"];
  assert.deepEqual(start().turns(2, ...play).names("grave", 0), ["Small"]);
  assert.throws(() => start().turns(2, ...play, "0 yes"), /never came up/);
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

test("Chaos Archfiend needs a LIGHT Tuner and DARK others, eight levels in all", () => {
  const t = table({ monster: ["Light Tuner", "Small", "Middle"], extra: ["Chaos Archfiend"] })
    .turns(1, "synchro:Chaos Archfiend", "materials:Light Tuner + Middle", "attack");
  assert.deepEqual([t.names("monster", 0).toSorted(), t.names("grave", 0).toSorted()],
    [["Chaos Archfiend", "Small"], ["Light Tuner", "Middle"]]);
  for (const monster of [["Dark Tuner", "Small"], ["Light Tuner", "Huge"], ["Light Tuner", set("Small")]]) {
    const none = table({ monster, extra: ["Chaos Archfiend"] });
    assert.throws(() => none.turns(1, "synchro:Chaos Archfiend"), /never came up/);
  }
});

test("a Synchro Monster can come back only if it was once Synchro Summoned", () => {
  const start = { monster: ["Light Tuner", "Small"], extra: ["Chaos Archfiend"], spell: [set("Call of the Haunted")] };
  const summoned = ["synchro:Chaos Archfiend", "attack"];
  const died = table(start, { spell: [set("Solemn Judgment")] });
  assert.throws(() => died.turns(1, ...summoned.slice(0, 1), "1 activate:Solemn Judgment",
    "0 activate:Call of the Haunted", "Chaos Archfiend"), /target: card:Light Tuner \| card:Small\n/);
  assert.ok(died.names("grave", 0).includes("Chaos Archfiend"));
  const t = table({ ...start, hand: ["Snatch Steal"] }, { monster: [set("Man-Eater Bug")] })
    .turns(1, ...summoned).turns(1, "1 flip:Man-Eater Bug", "Chaos Archfiend")
    .turns(1, "0 activate:Call of the Haunted", "Chaos Archfiend");
  assert.ok(t.names("monster", 0).includes("Chaos Archfiend"));
});

test("Chaos Archfiend attacks every monster once, and banishes and grows as it goes", () => {
  const t = table({ monster: [["Chaos Archfiend", proper]] }, { monster: ["Huge", "Small", guard("Wall")] })
    .turns(1, "battle", "Chaos Archfiend -> Small", "Chaos Archfiend -> Huge", "Chaos Archfiend -> Wall");
  assert.deepEqual([t.names("banished", 1), t.life], [["Small", "Huge", "Wall"], [8000, 4000]]);
  const strength = () => t.g.face(t.find("Chaos Archfiend", "monster")).atk;
  assert.equal(strength(), 5000);
  t.turns(1);
  assert.equal(strength(), 3000);
  const all = table({ monster: ["Chaos Archfiend"] }, { monster: ["Small"] });
  assert.throws(() => all.turns(1, "battle", "Chaos Archfiend -> Small", "Chaos Archfiend -> player"),
    /never came up/);
});

test("Chaos Archfiend leaves another behind only when the other player removes it", () => {
  const start = { monster: ["Chaos Archfiend"], extra: ["Some Chaos Synchro"] };
  const bug = ["flip:Man-Eater Bug", "card:Chaos Archfiend"];
  const theirs = table(start, { monster: [set("Man-Eater Bug")] })
    .turns(2, ...bug, "yes:use Chaos Archfiend", "defence");
  assert.deepEqual(theirs.names("monster", 0), ["Some Chaos Synchro"]);
  const own = table({ ...start, monster: ["Chaos Archfiend", set("Man-Eater Bug")] });
  assert.throws(() => own.turns(1, ...bug, "yes"), /never came up/);
  const fought = table(start, { monster: ["Loud Monarch", ["Huge", { pos: "attack" }]] });
  fought.turns(1, "battle", "Chaos Archfiend -> Huge", "yes:use Chaos Archfiend", "attack");
  assert.deepEqual(fought.names("monster", 0), ["Some Chaos Synchro"]);
});

test("an Xyz Monster keeps its materials under it until it leaves", () => {
  const start = { monster: ["Small", "Middle"], extra: ["Some Rank Four"] };
  const t = table(start, { monster: ["Huge"] }).turns(1, "xyz:Some Rank Four", "attack");
  assert.deepEqual([t.names("monster", 0), t.names("material", 0)], [["Some Rank Four"], ["Small", "Middle"]]);
  t.turns(1, "1 battle", "Huge -> Some Rank Four");
  assert.deepEqual(t.names("grave", 0).toSorted(), ["Middle", "Small", "Some Rank Four"]);
  const negated = table(start, { spell: [set("Solemn Judgment")] })
    .turns(1, "xyz:Some Rank Four", "attack", "1 activate:Solemn Judgment");
  assert.deepEqual([negated.names("material", 0), negated.names("grave", 0).toSorted()],
    [[], ["Middle", "Small", "Some Rank Four"]]);
});

test("Raidraptor - Necro Vulture pays with itself, and then only Rank-Up-Magic can Xyz Summon", () => {
  const start = {
    monster: ["Raidraptor - Necro Vulture", "Small", "Middle"], grave: ["Rank-Up-Magic Stand-In"],
    extra: ["Some Rank Four"],
  };
  const use = "activate:Raidraptor - Necro Vulture";
  const t = table(start).turns(1, use);
  assert.deepEqual([t.names("hand", 0).includes("Rank-Up-Magic Stand-In"), t.names("grave", 0)],
    [true, ["Raidraptor - Necro Vulture"]]);
  assert.throws(() => table(start).turns(1, use, "xyz:Some Rank Four"), /never came up/);
  const ranked = table(start).turns(1, use, "activate:Rank-Up-Magic Stand-In");
  assert.ok(ranked.names("monster", 0).includes("Some Rank Four"));
  table(start).turns(3, use, "1 end", "0 xyz:Some Rank Four");
});

const TRANSMIT = "0 activate:Synchro Transmission";
const transmitter: Start = {
  monster: ["Light Tuner", "Small"], extra: ["Chaos Archfiend"], spell: [set("Synchro Transmission")],
};

test("Synchro Transmission summons on the other player's turn, once it is in the graveyard", () => {
  const t = table(transmitter).turns(2, "end", "1 summon", TRANSMIT, "attack");
  assert.deepEqual([t.names("monster", 0), t.names("grave", 0).toSorted()],
    [["Chaos Archfiend"], ["Light Tuner", "Small", "Synchro Transmission"]]);
  const negated = table(transmitter, { spell: [set("Solemn Judgment")] })
    .turns(1, TRANSMIT, "1 pass", "attack", "1 activate:Solemn Judgment");
  assert.ok(negated.names("grave", 0).includes("Chaos Archfiend"));
});

test("in the middle of a chain, Synchro Transmission's summon cannot be negated", () => {
  const start = { ...transmitter, hand: ["Mystical Space Typhoon"] };
  const foe = { spell: [set("Xyz Bento"), set("Solemn Judgment")] };
  const play = ["summon:Small", "activate:Mystical Space Typhoon", "face-down card", "1 pass", TRANSMIT, "1 pass", "attack"];
  assert.ok(table(start, foe).turns(1, ...play).names("monster", 0).includes("Chaos Archfiend"));
  assert.throws(() => table(start, foe).turns(1, ...play, "1 activate:Solemn Judgment"), /never came up/);
});

test("Synchro Transmission gives a Synchro back for a card, but not on the turn it was used", () => {
  const t = table({ grave: ["Synchro Transmission", "Some Chaos Synchro"] }).turns(1, TRANSMIT);
  assert.deepEqual([t.g.zone("extra", 0).length, t.names("banished", 0), t.names("hand", 0).length],
    [1, ["Synchro Transmission"], 2]);
  const used = table({ ...transmitter, grave: ["Some Chaos Synchro"] });
  assert.throws(() => used.turns(1, TRANSMIT, "attack", TRANSMIT), /never came up/);
  const both = table({ ...transmitter, grave: ["Some Chaos Synchro", "Synchro Transmission"] })
    .turns(1, TRANSMIT, TRANSMIT);
  assert.equal(both.g.table.spent.length, 2);
});

const SPIRALS = ["Phantasm Spiral One", "Phantasm Spiral Two", "Phantasm Spiral Three"];
const hunt = (...names: string[]): string[] =>
  names.flatMap((name) => ["0 battle", `Phantasm Spiral Dragon -> ${name}`]);

test("Phantasm Spiral Assault wins at the third Effect Monster its dragon destroys", () => {
  const start = (equips: string[]): Start => ({
    monster: ["Phantasm Spiral Dragon"], spell: [set("Phantasm Spiral Assault")], hand: equips,
  });
  const ready = (equips: string[]) => [
    "activate:Phantasm Spiral Assault",
    ...equips.flatMap((name) => [`activate:${name}`, "Phantasm Spiral Dragon"]),
  ];
  const kills = hunt("Sangan", "Middle", "Kuriboh", "Loud Monarch");
  const prey = { monster: ["Sangan", "Middle", "Kuriboh", "Loud Monarch"], life: 20000 };
  const t = table(start(SPIRALS), prey).turns(5, ...ready(SPIRALS), ...kills.slice(0, 6));
  assert.deepEqual(t.g.table.lost, []);
  t.turns(2, ...kills.slice(6));
  assert.deepEqual(t.g.table.lost, [{ player: 1, reason: "Phantasm Spiral Assault" }]);
  const same = [SPIRALS[0]!, SPIRALS[1]!, SPIRALS[1]!];
  const none = table(start(same), prey).turns(7, ...ready(same), ...kills);
  assert.deepEqual(none.g.table.lost, []);
});

test("Phantasm Spiral Assault can be activated from the hand only with Umi there", () => {
  const start = { monster: ["Phantasm Spiral Dragon"], hand: ["Phantasm Spiral Assault"] };
  const use = "0 activate:Phantasm Spiral Assault";
  const t = table(start, { spell: ["Umi"] }).turns(2, "end", "1 summon", use);
  assert.deepEqual(t.names("grave", 0), ["Phantasm Spiral Assault"]);
  assert.throws(() => table(start).turns(2, use), /never came up/);
});

test("Phantasm Spiral Assault in the graveyard saves every Normal Monster at once", () => {
  const save = "0 yes:save your Normal Monsters";
  const start: Start = { monster: ["Small", "Middle", "Sangan"], grave: ["Phantasm Spiral Assault"], hand: ["Wipe"] };
  const t = table(start, { monster: ["Small"] }).turns(1, "activate:Wipe", save);
  assert.deepEqual([t.names("monster", 0), t.names("monster", 1), t.names("banished", 0)],
    [["Small", "Middle"], [], ["Phantasm Spiral Assault"]]);
  const fought = table({ ...start, monster: ["Small"] }, { monster: ["Huge"] })
    .turns(1, "battle", "Small -> Huge", save);
  assert.deepEqual([fought.names("monster", 0), fought.life[0], stateOf(fought, "Small").doomed],
    [["Small"], 6000, false]);
  const declined = table(start).turns(1, "activate:Wipe", "0 no");
  assert.deepEqual(declined.names("monster", 0), []);
});

const RAM = "Brotherhood of the Fire Fist - Ram";
const [RED, BLUE, GREEN] = ["Red", "Blue", "Green"].map((n) => `Fire Formation - ${n}`) as [string, string, string];

test("Ram, Normal Summoned, sets a Fire Formation unlike the one it points at", () => {
  const start: Start = { hand: [RAM, "Middle"], spell: [RED], deck: [RED, BLUE, GREEN, "Small", "Small"] };
  const t = table(start).turns(1, `summon:${RAM}`, "yes", "card:Middle", `card:${GREEN}`);
  assert.deepEqual([t.names("spell", 0).length, t.names("grave", 0)], [2, ["Middle"]]);
  assert.equal(t.g.thing(t.find(GREEN, "spell"))!.state.down, true);
  const never = (s: Start) => assert.throws(() => table(s).turns(1, `summon:${RAM}`, "yes"), /never came up/);
  never({ ...start, deck: [RED, "Small", "Small"] });
  never({ ...start, spell: [set(RED)] });
  never({ ...start, spell: [RED, RED, RED, RED, RED] });
});

test("Ram sets nothing if what it points at has gone", () => {
  const t = table({ hand: [RAM, "Middle"], spell: [RED], deck: [BLUE, GREEN, "Small", "Small"] },
    { spell: [set("Mystical Space Typhoon")] })
    .turns(1, `summon:${RAM}`, "yes", "card:Middle", "1 activate:Mystical Space Typhoon");
  assert.deepEqual(t.names("spell", 0), []);
});

test("Ram, brought back by a Fire Fist monster, sets one not in your graveyard", () => {
  const start = (caller: string): Start =>
    ({ monster: [caller], grave: [RAM, RED], deck: [RED, BLUE, GREEN, "Small", "Small"] });
  const t = table(start("Fire Fist Caller")).turns(1, "activate:Fire Fist Caller", "yes", `card:${BLUE}`);
  assert.ok(t.find(BLUE, "spell"));
  assert.throws(() => table(start("Fire Fist Caller")).turns(1, "activate:Fire Fist Caller", "yes", `card:${RED}`),
    /never came up/);
  assert.throws(() => table(start("Plain Caller")).turns(1, "activate:Plain Caller", "yes"), /never came up/);
});
