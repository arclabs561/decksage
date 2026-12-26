// What each of the second ten cards drawn at random does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { Session } from "../core/core.ts";
import { observe } from "../ygo/game.ts";
import { turn } from "../ygo/play.ts";
import { CARDS } from "./ygo-drawn-2-cards.ts";
import type { Player, State } from "../ygo/types.ts";
import type { Card, Start } from "./ygo-table.ts";
import { Table, set } from "./ygo-table.ts";

const table = (me: Start, foe: Start = {}): Table => new Table(me, foe, CARDS);

test("The Man with the Mark takes the temple, or a spell that names it, to the hand or graveyard", () => {
  const me = { hand: ["The Man with the Mark"], deck: ["Temple of the Kings", "Temple Guide", "Umi", "Small"] };
  const kept = table(me).turns(1, "summon:The Man with the Mark", "yes", "Temple Guide", "to:hand");
  assert.deepEqual(kept.names("hand", 0).filter((n) => n !== "Small"), ["Temple Guide"]);
  const sent = table(me).turns(1, "summon:The Man with the Mark", "yes", "Temple of the Kings", "to:grave");
  assert.deepEqual(sent.names("grave", 0), ["Temple of the Kings"]);
  assert.throws(() => table(me).turns(1, "summon:The Man with the Mark", "yes", "Umi"), /never came up/);
  assert.throws(() => table({ ...me, deck: ["Umi", "Small"] }).turns(1, "summon:The Man with the Mark", "yes"), /never came up/);
});

test("The Man with the Mark and Apophis monsters cannot be destroyed while the temple stands", () => {
  const mine = { monster: ["The Man with the Mark", "Some Apophis", "Small"], hand: ["Wipe"] };
  const safe = table({ ...mine, spell: ["Temple of the Kings"] }, { monster: ["Huge"] });
  safe.turns(1, "activate:Wipe");
  assert.deepEqual([safe.names("monster", 0), safe.names("monster", 1)],
    [["The Man with the Mark", "Some Apophis"], []]);
  const bare = table({ ...mine, spell: [set("Temple of the Kings")] }, { monster: ["Huge"] });
  bare.turns(1, "activate:Wipe");
  assert.deepEqual(bare.names("monster", 0), []);
});

test("The Man with the Mark survives battle, but his player still takes the damage", () => {
  const t = table({ monster: ["The Man with the Mark"], spell: ["Temple of the Kings"] }, { monster: ["Huge"] })
    .turns(2, "1 battle", "Huge -> The Man with the Mark");
  assert.deepEqual([t.names("monster", 0), t.life[0]], [["The Man with the Mark"], 8000 - 1900]);
});

test("The Man with the Mark keeps his player's temple from being destroyed, and nobody else's", () => {
  const foe = { hand: ["Mystical Space Typhoon"] };
  const typhoon = ["1 activate:Mystical Space Typhoon", "Temple of the Kings"];
  const safe = table({ monster: ["The Man with the Mark"], spell: ["Temple of the Kings", "Umi"] }, foe).turns(2, ...typhoon);
  assert.deepEqual(safe.names("spell", 0), ["Temple of the Kings", "Umi"]);
  const theirs = table({ monster: ["The Man with the Mark"] }, { spell: ["Temple of the Kings"], hand: ["Mystical Space Typhoon"] })
    .turns(2, "1 activate:Mystical Space Typhoon");
  assert.deepEqual(theirs.names("spell", 1), []);
});

const SARI = "Sari of the Silverwing Axe";
test("Sari goes onto a monster from the hand, and is an Equip Spell there", () => {
  const t = table({ monster: ["Small"], hand: [SARI] }).turns(1, `activate:${SARI}`);
  const small = t.g.face(t.find("Small", "monster"));
  const sari = t.g.face(t.find(SARI, "spell"));
  assert.deepEqual([small.atk, small.def], [1100, 1100]);
  assert.deepEqual([sari.kinds, sari.atk, sari.level], [["Spell", "Equip"], null, null]);
});

test("Sari can go onto a monster from the field, on either player's turn, and not onto herself", () => {
  const t = table({ monster: ["Small", SARI] }, { monster: ["Middle"] }).turns(2, `0 activate:${SARI}`, "Middle");
  assert.deepEqual([t.names("monster", 0), t.names("spell", 0)], [["Small"], [SARI]]);
  assert.equal(t.g.face(t.find("Middle", "monster")).atk, 1900);
  assert.throws(() => table({ monster: [SARI] }).turns(1, `activate:${SARI}`), /never came up/);
});

