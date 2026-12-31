// The third ten cards drawn at random, one property at a time.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Player, Zone } from "../ygo/types.ts";
import type { Start } from "./ygo-table.ts";
import { Table, guard, set } from "./ygo-table.ts";
import { CARDS } from "./ygo-drawn-3-cards.ts";

const long = (turns: number, me: Start, foe: Start, ...choices: string[]): Table =>
  new Table(me, foe, CARDS).turns(turns, ...choices);
const play = (me: Start, foe: Start, ...choices: string[]): Table => long(1, me, foe, ...choices);
const refuses = (run: () => unknown) => assert.throws(run, /never came up/);
const has = (t: Table, zone: Zone, player: Player, ...names: string[]) =>
  assert.deepEqual(t.g.all(zone).filter((id) => t.g.thing(id)!.controller === player)
    .map((id) => t.g.known(id).card).toSorted(), names.toSorted());
const use = (name: string) => `activate:${name}`;
const yes = (name: string) => `yes:use ${name}`;
const BROOM = "Broom", REBORN = "Monster Reborn";
export { guard, set, yes };

const RUINS = "Code A Ancient Ruins", ALIEN = "Alien Scout", GIANT = "Alien Giant";
const counted = (t: Table, name: string, zone: Zone = "spell") => t.g.thing(t.find(name, zone))!.state.counters?.["A"] ?? 0;

test("Code A counts one for face-up Alien monsters destroyed together, whoever had them", () => {
  assert.equal(counted(play({ spell: [RUINS], hand: ["Dark Hole"], monster: [ALIEN] }, { monster: [GIANT] }, use("Dark Hole")), RUINS), 1);
  assert.equal(counted(play({ spell: [RUINS], monster: ["Slayer"] }, { monster: [GIANT] }, use("Slayer")), RUINS), 1);
  assert.equal(counted(play({ spell: [RUINS], monster: ["Huge"] }, { monster: [GIANT] }, "battle", `Huge -> ${GIANT}`), RUINS), 1);
});

test("Code A does not count face-down or other monsters, or an Alien that left another way", () => {
  assert.equal(counted(play({ spell: [RUINS], monster: ["Slayer"] }, { monster: [set(GIANT)] }, use("Slayer")), RUINS), 0);
  assert.equal(counted(play({ spell: [RUINS], monster: ["Slayer"] }, { monster: ["Small"] }, use("Slayer")), RUINS), 0);
  assert.equal(counted(play({ spell: [RUINS], monster: ["Alien Wall", "Small"], hand: ["Dark Hole"] }, {}, use("Dark Hole")), RUINS), 0);
  assert.equal(counted(play({ spell: [RUINS], monster: [ALIEN], hand: ["Jinzo"] }, {}, "summon:Jinzo"), RUINS), 0);
});

test("two A-Counters from any cards on the field bring back an Alien, once a turn", () => {
  const start = (own: number, theirs: number) => {
    const t = new Table({ spell: [[RUINS, { counters: { A: own } }]], grave: [ALIEN, GIANT] },
      { monster: [["Small", { counters: { A: theirs } }]] }, CARDS);
    return t;
  };
  const both = start(1, 1).turns(1, use(RUINS), `card:${GIANT}`);
  has(both, "monster", 0, GIANT);
  assert.deepEqual([counted(both, RUINS), counted(both, "Small", "monster")], [0, 0]);
  const some = start(3, 1).turns(1, use(RUINS), "card:Small");
  assert.deepEqual([counted(some, RUINS), counted(some, "Small", "monster")], [2, 0]);
  refuses(() => start(1, 0).turns(1, use(RUINS)));
  // The Alien has to be in one's own graveyard.
  refuses(() => play({ spell: [[RUINS, { counters: { A: 2 } }]] }, { grave: [ALIEN] }, use(RUINS)));
  refuses(() => start(4, 0).turns(1, use(RUINS), use(RUINS)));
});

