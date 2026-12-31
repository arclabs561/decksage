// The well-known cards, and the rules that came with them.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Player, Zone } from "../ygo/types.ts";
import type { Start } from "./ygo-table.ts";
import { Table, guard, set } from "./ygo-table.ts";
import { CARDS } from "./ygo-staples-cards.ts";

const table = (me: Start, foe: Start = {}): Table => new Table(me, foe, CARDS);
const play = (me: Start, foe: Start, ...choices: string[]): Table => table(me, foe).turns(1, ...choices);
const refuses = (run: () => unknown) => assert.throws(run, /never came up/);
/** Which cards these are, even face-down ones. */
const has = (t: Table, zone: Zone, player: Player, ...names: string[]) =>
  assert.deepEqual(t.g.all(zone).filter((id) => t.g.thing(id)!.controller === player)
    .map((id) => t.g.known(id).card).toSorted(), names.toSorted());
/** Activates a card from the hand on the first turn. */
const cast = (card: string, me: Start = {}, foe: Start = {}, ...choices: string[]): Table =>
  play({ ...me, hand: [card, ...(me.hand ?? [])] }, foe, `activate:${card}`, ...choices);

test("cards that destroy everything on one side or both", () => {
  const me = { monster: ["Small"], spell: [set("Jar of Greed")] };
  const foe = { monster: ["Middle", set("Wall")], spell: ["Messenger of Peace", set("Waboku")] };
  has(cast("Raigeki", me, foe), "monster", 1);
  has(cast("Raigeki", me, foe), "monster", 0, "Small");
  has(cast("Dark Hole", me, foe), "monster", 0);
  has(cast("Heavy Storm", me, foe), "spell", 0);
  has(cast("Harpie's Feather Duster", me, foe), "spell", 0, "Jar of Greed");
  has(cast("Harpie's Feather Duster", me, foe), "spell", 1);
  for (const card of ["Raigeki", "Dark Hole", "Heavy Storm", "Harpie's Feather Duster"]) refuses(() => cast(card));
});

test("cards that pick the strongest or weakest face-up monster", () => {
  const foe = { monster: ["Small", guard("Wall"), set("Huge")] };
  has(cast("Smashing Ground", {}, foe), "grave", 1, "Wall");
  has(cast("Fissure", {}, foe), "grave", 1, "Wall");
  has(cast("Hammer Shot", {}, foe), "grave", 1, "Small");
  has(cast("Lightning Vortex", { hand: ["Small"] }, foe), "monster", 1, "Huge");
});

test("Dark Magician's spells need him face-up", () => {
  const foe = { monster: ["Huge"], spell: [set("Waboku")] };
  has(cast("Dark Magic Attack", { monster: ["Dark Magician"] }, foe), "spell", 1);
  has(cast("Thousand Knives", { monster: ["Dark Magician"] }, foe), "monster", 1);
  refuses(() => cast("Dark Magic Attack", { monster: [set("Dark Magician")] }, foe));
  refuses(() => cast("Thousand Knives", { monster: [set("Dark Magician")] }, foe));
});

test("drawing needs enough cards in the deck", () => {
  const hand = (card: string, deck: number, ...rest: string[]) =>
    cast(card, { hand: rest, deck: Array(deck).fill("Middle") }).names("hand", 0).length;
  // One of the cards in the deck is drawn at the start of the turn.
  assert.equal(hand("Pot of Greed", 3), 3);
  refuses(() => hand("Pot of Greed", 2));
  assert.equal(hand("Graceful Charity", 4), 2);
  refuses(() => hand("Graceful Charity", 3));
  assert.equal(hand("Card Destruction", 4, "Small", "Small"), 3);
  refuses(() => hand("Card Destruction", 3, "Small", "Small"));
  assert.equal(cast("Upstart Goblin").life[1], 9000);
});