test("Sari is destroyed when her monster goes, and is a monster again in the graveyard", () => {
  const t = table({ monster: ["Small"], hand: [SARI, "Wipe"] }).turns(1, `activate:${SARI}`, "activate:Wipe");
  assert.deepEqual([t.names("spell", 0), t.g.face(t.find(SARI, "grave")).atk], [[], 600]);
});

test("Sari is lost if her monster goes first, and needs a free place", () => {
  const answer = table({ monster: ["Small"], hand: [SARI], spell: [set("Pointed Blow")] })
    .turns(1, `activate:${SARI}`, "0 activate:Pointed Blow");
  assert.deepEqual([answer.names("monster", 0), answer.names("spell", 0), answer.names("grave", 0).includes(SARI)], [[], [], true]);
  const full = table({ monster: ["Small"], hand: [SARI], spell: Array(5).fill("Temple Guide") });
  assert.throws(() => full.turns(1, `activate:${SARI}`), /never came up/);
});

test("Sari can be used in the damage step until the damage is worked out", () => {
  const offered: string[] = [];
  const t = table({ monster: ["Middle"], hand: [SARI] }, { monster: [set("Small")] });
  const session = new Session(turn(t.g));
  while (session.decision) {
    const { options } = session.decision;
    const { battle, moment } = t.g.table;
    const find = (...kinds: string[]) => options.findIndex((o) => kinds.includes(o.kind));
    if (battle && moment === "damage" && find("activate") >= 0) {
      offered.push(battle.fought ? "after" : t.g.face(battle.target!).name);
    }
    session.answer([[find("battle", "attack"), find("pass", "no", "end"), 0].find((i) => i >= 0)!]);
  }
  assert.deepEqual(offered, ["face-down card", "Small"]);
});

const HARPIE = "Harpie Conductor";
const at = (place: number, name: string): readonly [string, State] => [name, { place }];
const placeOf = (t: Table, name: string) => t.g.thing(t.find(name, "monster"))!.state.place;

test("a Link Monster goes to an extra zone, in attack position, and cannot turn", () => {
  const me = { monster: ["Harpie Chick", "Breeze"], extra: [HARPIE] };
  const t = table(me).turns(1, `link:${HARPIE}`, "monster 6");
  assert.deepEqual([t.names("monster", 0), placeOf(t, HARPIE)], [["Harpie Lady"], 6]);
  assert.equal(t.g.thing(t.find(HARPIE, "monster"))!.state.pos, "attack");
  assert.throws(() => table({ monster: [HARPIE] }).turns(1, "to defence"), /never came up/);
  assert.throws(() => table({ ...me, monster: ["Harpie Chick", "Small"] }).turns(1, `link:${HARPIE}`), /never came up/);
});

test("another card from the extra deck needs a zone that a Link Monster points at", () => {
  const extra = [HARPIE];
  const wind = ["Harpie Chick", "Breeze"] as const;
  const blocked = table({ monster: [at(5, "Triple"), at(3, wind[0]), at(4, wind[1])], extra });
  assert.throws(() => blocked.turns(1, `link:${HARPIE}`, "monster 0"), /never came up/);
  // Triple is above place 1 and points down at it, and sideways at nothing.
  const pointed = table({ monster: [at(5, "Triple"), at(3, wind[0]), at(4, wind[1])], extra }).turns(1, `link:${HARPIE}`);
  assert.equal(placeOf(pointed, HARPIE), 1);
  const full = table({ monster: [at(5, "Triple"), at(1, "Small"), at(3, wind[0]), at(4, wind[1])], extra });
  assert.throws(() => full.turns(1, `link:${HARPIE}`), /never came up/);
  // The one in the way can be used up itself.
  const freed = table({ monster: [at(5, "Triple"), at(1, wind[0]), at(4, wind[1])], extra }).turns(1, `link:${HARPIE}`);
  assert.equal(placeOf(freed, HARPIE), 1);
});

test("the other player's Link Monster can point at your zones, and holds one of the two extra zones", () => {
  // Their place 5 is above my place 3, and Pointer's upper arrow comes down there.
  const me = { monster: [at(0, "Harpie Chick"), at(1, "Breeze")], extra: [HARPIE] };
  const theirs = { monster: [at(5, "Pointer")] };
  assert.equal(placeOf(table(me, theirs).turns(1, `link:${HARPIE}`, "monster 3"), HARPIE), 3);
  assert.equal(placeOf(table(me, theirs).turns(1, `link:${HARPIE}`, "monster 5"), HARPIE), 5);
  assert.throws(() => table(me, theirs).turns(1, `link:${HARPIE}`, "monster 6"), /never came up/);
});

