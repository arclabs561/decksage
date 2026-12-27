// Fusion and Pendulum Summons.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Card, Start } from "./ygo-table.ts";
import { Table, set } from "./ygo-table.ts";
import { CARDS } from "./ygo-summons-cards.ts";

const table = (me: Start, foe: Start = {}): Table => new Table(me, foe, CARDS);
const POLY = "activate:Polymerization";
const refuses = (play: () => unknown) => assert.throws(play, /never came up/);

test("Polymerization uses monsters from the hand and the field, even face-down", () => {
  const t = table({ hand: ["Polymerization", "Small"], monster: [set("Middle")], extra: ["Mixed"] }).turns(1, POLY);
  assert.deepEqual([t.names("monster", 0), t.names("grave", 0).toSorted()], [["Mixed"], ["Middle", "Polymerization", "Small"]]);
});

test("Polymerization needs one card for each material, all of them yours", () => {
  const start = (hand: string[], extra: string, foe: Start = {}) => () =>
    table({ hand: ["Polymerization", ...hand], extra: [extra], deck: Array(5).fill("Wall") }, foe).turns(1, POLY);
  assert.ok(start(["Small", "Small"], "Twins")());
  refuses(start(["Small"], "Twins"));
  refuses(start(["Small"], "Mixed", { monster: ["Middle"] }));
});

test("the player picks which Fusion Monster to make", () => {
  const me = { hand: ["Polymerization", "Small", "Small", "Middle"], extra: ["Mixed", "Twins"] };
  for (const name of ["Mixed", "Twins"]) {
    assert.deepEqual(table(me).turns(1, POLY, `card:${name}`).names("monster", 0), [name]);
  }
});

test("a full field has room for a Fusion Monster in an extra zone, but not for a second one", () => {
  const me = { monster: Array(5).fill("Wall"), hand: ["Polymerization", "Polymerization", "Small", "Small", "Middle", "Middle"], extra: ["Mixed", "Mixed"] };
  assert.equal(table(me).turns(1, POLY).names("monster", 0).length, 6);
  refuses(() => table(me).turns(1, POLY, POLY));
});

test("Solemn Judgment stops Polymerization itself, and not the summon it makes", () => {
  const me = { hand: ["Polymerization", "Small", "Middle"], extra: ["Mixed"] };
  const foe = { spell: [set("Solemn Judgment")] };
  assert.deepEqual(table(me, foe).turns(1, POLY, "1 activate:Solemn Judgment").names("monster", 0), []);
  refuses(() => table(me, foe).turns(1, POLY, "1 pass", "1 activate:Solemn Judgment"));
});

test("Spirit Reaper survives battle, dies when targeted, and takes a card when it hits directly", () => {
  const reaper = { monster: ["Spirit Reaper"] };
  assert.deepEqual(table(reaper, { monster: ["Huge"] }).turns(2, "1 battle", "Huge -> Spirit Reaper").names("monster", 0), ["Spirit Reaper"]);
  assert.deepEqual(table(reaper, { hand: ["Snatch Steal"] }).turns(2, "1 activate:Snatch Steal").names("grave", 0), ["Spirit Reaper"]);
  assert.deepEqual(table(reaper, { hand: ["Small"] }).turns(1, "battle", "Spirit Reaper -> player").names("hand", 1), []);
});

const scale = (name: string, place: number): Card => [name, { place, as: ["Spell", "Pendulum"] }];
const SCALES = [scale("Low", 0), scale("High", 4)];
const SWING = "pendulum:Low";

test("a Pendulum Summon brings any number of monsters whose levels lie between the scales", () => {
  const me = { spell: SCALES, hand: ["Small", "Middle", "Jinzo", "Kuriboh"] };
  const both = table(me).turns(1, SWING, "card:Small", "card:Middle", "pass:no more");
  assert.deepEqual(both.names("monster", 0), ["Small", "Middle"]);
  assert.deepEqual(table(me).turns(1, SWING, "card:Middle", "pass:no more").names("monster", 0), ["Middle"]);
  // Levels 6 and 1 are the scales themselves.
  for (const outside of ["Jinzo", "Kuriboh"]) refuses(() => table(me).turns(1, SWING, `card:${outside}`));
});