test("Allure of Darkness banishes a DARK monster, or loses the whole hand", () => {
  has(cast("Allure of Darkness", { deck: Array(9).fill("Middle") }), "banished", 0, "Middle");
  const none = cast("Allure of Darkness", { hand: ["Light"], deck: Array(9).fill("Light") });
  has(none, "hand", 0);
  has(none, "grave", 0, "Allure of Darkness", "Light", "Light", "Light", "Light");
});

test("Hand Destruction has each player pick two cards", () => {
  const t = cast("Hand Destruction", { hand: ["Small", "Huge"] }, { hand: ["Wall", "Huge", "Middle"] },
    "0 card:Huge", "1 card:Middle");
  assert.equal(t.names("hand", 0).length, 3);
  assert.equal(t.names("hand", 1).length, 3);
  assert.ok(t.names("grave", 1).includes("Middle"));
  refuses(() => cast("Hand Destruction", {}, { hand: ["Wall", "Wall"] }));
});

test("a spell in the hand cannot be its own cost", () => {
  const foe = { monster: ["Small"], spell: [set("Waboku")] };
  // The card drawn for the turn is the only other one, so it pays, unless it is set first.
  refuses(() => play({ hand: ["Lightning Vortex"], deck: ["Waboku"] }, foe, "set:Waboku", "activate:Lightning Vortex"));
  has(cast("Lightning Vortex", { deck: ["Middle"] }, foe), "grave", 0, "Lightning Vortex", "Middle");
  has(cast("Twin Twisters", { deck: ["Middle"] }, foe), "grave", 0, "Middle", "Twin Twisters");
});

test("Nobleman of Crossout banishes, and takes every copy of a Flip monster from both decks", () => {
  const deck = ["Hane-Hane", "Small", "Small"];
  const t = cast("Nobleman of Crossout", { deck }, { monster: [set("Hane-Hane")], deck });
  has(t, "banished", 0, "Hane-Hane");
  has(t, "banished", 1, "Hane-Hane", "Hane-Hane");
  const other = cast("Nobleman of Crossout", {}, { monster: [set("Wall")], deck: ["Wall", "Small"] });
  has(other, "banished", 1, "Wall");
});

test("De-Spell only destroys spells, and Remove Trap only face-up traps", () => {
  has(cast("De-Spell", {}, { spell: [set("Waboku")] }), "spell", 1, "Waboku");
  has(cast("De-Spell", {}, { spell: [set("Raigeki")] }), "spell", 1);
  refuses(() => cast("De-Spell", {}, { spell: ["Gravity Bind"] }));
  has(cast("Remove Trap", {}, { spell: ["Gravity Bind"] }), "spell", 1);
  refuses(() => cast("Remove Trap", {}, { spell: [set("Waboku")] }));
});

test("Cosmic Cyclone costs 1000 and banishes", () => {
  const t = cast("Cosmic Cyclone", {}, { spell: ["Gravity Bind"] });
  has(t, "banished", 1, "Gravity Bind");
  assert.equal(t.life[0], 7000);
  refuses(() => cast("Cosmic Cyclone", { life: 900 }, { spell: ["Gravity Bind"] }));
});

test("Monster Reborn takes from either graveyard, and Premature Burial from yours", () => {
  has(cast("Monster Reborn", {}, { grave: ["Huge"] }), "monster", 0, "Huge");
  refuses(() => cast("Premature Burial", {}, { grave: ["Huge"] }));
  const lost = cast("Premature Burial", { grave: ["Huge"] }, { spell: [set("Mystical Space Typhoon")] },
    "1 pass", "1 activate:Mystical Space Typhoon");
  has(lost, "monster", 0);
  assert.equal(lost.life[0], 7200);
  const hidden = cast("Premature Burial", { grave: ["Huge"], hand: ["Book of Moon"] }, {}, "activate:Book of Moon");
  has(hidden, "spell", 0);
  assert.equal(hidden.names("monster", 0).length, 1);
});