test("a Link Monster counts as one material, or as all of its links", () => {
  const me = (...monster: string[]) => ({ monster, extra: ["Triple"] });
  assert.deepEqual(table(me(HARPIE, "Small")).turns(1, "link:Triple", "monster 5").names("monster", 0), ["Triple"]);
  assert.deepEqual(table(me("Small", "Small", "Wall")).turns(1, "link:Triple", "monster 5").names("monster", 0), ["Triple"]);
  assert.throws(() => table(me("Small", "Wall")).turns(1, "link:Triple"), /never came up/);
  // One of two can count as two while the other counts as one.
  assert.deepEqual(table(me(HARPIE, HARPIE)).turns(1, "link:Triple", "monster 5").names("monster", 0), ["Triple"]);
});

test("five monsters and one in an extra zone fit, and that one gives no room when tributed", () => {
  const five = ["Harpie Chick", "Breeze", "Small", "Small", "Small"].map((name, i) => at(i, name));
  const t = table({ monster: [...five, at(5, "Pointer")], hand: ["Jinzo"] });
  assert.equal(t.names("monster", 0).length, 6);
  t.turns(1, "summon:Jinzo", "Breeze");
  assert.equal(placeOf(t, "Jinzo"), 1);
  assert.throws(() => table({ monster: [...five, at(5, "Pointer")], hand: ["Jinzo"] })
    .turns(1, "summon:Jinzo", "tribute:Pointer"), /never came up/);
});

test("a card from the extra deck that would go to the hand goes back there", () => {
  const t = table({ monster: [HARPIE], spell: [set("Let Go")] }).turns(1, "0 activate:Let Go");
  assert.deepEqual([t.names("extra", 0), t.names("hand", 0).includes(HARPIE)], [[HARPIE], false]);
});

test("Harpie Conductor is Harpie Lady on the field and in the graveyard, even while negated", () => {
  const t = table({ monster: [HARPIE], grave: [HARPIE], extra: [HARPIE] }, { spell: ["Skill Drain"] });
  assert.deepEqual([t.names("monster", 0), t.names("grave", 0), t.names("extra", 0)],
    [[HARPIE], ["Harpie Lady"], [HARPIE]]);
  assert.deepEqual(table({ monster: [HARPIE] }).names("monster", 0), ["Harpie Lady"]);
});

test("Harpie Conductor has a spell or trap destroyed in place of every Harpie, once a turn", () => {
  const me = { monster: [HARPIE, "Harpie Chick", "Small"], spell: ["Umi", set("Let Go")] };
  const wipe = (more: string[], ...choices: string[]) =>
    table(me, { hand: ["Wipe", ...more] }).turns(2, "1 activate:Wipe", ...choices);
  const t = wipe([], "0 yes:save your Harpie monsters", "card:Umi");
  assert.deepEqual([t.names("monster", 0), t.names("spell", 0).length, t.names("grave", 0).toSorted()],
    [["Harpie Lady", "Harpie Chick"], 1, ["Small", "Umi"]]);
  assert.deepEqual(wipe([]).names("monster", 0), []);
  assert.throws(() => wipe(["Wipe"], "0 yes:save your Harpie monsters", "card:Umi", "1 activate:Wipe",
    "0 yes:save your Harpie monsters"), /never came up/);
});

test("Harpie Conductor saves in battle, and with a spell that is still being used", () => {
  const t = table({ monster: ["Harpie Chick", HARPIE], spell: ["Umi"] }, { monster: ["Huge"] })
    .turns(2, "1 battle", "Huge -> Harpie Chick", "0 yes:save your Harpie monsters");
  assert.deepEqual([t.names("monster", 0), t.names("spell", 0)], [["Harpie Chick", "Harpie Lady"], []]);
  const used = table({ monster: [HARPIE], hand: ["Wipe"] })
    .turns(1, "activate:Wipe", "yes:save your Harpie monsters");
  assert.deepEqual([used.names("monster", 0), used.names("grave", 0)], [["Harpie Lady"], ["Wipe"]]);
});

test("when another Harpie returns to the hand, Harpie Conductor returns a Special Summoned monster", () => {
  const me = { monster: [HARPIE, "Harpie Chick", "Small"], spell: [set("Let Go")] };
  const foe = { monster: ["Middle"], grave: ["Huge"], hand: ["Come Back"] };
  const play = (name: string, ...more: string[]) => table(me, foe)
    .turns(2, "1 activate:Come Back", "1 position:attack", "0 activate:Let Go", `card:${name}`, ...more);
  const t = play("Harpie Chick", "0 yes:use Harpie Lady");
  assert.deepEqual([t.names("monster", 1), t.names("hand", 1).includes("Huge")], [["Middle"], true]);
  assert.throws(() => play("Small", "0 yes:use Harpie Lady"), /never came up/);
  assert.throws(() => play("Harpie Lady", "0 yes:use Harpie Lady"), /never came up/);
});