test("Magical Explosion burns 200 for each spell in its player's graveyard, and needs an empty hand", () => {
  const BOOM = "Magical Explosion", spells = ["Broom", "Broom", "Peace", "Small", "Dud"];
  assert.deepEqual(play({}, { spell: [set(BOOM)], grave: spells }, `1 ${use(BOOM)}`).life, [7400, 8000]);
  refuses(() => play({}, { spell: [set(BOOM)], grave: spells, hand: ["Small"] }, `1 ${use(BOOM)}`));
  refuses(() => play({ grave: spells }, { spell: [set(BOOM)] }, `1 ${use(BOOM)}`));
});

const PARSEC = "Parsec, the Interstellar Dragon";
test("Parsec needs no tributes while its player has a face-up Level 8 monster", () => {
  has(play({ hand: [PARSEC], monster: ["Star Eight"] }, {}, `summon:${PARSEC}`), "monster", 0, PARSEC, "Star Eight");
  refuses(() => play({ hand: [PARSEC], monster: [set("Star Eight")] }, {}, `summon:${PARSEC}`));
  refuses(() => play({ hand: [PARSEC], monster: ["Small"] }, { monster: ["Star Eight"] }, `summon:${PARSEC}`));
});

test("coming without tributes is for a set only if the text says so, and tributes can still be used", () => {
  const SIROCCO = "Blackwing - Sirocco the Dawn";
  has(play({ hand: [SIROCCO] }, { monster: ["Small"] }, `set:${SIROCCO}`), "monster", 0, SIROCCO);
  refuses(() => play({ hand: [SIROCCO] }, {}, `set:${SIROCCO}`));
  refuses(() => play({ hand: [PARSEC], monster: ["Star Eight"] }, {}, `set:${PARSEC}`));
  has(play({ hand: [PARSEC], monster: ["Star Eight", "Small"] }, {}, `set:${PARSEC}`), "monster", 0, PARSEC);
  has(play({ hand: [PARSEC], monster: ["Star Eight", "Small"] }, {}, `tribute summon:${PARSEC}`), "monster", 0, PARSEC);
  // With no place free, only tributes make room.
  const full = { hand: [PARSEC], monster: ["Star Eight", "Small", "Small", "Small", "Small"] };
  refuses(() => play(full, {}, `summon:${PARSEC}`));
  has(play(full, {}, `tribute summon:${PARSEC}`), "monster", 0, PARSEC, "Small", "Small", "Small");
});

const TEAM = "Backup Team";
test("Backup Team draws one for each card of the other player's, and puts as many of its player's choice under the deck", () => {
  const t = play({ monster: ["Small"], spell: ["Peace"] }, { spell: [set(TEAM)], hand: ["Huge", "Broom"], deck: ["Dud", "Dud", "Dud"] },
    `1 ${use(TEAM)}`, "1 card:Broom", "1 card:Huge");
  has(t, "hand", 1, "Dud", "Dud");
  // The first one picked is the higher of the two.
  assert.deepEqual(t.g.zone("deck", 1).map((id) => t.g.known(id).card), ["Huge", "Broom", "Dud"]);
});

test("Backup Team cannot draw for nothing, or more than the deck has", () => {
  refuses(() => play({}, { spell: [set(TEAM)] }, `1 ${use(TEAM)}`));
  refuses(() => play({ monster: ["Small", "Small"] }, { spell: [set(TEAM)], deck: ["Dud"] }, `1 ${use(TEAM)}`));
});

test("Backup Team sets itself in an End Phase if the other side has more cards", () => {
  has(play({ monster: ["Small"] }, { grave: [TEAM] }, "0 end", `1 ${use(TEAM)}`), "spell", 1, TEAM);
  refuses(() => play({ monster: ["Small"] }, { grave: [TEAM], monster: ["Small"] }, "0 end", `1 ${use(TEAM)}`));
  refuses(() => play({ monster: ["Small"] }, { grave: [TEAM] }, `1 ${use(TEAM)}`, "0 end"));
});

test("one that set itself is banished when it leaves, used or not", () => {
  const used = long(2, { monster: ["Small"] }, { grave: [TEAM] }, "0 end", `1 ${use(TEAM)}`, "1 end", `1 ${use(TEAM)}`);
  has(used, "banished", 1, TEAM);
  const lost = long(3, { monster: ["Small"], hand: [BROOM] }, { grave: [TEAM] }, "0 end", `1 ${use(TEAM)}`, "1 end", `0 ${use(BROOM)}`);
  has(lost, "banished", 1, TEAM);
});