test("Change of Heart lasts until the End Phase, even if the monster is turned face-down", () => {
  const taken = cast("Change of Heart", {}, { monster: ["Huge"] }, "battle", "Huge -> player");
  assert.equal(taken.life[1], 5000);
  has(taken, "monster", 1, "Huge");
  const hidden = cast("Change of Heart", { hand: ["Book of Moon", "Small", "Dark Magician"], monster: ["Small"] },
    { monster: ["Huge"] }, "activate:Book of Moon", "card:Huge", "summon:Dark Magician");
  has(hidden, "grave", 1, "Huge");
  refuses(() => cast("Change of Heart", { monster: Array(5).fill("Small") }, { monster: ["Huge"] }));
});

test("turning a monster face-down ends the attack it is making and what was done to it", () => {
  const stopped = play({ monster: ["Huge"] }, { monster: ["Small"], spell: [set("Book of Moon")] },
    "battle", "Huge -> Small", "1 activate:Book of Moon", "1 card:Huge");
  has(stopped, "monster", 1, "Small");
  refuses(() => cast("Book of Moon", {}, { monster: [set("Wall")] }));
  const t = cast("Forbidden Chalice", { hand: ["Book of Moon"], monster: ["Small"] }, {},
    "0 pass", "activate:Book of Moon", "flip:Small", "battle", "Small -> player");
  assert.equal(t.life[1], 7000);
});

test("Forbidden Chalice adds 400 ATK and negates", () => {
  const foe = { monster: ["Jinzo"], spell: [set("Waboku")] };
  const me = { monster: ["Huge"] };
  assert.equal(cast("Forbidden Chalice", me, foe, "card:Huge", "battle", "Huge -> Jinzo").life[1], 7100);
  const t = cast("Forbidden Chalice", me, foe, "card:Jinzo", "battle", "Huge -> Jinzo", "1 activate:Waboku");
  assert.equal(t.life[1], 8000);
});

test("cards that turn monsters face-up set off their flip effects", () => {
  const me = { monster: ["Small"] };
  has(cast("Stop Defense", me, { monster: [set("Man-Eater Bug")] }), "monster", 0);
  has(cast("Book of Taiyou", me, { monster: [set("Man-Eater Bug")] }), "monster", 0);
  refuses(() => cast("Stop Defense", me, { monster: ["Small"] }));
});

test("cards that look for a card in the deck", () => {
  has(cast("Reinforcement of the Army", { deck: ["Fighter", "Small"] }), "hand", 0, "Fighter", "Small");
  has(cast("Terraforming", { deck: ["Meadow", "Small"] }), "hand", 0, "Meadow", "Small");
  has(cast("Foolish Burial", { deck: ["Huge", "Small"] }), "grave", 0, "Foolish Burial", "Huge");
  refuses(() => cast("Reinforcement of the Army"));
  refuses(() => cast("Terraforming"));
  refuses(() => cast("Foolish Burial", { deck: ["Waboku", "Waboku"] }));
});

test("cards that change life", () => {
  const life = (card: string) => cast(card).life;
  assert.deepEqual(life("Ookazi"), [8000, 7200]);
  assert.deepEqual(life("Hinotama"), [8000, 7500]);
  assert.deepEqual(life("Tremendous Fire"), [7500, 7000]);
  assert.deepEqual(life("Dian Keto the Cure Master"), [9000, 8000]);
  assert.deepEqual(play({ monster: ["Small", "Small"] }, { spell: [set("Just Desserts")] }, "1 activate:Just Desserts").life, [7000, 8000]);
});

test("Equip Spells count what their owner has", () => {
  const atk = (card: string, me: Start) => {
    const others = me.monster ?? [];
    const t = cast(card, { ...me, monster: ["Small", ...others] }, {}, ...(others.length ? ["card:Small"] : []));
    return t.g.face(t.find("Small", "monster"));
  };
  assert.deepEqual([atk("Mage Power", { spell: [set("Waboku")] })].map((f) => [f.atk, f.def]), [[2000, 2000]]);
  assert.deepEqual([atk("United We Stand", { monster: ["Middle", set("Wall")] })].map((f) => [f.atk, f.def]), [[2600, 2600]]);
  assert.equal(atk("Black Pendant", { monster: ["Middle"] }).atk, 1500);
  const gone = cast("Black Pendant", { monster: ["Small"], hand: ["Heavy Storm"] }, {}, "activate:Heavy Storm");
  assert.equal(gone.life[1], 7500);
});