const QUEEN = "Puppet Queen";
test("Puppet Queen comes from the hand when the other player adds a monster from the deck, not by drawing", () => {
  const foe = (found: string) => ({ hand: ["Call Up"], deck: [found, found] });
  const t = table({ hand: [QUEEN] }, foe("Small")).turns(2, "1 activate:Call Up", `0 yes:use ${QUEEN}`, "0 position:defence");
  assert.deepEqual(t.names("monster", 0), [QUEEN]);
  assert.throws(() => table({ hand: [QUEEN] }, foe("Umi")).turns(2, "1 activate:Call Up", `0 yes:use ${QUEEN}`), /never came up/);
  assert.throws(() => table({ hand: [QUEEN] }, foe("Small")).turns(2, `0 yes:use ${QUEEN}`), /never came up/);
  const own = { hand: [QUEEN, "Call Up"], deck: ["Small"] };
  assert.throws(() => table(own).turns(1, "0 activate:Call Up", `0 yes:use ${QUEEN}`), /never came up/);
});

test("Puppet Queen does not come for a monster added in the damage step", () => {
  const foe = { monster: ["Sangan"], deck: ["Kuriboh", "Small"] };
  const battle = table({ monster: ["Middle"], hand: [QUEEN] }, foe);
  assert.throws(() => battle.turns(1, "battle", "Middle -> Sangan", "1 card:Kuriboh", `yes:use ${QUEEN}`), /never came up/);
});

test("Puppet Queen summons a knight, and her king makes them all stronger until the end of the next turn", () => {
  const me = { monster: ["Small", "Harpie Chick"], hand: [QUEEN, "Other Knight"], grave: ["Puppet King"] };
  const play = (turns: number, king: string) =>
    table(me).turns(turns, `summon:${QUEEN}`, "Small", `yes:use ${QUEEN}`, king, "position:attack");
  const atk = (t: Table) => ["Harpie Chick", QUEEN].map((n) => t.g.face(t.find(n, "monster")).atk);
  assert.deepEqual(atk(play(1, "Puppet King")), [700, 2700]);
  assert.deepEqual(atk(play(2, "Puppet King")), [700, 1700]);
  assert.deepEqual(atk(play(1, "Other Knight")), [700, 1700]);
  assert.throws(() => table({ ...me, hand: [QUEEN], grave: ["Huge"] })
    .turns(1, `summon:${QUEEN}`, "Small", `yes:use ${QUEEN}`), /never came up/);
});

test("Puppet Queen's gift is only for the knights that are there", () => {
  const me = { monster: ["Small"], hand: [QUEEN], grave: ["Puppet King", "Other Knight"], spell: ["Umi"] };
  const t = table({ ...me, hand: [QUEEN, "Come Back"] }).turns(1, `summon:${QUEEN}`, `yes:use ${QUEEN}`, "Puppet King",
    "position:attack", "activate:Come Back", "Other Knight", "position:attack");
  assert.deepEqual(["Puppet King", "Other Knight"].map((n) => t.g.face(t.find(n, "monster")).atk), [3100, 2000]);
});

const DHARC = "Dharc the Dark Charmer, Gloomy";
const linkedAt = (place: number, name: string): readonly [string, State] =>
  [name, { place, came: { how: "link", from: "extra" } }];

test("Dharc needs two monsters, of which one is dark", () => {
  const link = (...monster: string[]) => table({ monster, extra: [DHARC] }).turns(1, `link:${DHARC}`, "place:monster 5");
  assert.deepEqual(link("Harpie Chick", "Small").names("monster", 0), [DHARC]);
  assert.throws(() => link("Harpie Chick", "Breeze"), /never came up/);
  assert.throws(() => link("Pointer"), /never came up/);
});

test("Dharc takes a dark monster from the other graveyard to a zone he points to, once a turn", () => {
  const foe = { grave: ["Small", "Harpie Chick", "Middle"] };
  const use = `activate:${DHARC}`;
  const t = table({ monster: [at(5, DHARC)] }, foe).turns(1, use, "card:Middle", "position:attack", "place:monster 2");
  assert.deepEqual([placeOf(t, "Middle"), t.names("monster", 0).length], [2, 2]);
  assert.throws(() => table({ monster: [at(5, DHARC)] }, foe)
    .turns(1, use, "card:Middle", "position:attack", "place:monster 1"), /never came up/);
  assert.throws(() => table({ monster: [at(5, DHARC)] }, foe).turns(1, use, use), /never came up/);
  assert.throws(() => table({ monster: [at(5, DHARC)] }, { grave: ["Harpie Chick"] }).turns(1, use), /never came up/);
  assert.throws(() => table({ monster: [at(5, DHARC)], grave: ["Small"] }).turns(1, use), /never came up/);
  assert.throws(() => table({ monster: [at(5, DHARC), at(0, "Small"), at(2, "Small")] }, foe).turns(1, use), /never came up/);
  assert.throws(() => table({ monster: [at(0, DHARC)] }, foe).turns(1, use), /never came up/);
});