test("a Pendulum Summon needs two scales, and there is one a turn besides the Normal Summon", () => {
  const hand = ["Small", "Middle", "Wall"];
  refuses(() => table({ spell: [scale("Low", 0)], hand }).turns(1, SWING));
  const me = { spell: SCALES, hand };
  assert.equal(table(me).turns(1, "summon:Wall", SWING, "card:Small").names("monster", 0).length, 2);
  refuses(() => table(me).turns(1, SWING, "card:Small", "pass:no more", SWING));
  assert.ok(table(me).turns(3, SWING, "card:Small", "pass:no more", "1 end", SWING, "card:Middle"));
});

const lost = (...names: string[]): Start => ({ monster: names, spell: SCALES, hand: ["Wipe"] });

test("Pendulum Monsters come back from the extra deck, only to an extra zone or where a Link Monster points", () => {
  const one = table(lost("Low")).turns(1, "activate:Wipe", SWING, "card:Low");
  assert.equal(one.g.thing(one.find("Low", "monster"))!.state.place, 5);
  refuses(() => table(lost("Low", "Low")).turns(1, "activate:Wipe", SWING, "card:Low", "card:Low"));
  const links = { monster: ["Low", "Low", "Small", "Wall"], spell: SCALES, extra: ["Two Ways"] };
  const blows = { spell: [set("Any Blow"), set("Any Blow")] };
  const two = table(links, blows).turns(3, "link:Two Ways", "materials:Small + Wall", "place:monster 5",
    "1 activate:Any Blow", "1 card:Low", "1 pass", "1 activate:Any Blow", "1 card:Low", "0 pendulum:Low", "0 card:Low", "0 card:Low");
  const places = two.g.all("monster").filter((id) => two.g.known(id).card === "Low").map((id) => two.g.thing(id)!.state.place);
  assert.deepEqual(places.toSorted(), [0, 2]);
});

test("monsters from the hand never take the only place left for one from the extra deck", () => {
  const t = table({ ...lost("Low", "Wall"), hand: ["Wipe", ...Array(5).fill("Small")] })
    .turns(1, "activate:Wipe", SWING, ...Array(5).fill("card:Small"), "card:Low");
  assert.deepEqual(t.names("monster", 0).toSorted(), ["Low", ...Array(5).fill("Small")]);
});

test("a monster from the extra deck is not offered the only place that one from the hand can go", () => {
  const at = (place: number, name: string): Card => [name, { place }];
  // Their Link Monster points at place 3, so Low could go there or to the free extra zone.
  const t = table(
    { monster: [at(0, "Wall"), at(1, "Wall"), at(2, "Wall"), at(3, "Low"), at(4, "Wall")], spell: SCALES, hand: ["Small"] },
    { monster: [at(5, "Upward")], spell: [set("Any Blow")] },
  ).turns(1, "1 activate:Any Blow", "1 card:Low", SWING, "card:Low", "card:Small");
  const place = (name: string) => t.g.thing(t.find(name, "monster"))!.state.place;
  assert.deepEqual([place("Low"), place("Small")], [5, 3]);
});

test("Solemn Judgment negates a whole Pendulum Summon, and nothing goes back to the extra deck", () => {
  const me = { ...lost("Low"), hand: ["Wipe", "Small"] };
  const t = table(me, { spell: [set("Solemn Judgment")] })
    .turns(1, "activate:Wipe", "1 pass", SWING, "card:Low", "card:Small", "1 activate:Solemn Judgment");
  assert.deepEqual([t.names("monster", 0), t.names("extra", 0)], [[], []]);
  assert.deepEqual(t.names("grave", 0).toSorted(), ["Low", "Small", "Wipe"]);
});

test("a Link Monster needs as many materials as it has arrows, though its data gives a level of 0", () => {
  assert.deepEqual(table({ monster: ["Small"], extra: ["Zero"] }).turns(1, "link:Zero").names("monster", 0), ["Zero"]);
  refuses(() => table({ monster: ["Small"], extra: ["Two Ways"] }).turns(1, "link:Two Ways"));
});