test("Messenger of Peace stops strong monsters, and leaves if it is not paid for", () => {
  const foe = { spell: ["Messenger of Peace"] };
  refuses(() => play({ monster: ["Middle"] }, foe, "battle", "Middle -> player"));
  assert.ok(play({ monster: ["Small"] }, foe, "battle", "Small -> player"));
  assert.equal(play(foe, {}, "yes").life[0], 7900);
  has(play(foe, {}), "spell", 0);
  has(play({ ...foe, life: 50 }, {}), "spell", 0);
});

const attacked = (card: string, ...more: string[]): Table =>
  play({ monster: ["Huge", "Middle"] }, { monster: ["Small"], spell: [set(card)] },
    "battle", "Huge -> Small", `1 activate:${card}`, ...more);

test("traps that answer an attack", () => {
  has(attacked("Mirror Force"), "monster", 0);
  has(attacked("Sakuretsu Armor"), "grave", 0, "Huge");
  has(attacked("Dimensional Prison"), "banished", 0, "Huge");
  assert.deepEqual(attacked("Magic Cylinder").life, [5000, 8000]);
  assert.equal(attacked("Waboku").life[1], 8000);
  for (const card of ["Mirror Force", "Sakuretsu Armor", "Magic Cylinder", "Negate Attack"]) {
    refuses(() => play({ monster: ["Huge"] }, { spell: [set(card)] }, `1 activate:${card}`));
  }
});

test("a negated attack is over, and Negate Attack ends the Battle Phase too", () => {
  has(attacked("Magic Cylinder"), "monster", 1, "Small");
  has(attacked("Magic Cylinder", "Middle -> Small"), "monster", 1);
  has(attacked("Negate Attack"), "monster", 1, "Small");
  refuses(() => attacked("Negate Attack", "Middle -> Small"));
});

test("Threatening Roar stops attacks for a turn", () => {
  const foe = { spell: [set("Threatening Roar")] };
  refuses(() => play({ monster: ["Huge"] }, foe, "1 activate:Threatening Roar", "Huge -> player"));
});

test("Trap Hole wants a Normal or Flip Summon of 1000 ATK or more", () => {
  const foe = { spell: [set("Trap Hole")] };
  const hole = "1 activate:Trap Hole";
  has(play({ hand: ["Small"] }, foe, "summon:Small", hole), "monster", 0);
  has(play({ monster: [set("Small")] }, foe, "flip:Small", hole), "monster", 0);
  refuses(() => play({ hand: ["Wall"] }, foe, "summon:Wall", hole));
  refuses(() => play({ hand: ["Small"] }, foe, "set:Small", hole));
  refuses(() => cast("Monster Reborn", { grave: ["Huge"] }, foe, hole));
  refuses(() => play({ hand: ["Small"] }, foe, "summon:Small", "1 pass", hole));
  refuses(() => play({ hand: ["Small"], spell: [set("Trap Hole")] }, {}, "summon:Small", "0 activate:Trap Hole"));
});

test("Torrential Tribute answers any summon but a set", () => {
  const foe = { monster: ["Huge"], spell: [set("Torrential Tribute")] };
  const wave = "1 activate:Torrential Tribute";
  has(play({ hand: ["Small"] }, foe, "summon:Small", wave), "monster", 1);
  has(cast("Monster Reborn", { grave: ["Huge"] }, foe, wave), "monster", 0);
  refuses(() => play({ hand: ["Small"] }, foe, "set:Small", wave));
});