test("Dharc adds a dark monster with little DEF when he is destroyed, if he was Link Summoned", () => {
  const deck = ["Small", "Huge", "Harpie Chick", "Sangan"];
  const lost = (dharc: string | readonly [string, State]) =>
    table({ monster: [dharc], deck }, { monster: ["Huge"] }).turns(2, "1 battle", `Huge -> ${DHARC}`, `0 yes:use ${DHARC}`);
  assert.deepEqual(lost(linkedAt(5, DHARC)).names("hand", 0).includes("Sangan"), true);
  assert.throws(() => lost(at(5, DHARC)), /never came up/);
  const blown = (me: object, foe: object, who: number) =>
    table({ deck, ...me }, { deck, ...foe }).turns(1, `${who} activate:Pointed Blow`, `yes:use ${DHARC}`);
  const trap = { spell: [set("Pointed Blow")] };
  assert.ok(blown({ monster: [linkedAt(5, DHARC)] }, trap, 1));
  assert.throws(() => blown({ monster: [linkedAt(5, DHARC)], ...trap }, {}, 0), /never came up/);
  // His text wants him destroyed in his owner's zone, so not after he is stolen.
  assert.throws(() => table({ monster: [linkedAt(5, DHARC)], deck }, { hand: ["Snatch Steal"], ...trap })
    .turns(2, "1 activate:Snatch Steal", "1 pass", "1 activate:Pointed Blow", `0 yes:use ${DHARC}`), /never came up/);
});

const PAREIDOLIA = "Evil Eye Domain - Pareidolia";
const EYE = "Tame Evil Eye";
test("Pareidolia may add an Evil Eye monster when activated, and only one can be activated a turn", () => {
  const me = { hand: [PAREIDOLIA, PAREIDOLIA], deck: [EYE, "Evil Eye of Selene", "Small"] };
  const t = table(me).turns(1, `activate:${PAREIDOLIA}`, "yes:add a monster");
  assert.deepEqual([t.names("hand", 0), t.g.thing(t.find(PAREIDOLIA, "spell"))!.state.place], [[PAREIDOLIA, "Small", EYE], 5]);
  assert.throws(() => table(me).turns(1, `activate:${PAREIDOLIA}`, "yes", `activate:${PAREIDOLIA}`), /never came up/);
  assert.deepEqual(table(me).turns(1, `activate:${PAREIDOLIA}`, "no").names("hand", 0), [PAREIDOLIA, "Small"]);
});

test("A Field Spell needs none of the five places, and sends the old one to the graveyard", () => {
  const full = Array(5).fill("Temple Guide");
  for (const how of ["activate", "set"]) {
    const t = table({ hand: ["Umi"], spell: [...full, PAREIDOLIA], grave: [EYE] }, { spell: ["Umi"] })
      .turns(1, `${how}:Umi`);
    assert.deepEqual([t.names("spell", 0).length, t.names("grave", 0), t.names("spell", 1)],
      [6, [EYE, PAREIDOLIA], ["Umi"]]);
  }
});

test("Pareidolia shares the battle damage from an attack on an Evil Eye monster, with Selene there", () => {
  const attacked = (spells: string[], ...choices: string[]) =>
    table({ monster: [EYE, "Small"], spell: spells }, { monster: ["Middle", "Huge"] }).turns(2, "1 battle", ...choices);
  const both = [PAREIDOLIA, "Evil Eye of Selene"];
  const use = `0 yes:use ${PAREIDOLIA}`;
  assert.deepEqual(attacked(both, `Middle -> ${EYE}`, use).life, [7100, 7100]);
  assert.deepEqual(attacked(both, `Middle -> ${EYE}`).life, [7100, 8000]);
  assert.deepEqual(attacked(both, `Middle -> ${EYE}`, use, "Huge -> Small").life, [5100, 7100]);
  assert.throws(() => attacked([PAREIDOLIA], `Middle -> ${EYE}`, use), /never came up/);
  assert.throws(() => attacked(both, "Middle -> Small", use), /never came up/);
  assert.throws(() => table({ monster: [EYE], spell: both }, { monster: ["Small"] })
    .turns(1, "battle", `${EYE} -> Small`, use), /never came up/);
});