test("only one effect of Backup Team can be used in a turn, whichever it is", () => {
  refuses(() => play({ monster: ["Small"] }, { spell: [set(TEAM)] }, `1 ${use(TEAM)}`, "0 end", `1 ${use(TEAM)}`));
  refuses(() => play({ monster: ["Small"] }, { spell: [set(TEAM), set(TEAM)] }, `1 ${use(TEAM)}`, `1 ${use(TEAM)}`));
});

const UNION = "Unauthorized Bootup Device";
/** The Union already on the first monster there. */
const equipped = (me: Start, foe: Start = {}, on = "Small"): Table => {
  const t = new Table({ ...me, monster: [on, ...(me.monster ?? [])],
    spell: [[UNION, { as: ["Spell", "Equip"] }], ...(me.spell ?? [])] }, foe, CARDS);
  const id = t.g.all("monster").find((i) => t.g.known(i).card === on && t.g.thing(i)!.controller === 0)!;
  for (const _ of t.g.do({ type: "link", id: t.find(UNION, "spell"), to: id })) assert.fail("nobody is asked anything");
  return t;
};

test("the Union goes onto another face-up monster of its player's, and comes off again on a later turn", () => {
  const on = play({ monster: [UNION, "Small"] }, { monster: ["Huge"] }, use(UNION));
  has(on, "monster", 0, "Small");
  has(on, "spell", 0, UNION);
  refuses(() => play({ monster: [UNION, set("Small")] }, { monster: ["Huge"] }, use(UNION)));
  has(equipped({}).turns(1, use(UNION)), "monster", 0, "Small", UNION);
  has(long(3, { monster: [UNION, "Small"] }, {}, use(UNION), "0 end", "1 end", use(UNION)), "monster", 0, "Small", UNION);
});

test("the Union does only one of the two in a turn", () => {
  refuses(() => play({ monster: [UNION, "Small"] }, {}, use(UNION), use(UNION)));
  refuses(() => equipped({}).turns(1, use(UNION), use(UNION)));
});

test("the Union is destroyed in place of its monster, in battle or by an effect, and can come back once a turn", () => {
  const fight = equipped({}, { monster: ["Huge"] }).turns(1, "battle", "Small -> Huge");
  has(fight, "monster", 0, "Small");
  has(fight, "grave", 0, UNION);
  assert.equal(fight.life[0] < 8000, true);
  const back = equipped({}, { spell: [set("Snipe")] }).turns(1, `1 ${use("Snipe")}`, yes(UNION));
  has(back, "monster", 0, "Small", UNION);
});

test("the Union does not save its monster if both are destroyed at once, but can still come back", () => {
  const t = equipped({ hand: ["Storm of Both"] }).turns(1, use("Storm of Both"), yes(UNION));
  has(t, "monster", 0, UNION);
  has(t, "grave", 0, "Small", "Storm of Both");
});

test("the Union cannot come back if it is lost because its monster has gone", () => {
  refuses(() => equipped({ hand: ["Jinzo"] }).turns(1, "summon:Jinzo", yes(UNION)));
});

test("a second monster destroyed with the saved one is still destroyed", () => {
  const t = equipped({ monster: ["Cub"], hand: ["Dark Hole"] }).turns(1, use("Dark Hole"));
  has(t, "monster", 0, "Small");
  has(t, "grave", 0, "Cub", "Dark Hole", UNION);
});