test("Dust Tornado lets its player set a card, which has to wait", () => {
  const me = { spell: [set("Dust Tornado")], hand: ["Jar of Greed"] };
  const foe = { spell: ["Gravity Bind"] };
  has(play(me, foe, "activate:Dust Tornado", "yes"), "spell", 0, "Jar of Greed");
  refuses(() => play(me, foe, "activate:Dust Tornado", "yes", "activate:Jar of Greed"));
  has(play(me, foe, "activate:Dust Tornado", "no"), "hand", 0, "Jar of Greed", "Small");
});

test("Ring of Destruction hurts its owner first", () => {
  const ring = (me: Start, life = 8000) =>
    play(me, { spell: [set("Ring of Destruction")], life }, "1 activate:Ring of Destruction");
  assert.deepEqual(ring({ monster: ["Huge"] }).life, [5000, 5000]);
  assert.deepEqual(ring({ monster: ["Huge"] }, 2000).life, [8000, 0]);
  refuses(() => ring({ monster: ["Huge"], life: 2900 }));
  refuses(() => play({ spell: [set("Ring of Destruction")] }, { monster: ["Huge"] }, "activate:Ring of Destruction"));
});

test("Counter Traps answer only what they name", () => {
  const foe = (card: string): Start => ({ spell: [set(card)], hand: ["Small"] });
  const stops = (card: string, me: Start, ...choices: string[]) => play(me, foe(card), ...choices, `1 activate:${card}`);
  const jar = { spell: [set("Jar of Greed")] };
  const pot = { hand: ["Pot of Greed"] };
  assert.equal(stops("Seven Tools of the Bandit", jar, "activate:Jar of Greed").names("hand", 0).length, 1);
  refuses(() => stops("Seven Tools of the Bandit", pot, "activate:Pot of Greed"));
  assert.equal(stops("Magic Jammer", pot, "activate:Pot of Greed").names("hand", 0).length, 1);
  refuses(() => stops("Magic Jammer", jar, "activate:Jar of Greed"));
  assert.ok(stops("Magic Jammer", { hand: ["Low"] }, "activate:Low"));
  assert.equal(stops("Dark Bribe", pot, "activate:Pot of Greed").names("hand", 0).length, 2);
  refuses(() => stops("Solemn Strike", pot, "activate:Pot of Greed"));
});

test("Solemn Strike stops Special Summons and monster effects", () => {
  const foe = { monster: ["Huge"], spell: [set("Solemn Strike")] };
  const strike = "1 activate:Solemn Strike";
  has(play({ hand: ["Cyber Dragon"] }, foe, "special summon:Cyber Dragon", strike), "grave", 0, "Cyber Dragon");
  const bug = play({ monster: [set("Man-Eater Bug")] }, foe, "flip:Man-Eater Bug", "card:Huge", strike);
  has(bug, "monster", 1, "Huge");
  assert.equal(bug.life[1], 6500);
  refuses(() => play({ hand: ["Small"] }, foe, "summon:Small", strike));
});

test("Royal Decree negates every trap but itself", () => {
  const foe = { spell: ["Royal Decree", "Gravity Bind"] };
  assert.ok(play({ monster: ["Huge"] }, foe, "battle", "Huge -> player"));
  assert.equal(play({ spell: [set("Jar of Greed")] }, foe, "activate:Jar of Greed").names("hand", 0).length, 1);
  refuses(() => play({ monster: ["Huge"] }, { spell: ["Gravity Bind"] }, "battle", "Huge -> player"));
  assert.ok(play({ monster: ["Kuriboh"] }, { spell: ["Gravity Bind"] }, "battle", "Kuriboh -> player"));
});

test("monsters that bring another when they are beaten in battle", () => {
  const found = { "Mystic Tomato": "Small", "Shining Angel": "Light", "Giant Rat": "Giant Rat",
    "Mother Grizzly": "Mother Grizzly", "UFO Turtle": "UFO Turtle", "Flying Kamakiri #1": "Flying Kamakiri #1" };
  for (const [name, brings] of Object.entries(found)) {
    const deck = ["Huge", "Middle", brings];
    has(play({ monster: ["Huge"] }, { monster: [name], deck }, "battle", `Huge -> ${name}`, "1 yes"), "monster", 1, brings);
    refuses(() => play({ hand: ["Raigeki"] }, { monster: [name], deck }, "activate:Raigeki", "1 yes"));
  }
});