test("Pareidolia's shared damage can end the duel in a draw", () => {
  const t = table({ monster: [EYE], spell: [PAREIDOLIA, "Evil Eye of Selene"], life: 900 }, { monster: ["Middle"], life: 900 })
    .turns(2, "1 battle", `Middle -> ${EYE}`, `0 yes:use ${PAREIDOLIA}`);
  assert.deepEqual(t.g.table.lost.map((l) => l.player), [0, 1]);
});

test("Pareidolia does nothing if it is gone before its effect resolves", () => {
  const me = { monster: [EYE], hand: [], spell: [PAREIDOLIA, "Evil Eye of Selene"] };
  const t = table(me, { monster: ["Middle"], spell: [set("Spell Blow")] }).turns(2, "1 battle", `Middle -> ${EYE}`,
    `0 yes:use ${PAREIDOLIA}`, "1 activate:Spell Blow", PAREIDOLIA);
  assert.deepEqual(t.life, [7100, 8000]);
});

test("Pareidolia returns an Evil Eye monster when an effect destroys it, but not when it is replaced", () => {
  const foe = { hand: ["Mystical Space Typhoon"] };
  const use = `0 yes:use ${PAREIDOLIA}`;
  for (const start of [PAREIDOLIA, set(PAREIDOLIA)]) {
    const t = table({ spell: [start], grave: [EYE, "Small"] }, foe).turns(2, "1 activate:Mystical Space Typhoon", use);
    assert.ok(t.names("hand", 0).includes(EYE));
  }
  assert.throws(() => table({ spell: [PAREIDOLIA], grave: [EYE], hand: ["Umi"] }).turns(1, "activate:Umi", use), /never came up/);
});

const DIVERS = "Subsurface Stage Divers";
test("Stage Divers needs exactly three face-up monsters of one name, and three to add", () => {
  const play = (monster: Start["monster"], deck: string[]) =>
    table({ monster: monster!, spell: [set(DIVERS)], deck: [...deck, "Huge"] }).turns(1, `activate:${DIVERS}`);
  const three = Array(3).fill("Kuriboh");
  const t = play(["Small", "Small", "Small"], [...three, "Small", "Small"]);
  assert.deepEqual([t.names("hand", 0), t.names("deck", 0).length], [["Huge", ...three], 2]);
  for (const others of [["Small", "Small"], ["Small", "Small", "Middle"], ["Small", "Small", "Small", "Small"],
    ["Small", "Small", set("Small")]]) assert.throws(() => play(others, three), /never came up/);
  assert.throws(() => play(["Small", "Small", "Small"], three.slice(1)), /never came up/);
});

test("What Stage Divers adds cannot be summoned, set or used by you until the turn ends", () => {
  const start = (added: string, extra: object = {}) => table(
    { monster: ["Small", "Small", "Small"], spell: [set(DIVERS)], deck: [...Array(3).fill(added), "Huge", "Huge", "Huge"], ...extra },
    { monster: ["Middle"], hand: [added], deck: Array(5).fill("Huge") });
  const use = `activate:${DIVERS}`;
  for (const how of ["summon", "set"]) {
    assert.throws(() => start("Kuriboh").turns(1, use, `${how}:Kuriboh`), /never came up/);
    assert.ok(start("Kuriboh").turns(3, `0 ${use}`, "1 end", `0 ${how}:Kuriboh`));
    assert.ok(start("Kuriboh").turns(2, `0 ${use}`, `1 ${how}:Kuriboh`));
    assert.ok(start("Kuriboh", { hand: ["Middle"] }).turns(1, use, `${how}:Middle`));
  }
  assert.throws(() => start("Kuriboh", { hand: ["Come Back"], grave: ["Kuriboh"] })
    .turns(1, use, "activate:Come Back"), /never came up/);
  const hit = "Middle -> Small";
  assert.throws(() => start("Kuriboh").turns(2, "1 battle", hit, `0 ${use}`, "0 activate:Kuriboh"), /never came up/);
  assert.ok(start("Sangan", { hand: ["Kuriboh"] }).turns(2, "1 battle", hit, `0 ${use}`, "0 activate:Kuriboh"));
});

const BARON = "Vaylantz Buster Baron";
const PAGE = "Vaylantz Page";
const scale = (name: string, place: number): Card => [name, { place, as: ["Spell", "Pendulum"] }];

test("A Pendulum card goes from the hand to an outer spell place, and works there as a spell", () => {
  const t = table({ hand: [BARON] }).turns(1, `activate:${BARON}`, "place:spell 4");
  const { state } = t.g.thing(t.find(BARON, "spell"))!;
  assert.deepEqual([state.place, state.as, t.names("monster", 0)], [4, ["Spell", "Pendulum"], []]);
  for (const spell of [[scale(PAGE, 0), scale(PAGE, 4)], [at(0, "Umi"), scale(PAGE, 4)]]) {
    assert.throws(() => table({ hand: [BARON], spell }).turns(1, `activate:${BARON}`), /never came up/);
  }
});