test("the Falcon stops a monster's effect that would destroy a spell or trap, for a card from the hand", () => {
  const FALCON = "Prime Material Falcon", foe = { monster: [FALCON], spell: ["Peace"], hand: ["Dud"] };
  const t = play({ monster: ["Sweeper"] }, foe, use("Sweeper"), `1 ${use(FALCON)}`);
  has(t, "grave", 0, "Sweeper");
  has(t, "spell", 1, "Peace");
  has(t, "grave", 1, "Dud");
  refuses(() => play({ monster: ["Sweeper"] }, { ...foe, hand: [] }, use("Sweeper"), `1 ${use(FALCON)}`));
  // A spell that would destroy one, then a monster's effect that would destroy a monster.
  refuses(() => play({ hand: [BROOM] }, foe, use(BROOM), `1 ${use(FALCON)}`));
  refuses(() => play({ monster: ["Slayer"] }, { ...foe, monster: [FALCON, "Small"] }, use("Slayer"), "card:Small", `1 ${use(FALCON)}`));
});

const REMOTE = "Remote Rebirth";
test("Remote Rebirth puts a monster from the other graveyard where a Link Monster points on their side", () => {
  const me = { monster: [["Pointer", { place: 5 }]] as const, spell: [set(REMOTE)] };
  const t = play(me, { grave: ["Huge"] }, use(REMOTE), "0 position:defence");
  has(t, "monster", 1, "Huge");
  const { state } = t.g.thing(t.find("Huge", "monster"))!;
  assert.deepEqual([state.place, state.pos], [3, "defence"]);
  refuses(() => play({ ...me, grave: ["Huge"] }, {}, use(REMOTE)));
  refuses(() => play({ ...me, monster: ["Small"] }, { grave: ["Huge"] }, use(REMOTE)));
  // One who cannot Special Summon cannot do it for the other side, but the other player's own vow does not matter.
  refuses(() => play({ ...me, spell: [set(REMOTE), "Vow"] }, { grave: ["Huge"] }, use(REMOTE)));
  has(play(me, { grave: ["Huge"], spell: ["Vow"] }, use(REMOTE)), "monster", 1, "Huge");
  // The place it points at is taken.
  refuses(() => play(me, { grave: ["Huge"], monster: [["Small", { place: 3 }]] }, use(REMOTE)));
});

test("a monster summoned to the other side was summoned by the player who did it", () => {
  const me = { monster: [["Pointer", { place: 5 }]] as const, spell: [set(REMOTE)] };
  assert.deepEqual(play(me, { grave: ["Huge"] }, use(REMOTE)).g.table.specials, [3, 0]);
  // So the other player's Maxx "C" draws for it, and one's own does not.
  const MAXX = "Maxx \"C\"";
  has(play(me, { grave: ["Huge"], hand: [MAXX] }, `1 ${use(MAXX)}`, "0 pass", use(REMOTE)), "hand", 1, "Small");
  has(play({ ...me, hand: [MAXX] }, { grave: ["Huge"] }, `0 ${use(MAXX)}`, "0 pass", use(REMOTE)), "hand", 0, "Small");
});

const DIVINER = "Dark Diviner";
test("Dark Diviner takes one DARK Tuner and exactly one other, an Insect", () => {
  has(play({ monster: ["Dark Tuner", "Beetle"], extra: [DIVINER] }, {}, `synchro:${DIVINER}`), "monster", 0, DIVINER);
  refuses(() => play({ monster: ["Light Tuner", "Beetle"], extra: [DIVINER] }, {}, `synchro:${DIVINER}`));
  refuses(() => play({ monster: ["Dark Tuner", "Imp"], extra: [DIVINER] }, {}, `synchro:${DIVINER}`));
  refuses(() => play({ monster: ["Dark Tuner", "Moth", "Moth", "Moth"], extra: [DIVINER] }, {}, `synchro:${DIVINER}`));
});

test("Dark Diviner brings a stronger monster down to its own ATK until the Battle Phase ends", () => {
  const t = new Table({ monster: [DIVINER] }, { monster: ["Huge"] }, CARDS);
  const strong = t.g.face(t.find("Huge", "monster")).atk!;
  t.turns(1, "battle", `${DIVINER} -> Huge`);
  // Neither side is hurt, and the other monster falls in the tie. The Diviner is not destroyed by battle.
  assert.ok(strong > 2000);
  assert.deepEqual(t.life, [8000, 8000]);
  has(t, "monster", 0, DIVINER);
  has(t, "grave", 1, "Huge", "Small", "Small", "Small");
  const kept = new Table({ monster: [DIVINER] },
    { monster: ["Huge"], spell: [set("Negate Attack")] }, CARDS);
  const seen: (number | null)[] = [];
  const { do: does } = kept.g;
  kept.g.do = function* (...events) {
    const done = yield* does.apply(kept.g, events);
    if (done.some((e) => (e.type === "phase" && e.name === "main 2") || e.type === "battle over")) {
      seen.push(kept.g.face(kept.find("Huge", "monster")).atk);
    }
    return done;
  };
  kept.turns(1, "battle", `${DIVINER} -> Huge`, "1 activate:Negate Attack");
  assert.deepEqual(seen, [2000, strong]);
});