test("Witch of the Black Forest finds a card that cannot be used that turn", () => {
  const foe = { monster: ["Witch of the Black Forest"], deck: ["Kuriboh", "Huge"] };
  const fight = ["battle", "Huge -> Witch of the Black Forest"];
  has(play({ monster: ["Huge"] }, foe, ...fight), "hand", 1, "Kuriboh");
  refuses(() => play({ monster: ["Huge", "Small"] }, foe, ...fight, "Small -> player", "1 activate:Kuriboh"));
});

test("flip effects", () => {
  const flipped = (name: string, me: Start = {}, foe: Start = {}, ...choices: string[]) =>
    play({ ...me, monster: [set(name)] }, foe, `flip:${name}`, ...choices);
  has(flipped("Magician of Faith", { grave: ["Raigeki", "Waboku"], deck: ["Small"] }), "hand", 0, "Raigeki", "Small");
  has(flipped("Mask of Darkness", { grave: ["Raigeki", "Waboku"], deck: ["Small"] }), "hand", 0, "Small", "Waboku");
  const foe = { monster: ["Huge"] };
  has(flipped("Penguin Soldier", {}, foe, "yes", "card:Huge"), "hand", 1, "Huge");
  has(flipped("Penguin Soldier", {}, foe), "monster", 1, "Huge");
  has(flipped("Hane-Hane", {}, foe, "card:Huge"), "hand", 1, "Huge");
  has(flipped("Old Vindictive Magician", {}, foe), "grave", 1, "Huge");
  has(flipped("Night Assailant", {}, foe), "grave", 1, "Huge");
  const jar = flipped("Morphing Jar", { hand: ["Huge"] }, { hand: ["Wall"] });
  assert.deepEqual([jar.names("hand", 0).length, jar.names("hand", 1).length], [5, 5]);
  has(jar, "grave", 1, "Wall");
  has(flipped("Gravekeeper's Spy", { deck: ["Gravekeeper's Spy", "Small"] }), "monster", 0, "Gravekeeper's Spy", "Gravekeeper's Spy");
});

test("Night Assailant brings back another Flip monster when it leaves the hand", () => {
  const me = { hand: ["Night Assailant"], grave: ["Hane-Hane", "Night Assailant"], deck: ["Small"] };
  const t = cast("Lightning Vortex", me, { monster: ["Small"] }, "card:Night Assailant");
  has(t, "hand", 0, "Hane-Hane", "Small");
});

test("Cyber Dragon comes without a Normal Summon if only the other player has monsters", () => {
  const me = { hand: ["Cyber Dragon", "Small"] };
  const foe = { monster: ["Huge"] };
  has(play(me, foe, "special summon:Cyber Dragon", "summon:Small"), "monster", 0, "Cyber Dragon", "Small");
  refuses(() => play(me, {}, "special summon:Cyber Dragon"));
  refuses(() => play(me, foe, "summon:Small", "special summon:Cyber Dragon"));
});

test("Exiled Force needs something else to destroy", () => {
  has(play({ monster: ["Exiled Force"] }, { monster: ["Huge"] }, "activate:Exiled Force"), "grave", 1, "Huge");
  refuses(() => play({ monster: ["Exiled Force"] }, {}, "activate:Exiled Force"));
});