test("A Pendulum card that would go from the field to the graveyard goes face-up to the extra deck", () => {
  const blow = { spell: [set("Pointed Blow"), set("Spell Blow")] };
  const shown = (t: Table) => (observe(t.g, 1)["opponent"] as { faceUpExtra: unknown[] }).faceUpExtra.length;
  const monster = table({ monster: [PAGE] }, blow).turns(1, "1 activate:Pointed Blow");
  const spell = table({ spell: [scale(PAGE, 0)] }, blow).turns(1, "1 activate:Spell Blow");
  for (const t of [monster, spell]) assert.deepEqual([t.names("extra", 0), t.names("grave", 0), shown(t)], [[PAGE], [], 1]);
  const refused = table({ hand: [PAGE] }, { spell: [set("Solemn Judgment")] })
    .turns(1, `activate:${PAGE}`, "1 activate:Solemn Judgment");
  assert.deepEqual([refused.names("extra", 0), refused.names("grave", 0)], [[], [PAGE]]);
});

test("Buster Baron leaves his scale for the monster place in the same column, if it is free", () => {
  const t = table({ spell: [scale(BARON, 4)] }).turns(1, `activate:${BARON}`);
  assert.equal(t.g.thing(t.find(BARON, "monster"))!.state.place, 4);
  assert.throws(() => table({ spell: [scale(BARON, 4)], monster: [at(4, "Small")] })
    .turns(1, `activate:${BARON}`), /never came up/);
});

test("After Buster Baron's scale effect only Vaylantz monsters can be special summoned, for a turn", () => {
  const play = (back: string, turns: number, ...first: string[]) =>
    table({ spell: [scale(BARON, 0)], hand: ["Come Back"], grave: [back] }).turns(turns, ...first, "0 activate:Come Back");
  assert.ok(play(PAGE, 1, `activate:${BARON}`));
  assert.throws(() => play("Small", 1, `activate:${BARON}`), /never came up/);
  assert.ok(play("Small", 3, `0 activate:${BARON}`, "1 end"));
  assert.ok(table({ spell: [scale(BARON, 0)], hand: ["Small"] }).turns(1, `activate:${BARON}`, "summon:Small"));
});

test("A special summoned Buster Baron moves another Vaylantz monster one place along", () => {
  const out = `activate:${BARON}`;
  const start = (...monster: Card[]) => table({ spell: [scale(BARON, 0)], monster });
  const t = start(at(2, PAGE)).turns(1, out, out, "place:monster 3");
  assert.equal(t.g.thing(t.find(PAGE, "monster"))!.state.place, 3);
  assert.throws(() => start(at(2, PAGE)).turns(1, out, out, "place:monster 4"), /never came up/);
  assert.throws(() => start(at(2, PAGE), at(1, "Small"), at(3, "Small")).turns(1, out, out), /never came up/);
  assert.throws(() => start(at(2, "Small")).turns(1, out, out), /never came up/);
  assert.throws(() => table({ hand: [BARON], monster: [at(2, PAGE)] }).turns(1, `summon:${BARON}`, out), /never came up/);
});

test("When Buster Baron moves he can push a card out of its scale, where it is a Continuous Spell", () => {
  const out = `activate:${BARON}`;
  const start = (mine: Card[], theirs: Card[]) =>
    table({ spell: [scale(BARON, 0), ...mine], monster: [at(2, BARON)] }, { spell: theirs });
  const place = (t: Table, who: Player) => {
    const id = t.g.all("spell").find((i) => t.g.thing(i)!.controller === who && t.g.known(i).card === PAGE)!;
    return [t.g.thing(id)!.state.place, t.g.face(id).kinds];
  };
  const pushed = [3, ["Spell", "Continuous"]];
  assert.deepEqual(place(start([scale(PAGE, 4)], []).turns(1, out, out, "place:monster 1", `yes:use ${BARON}`), 0), pushed);
  assert.deepEqual(place(start([], [scale(PAGE, 4)]).turns(1, out, out, "place:monster 1", `yes:use ${BARON}`), 1), pushed);
  assert.throws(() => start([scale(PAGE, 4), at(3, "Umi")], [])
    .turns(1, out, out, "place:monster 1", `yes:use ${BARON}`), /never came up/);
});