test("Dark Diviner leaves a weaker monster alone, and sends three cards only for one of theirs it beat", () => {
  const t = play({ monster: [DIVINER] }, { monster: ["Small"] }, "battle", `${DIVINER} -> Small`);
  assert.deepEqual(t.life, [8000, 7000]);
  has(t, "grave", 1, "Small", "Small", "Small", "Small");
  has(play({ monster: [DIVINER, "Slayer"] }, { monster: ["Small"] }, use("Slayer"), "card:Small"), "grave", 1, "Small");
});

const BOLT = "Lightning, Dragon Ruler of Drafts", TEMPEST = "Tempest, Dragon Ruler of Storms";
test("Lightning is discarded with a Dragon or WIND monster to bring Tempest, which cannot attack that turn", () => {
  for (const other of ["Breeze", "Ember"]) {
    const t = play({ hand: [BOLT, other, "Small"], deck: [TEMPEST, "Small"] }, {}, use(BOLT));
    has(t, "monster", 0, TEMPEST);
    has(t, "grave", 0, BOLT, other);
  }
  const me = { hand: [BOLT, "Breeze"], deck: [TEMPEST, "Small", "Small"] };
  refuses(() => play(me, {}, use(BOLT), "battle", `${TEMPEST} -> player`));
  assert.equal(long(3, me, {}, use(BOLT), "0 end", "1 end", "battle", `${TEMPEST} -> player`).life[1], 5600);
});

test("Lightning needs the right monster beside it and Tempest in the deck, and works once a turn", () => {
  refuses(() => play({ hand: [BOLT, "Small"], deck: [TEMPEST, "Small"] }, {}, use(BOLT)));
  refuses(() => play({ hand: [BOLT, "Breeze"] }, {}, use(BOLT)));
  refuses(() => play({ hand: [BOLT, BOLT, "Breeze", "Breeze"], deck: [TEMPEST, TEMPEST, "Small"] }, {}, use(BOLT), "card:Breeze", use(BOLT)));
});

const DRUID = "Aurkus, Lightsworn Druid", PAGE = "Lightsworn Page";
test("while the Druid is face-up, neither player can target a Lightsworn monster, on the field or in a graveyard", () => {
  refuses(() => play({ monster: ["Slayer"] }, { monster: [DRUID, PAGE] }, use("Slayer")));
  refuses(() => play({ hand: [REBORN], grave: [PAGE] }, { monster: [DRUID] }, use(REBORN)));
  refuses(() => play({ hand: [REBORN], grave: [PAGE], monster: [DRUID] }, {}, use(REBORN)));
  // Others can still be, as can a face-down one, and any once the Druid is face-down.
  has(play({ monster: ["Slayer"] }, { monster: [DRUID, "Small"] }, use("Slayer")), "monster", 1, DRUID);
  has(play({ monster: ["Slayer"] }, { monster: [DRUID, set(PAGE)] }, use("Slayer")), "monster", 1, DRUID);
  has(play({ hand: [REBORN], grave: [PAGE] }, { monster: [set(DRUID)] }, use(REBORN)), "monster", 0, PAGE);
});

test("the Druid does not stop effects that do not target", () => {
  has(play({ hand: ["Dark Hole"] }, { monster: [DRUID, PAGE] }, use("Dark Hole")), "monster", 1);
});

test("the Druid sends two cards from the deck at the end of each of its player's turns only", () => {
  has(long(2, { monster: [guard(DRUID)] }, {}), "grave", 0, "Small", "Small");
});