test("Breaker's counter is worth 300 ATK until it is used or he is hidden", () => {
  const name = "Breaker the Magical Warrior";
  const foe = { spell: [set("Waboku")] };
  const atk = (t: Table) => t.g.face(t.find(name, "monster")).atk;
  assert.equal(atk(play({ hand: [name] }, foe, `summon:${name}`)), 1800);
  const used = play({ hand: [name] }, foe, `summon:${name}`, `activate:${name}`);
  assert.equal(atk(used), 1500);
  has(used, "spell", 1);
  refuses(() => play({ hand: [name] }, { spell: [set("Waboku"), set("Waboku")] }, `summon:${name}`, `activate:${name}`, `activate:${name}`));
  const hidden = table({ hand: [name, "Book of Moon"] }).turns(3, `summon:${name}`, "0 pass", "activate:Book of Moon", "1 end", `0 flip:${name}`);
  assert.equal(atk(hidden), 1500);
});

test("D.D. Warrior Lady banishes both, and Wall of Illusion sends its attacker back", () => {
  const lady = play({ monster: ["Huge"] }, { monster: ["D.D. Warrior Lady"] }, "battle", "Huge -> D.D. Warrior Lady", "1 yes");
  has(lady, "banished", 0, "Huge");
  has(lady, "banished", 1, "D.D. Warrior Lady");
  refuses(() => play({ monster: ["D.D. Warrior Lady"] }, {}, "battle", "D.D. Warrior Lady -> player", "yes"));
  const wall = play({ monster: ["Huge"] }, { monster: ["Wall of Illusion"] }, "battle", "Huge -> Wall of Illusion");
  has(wall, "monster", 0);
  has(wall, "grave", 1, "Wall of Illusion");
  has(play({ monster: ["Kuriboh"] }, { monster: ["Wall of Illusion"] }, "battle", "Kuriboh -> Wall of Illusion"), "grave", 0, "Kuriboh");
  has(play({ monster: ["Wall of Illusion"] }, { monster: ["Small"] }, "battle", "Wall of Illusion -> Small"), "monster", 1, "Small");
});

test("Airknight Parshath hurts through a defender and draws for it", () => {
  const t = play({ monster: ["Airknight Parshath"] }, { monster: [guard("Small")] }, "battle", "Airknight Parshath -> Small");
  assert.deepEqual([t.life[1], t.names("hand", 0).length], [7100, 2]);
  const held = play({ monster: ["Airknight Parshath"] }, { monster: [guard("Wall")] }, "battle", "Airknight Parshath -> Wall");
  assert.deepEqual([held.life[1], held.names("hand", 0).length], [8000, 1]);
});

test("the monarchs act only when Tribute Summoned", () => {
  const rises = (name: string, foe: Start, ...choices: string[]) =>
    play({ monster: ["Small"], hand: [name] }, foe, `summon:${name}`, ...choices);
  const cards = { spell: [set("Waboku"), set("Jar of Greed")] };
  has(rises("Mobius the Frost Monarch", cards, "yes"), "spell", 1, "Jar of Greed");
  has(rises("Zaborg the Thunder Monarch", { monster: ["Huge"] }, "card:Huge"), "grave", 1, "Huge");
  assert.equal(rises("Thestalos the Firestorm Monarch", { hand: ["Huge"] }).life[1], 7300);
  assert.equal(rises("Thestalos the Firestorm Monarch", { hand: ["Waboku"] }).life[1], 8000);
  const raiza = rises("Raiza the Storm Monarch", { monster: ["Huge"] }, "card:Huge");
  assert.equal(raiza.g.face(raiza.g.zone("deck", 1).at(-1)!).name, "Huge");
  assert.equal(rises("Caius the Shadow Monarch", { monster: ["Huge"] }, "card:Huge").life[1], 7000);
  assert.equal(rises("Caius the Shadow Monarch", { monster: ["Light"] }, "card:Light").life[1], 8000);
  has(cast("Monster Reborn", { grave: ["Zaborg the Thunder Monarch"] }, { monster: ["Huge"] }), "monster", 1, "Huge");
});