const GAZELLE = "Salamangreat Gazelle";
const CUB = "Salamangreat Cub";
test("Gazelle comes from the hand when another Salamangreat monster goes to your graveyard", () => {
  const use = `0 yes:use ${GAZELLE}`;
  const play = (mine: string, foe: Start = {}, extra: Start = {}) => table(
    { hand: [GAZELLE], monster: [mine], ...extra }, { spell: [set("Pointed Blow")], ...foe }).turns(1, "1 activate:Pointed Blow", use);
  assert.deepEqual(play(CUB).names("monster", 0), [GAZELLE]);
  for (const mine of ["Small", GAZELLE]) assert.throws(() => play(mine), /never came up/);
  assert.throws(() => table({ hand: [GAZELLE], spell: ["Salamangreat Den"] }, { spell: [set("Spell Blow")] })
    .turns(1, "1 activate:Spell Blow", use), /never came up/);
  assert.throws(() => table({ hand: [GAZELLE] }, { monster: [CUB], spell: [set("Pointed Blow")] })
    .turns(1, "1 activate:Pointed Blow", use), /never came up/);
  assert.throws(() => table({ hand: [GAZELLE], monster: [CUB] }, { monster: ["Huge"] })
    .turns(2, "1 battle", `Huge -> ${CUB}`, use), /never came up/);
});

test("A summoned Gazelle sends another Salamangreat card from the deck to the graveyard", () => {
  const start = (...deck: string[]) => table({ hand: [GAZELLE], deck: [...deck, "Small"] });
  for (const card of [CUB, "Salamangreat Den"]) {
    const t = start(card, GAZELLE).turns(1, `summon:${GAZELLE}`, `yes:use ${GAZELLE}`);
    assert.deepEqual(t.names("grave", 0), [card]);
  }
  assert.throws(() => start(GAZELLE).turns(1, `summon:${GAZELLE}`, `yes:use ${GAZELLE}`), /never came up/);
});

test("Each of Gazelle's effects works once a turn, whichever copy uses it", () => {
  const use = `yes:use ${GAZELLE}`;
  const start = () => table({ hand: [GAZELLE, GAZELLE, GAZELLE], deck: [CUB, CUB, "Small"] });
  assert.deepEqual(start().turns(1, `summon:${GAZELLE}`, use, use).names("monster", 0), [GAZELLE, GAZELLE]);
  assert.throws(() => start().turns(1, `summon:${GAZELLE}`, use, use, use), /never came up/);
});

const SHELL = "Cannonball Spear Shellfish";
test("Spells do nothing to Spear Shellfish while Umi is face-up, whoever has it", () => {
  const wiped = (mine: Card[], theirs: Card[] = []) => table({ monster: [SHELL, "Small"], hand: ["Wipe"], spell: mine }, { spell: theirs })
    .turns(1, "activate:Wipe").names("monster", 0);
  for (const umi of [[["Umi"]], [[], ["Umi"]]] as const) assert.deepEqual(wiped([...umi[0]], [...(umi[1] ?? [])]), [SHELL]);
  for (const mine of [[], [set("Umi")]]) assert.deepEqual(wiped(mine), []);
  const swords = (spell: string[]) => table({ monster: [SHELL], spell }, { spell: ["Swords of Revealing Light"] })
    .turns(1, "battle", `${SHELL} -> player`);
  assert.deepEqual(swords(["Umi"]).life, [8000, 6900]);
  assert.throws(() => swords([]), /never came up/);
});

test("Spear Shellfish can be equipped, but the equipment only works once Umi is gone", () => {
  const atk = (t: Table) => t.g.face(t.find(SHELL, "monster")).atk;
  const start = (foe: Start = {}) => table({ monster: [SHELL], hand: ["Boost"], spell: ["Umi"] }, foe);
  const kept = start().turns(1, "activate:Boost");
  assert.deepEqual([kept.names("spell", 0).length, atk(kept)], [2, 1100]);
  assert.equal(atk(start({ hand: ["Mystical Space Typhoon"] }).turns(2, "0 activate:Boost", "1 activate:Mystical Space Typhoon", "Umi")), 1600);
  const steal = (spell: string[]) => table({ monster: [SHELL], spell }, { hand: ["Snatch Steal"] })
    .turns(2, "1 activate:Snatch Steal").names("monster", 1);
  assert.deepEqual([steal(["Umi"]), steal([])], [[], [SHELL]]);
});

test("Traps and tributes still work on Spear Shellfish", () => {
  const start = { monster: [SHELL], spell: ["Umi"] };
  assert.deepEqual(table(start, { spell: [set("Pointed Blow")] }).turns(1, "1 activate:Pointed Blow").names("monster", 0), []);
  assert.deepEqual(table({ ...start, hand: ["Jinzo"] }).turns(1, "summon:Jinzo").names("monster", 0), ["Jinzo"]);
});