test("Effect Veiler works in the other player's Main Phase", () => {
  const name = "Breaker the Magical Warrior";
  const t = play({ hand: [name] }, { hand: ["Effect Veiler"] }, `summon:${name}`, "1 activate:Effect Veiler");
  has(t, "grave", 1, "Effect Veiler");
  assert.equal(t.g.thing(t.find(name, "monster"))!.state.marks, undefined);
  refuses(() => play({ hand: ["Effect Veiler"] }, { monster: ["Jinzo"] }, "activate:Effect Veiler"));
  refuses(() => play({ monster: ["Jinzo", "Small"] }, { hand: ["Effect Veiler"] },
    "battle", "Jinzo -> player", "1 activate:Effect Veiler", "Small -> player"));
});

test("Number 39: Utopia stops attacks for a material, and falls if attacked without any", () => {
  const name = "Number 39: Utopia";
  const me = { monster: ["Small", "Middle"], extra: [name] };
  const make = [`xyz:${name}`, "position:attack", "1 battle"];
  const hit = `1 Huge -> ${name}`;
  const once = table(me, { monster: ["Huge"] }).turns(2, ...make, hit, "0 yes");
  has(once, "monster", 0, name);
  assert.equal(once.names("material", 0).length, 1);
  const spent = table(me, { monster: ["Huge", "Huge", "Huge"] }).turns(2, ...make, hit, "0 yes", hit, "0 yes", hit);
  assert.ok(spent.names("grave", 0).includes(name));
});

test("an answer at the end of the battle lets attacks go on, if the other player gave it", () => {
  const jar = { spell: [set("Jar of Greed")] };
  assert.equal(play({ monster: ["Huge"] }, jar, "battle", "0 end battle", "1 activate:Jar of Greed", "Huge -> player").life[1], 5000);
  refuses(() => play({ monster: ["Huge"], ...jar }, {}, "battle", "0 end battle", "0 activate:Jar of Greed", "Huge -> player"));
});

test("Gravity Bind stops an attack already declared, and Threatening Roar does not", () => {
  const answered = (card: string) =>
    play({ monster: ["Huge"] }, { spell: [set(card)] }, "battle", "Huge -> player", `1 activate:${card}`).life[1];
  assert.deepEqual([answered("Gravity Bind"), answered("Threatening Roar")], [8000, 5000]);
});

test("a negated Ring of Destruction does not count towards one activation a turn", () => {
  const rings = { spell: [set("Ring of Destruction"), set("Ring of Destruction")] };
  const ring = "1 activate:Ring of Destruction";
  assert.ok(play({ monster: ["Huge"], spell: [set("Solemn Judgment")] }, rings, ring, "0 activate:Solemn Judgment", ring));
  refuses(() => play({ monster: ["Huge", "Small"] }, rings, ring, ring));
});

test("the hand is cut to six again if a discard brings a card back", () => {
  const hand = ["Night Assailant", ...Array(6).fill("Small")];
  const t = play({ hand, grave: ["Hane-Hane"] }, {}, "card:Night Assailant");
  assert.equal(t.names("hand", 0).length, 6);
});

test("both players can respond again once a replay has a new target", () => {
  const foe = { monster: ["Small"], grave: ["Wall"], spell: [set("Call of the Haunted"), set("Book of Moon")] };
  const t = play({ monster: ["Huge"] }, foe, "battle", "Huge -> Small", "1 activate:Call of the Haunted",
    "0 Huge -> Small", "1 activate:Book of Moon", "1 card:Huge");
  assert.equal(t.life[1], 8000);
  has(t, "monster", 1, "Small", "Wall");
});

test("once per turn starts again for a monster turned face-down and up", () => {
  const name = "Raidraptor - Necro Vulture";
  const me = { monster: [name, "Raidraptor Stand-In", "Raidraptor Stand-In"], hand: ["Book of Moon"], grave: ["Rank-Up-Magic Stand-In", "Rank-Up-Magic Stand-In"] };
  const use = [`activate:${name}`, "card:Raidraptor Stand-In"];
  refuses(() => play(me, {}, ...use, ...use));
  assert.ok(play(me, {}, ...use, "0 pass", "activate:Book of Moon", `flip:${name}`, ...use));
});
