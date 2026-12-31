// Monsters that answer from the hand, and the other cards beside them.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Player, Zone } from "../ygo/types.ts";
import type { Start } from "./ygo-table.ts";
import { Table, set } from "./ygo-table.ts";
import { CARDS } from "./ygo-hands-cards.ts";

const play = (me: Start, foe: Start, ...choices: string[]): Table => new Table(me, foe, CARDS).turns(1, ...choices);
const long = (turns: number, me: Start, foe: Start, ...choices: string[]): Table =>
  new Table(me, foe, CARDS).turns(turns, ...choices);
const refuses = (run: () => unknown) => assert.throws(run, /never came up/);
const has = (t: Table, zone: Zone, player: Player, ...names: string[]) =>
  assert.deepEqual(t.g.all(zone).filter((id) => t.g.thing(id)!.controller === player)
    .map((id) => t.g.known(id).card).toSorted(), names.toSorted());
const use = (name: string) => `activate:${name}`;
const yes = (name: string) => `yes:use ${name}`;

const MAXX = "Maxx \"C\"", GUIDE = "Tour Guide From the Underworld", OGRE = "Ghost Ogre & Snow Rabbit";
const DROLL = "Droll & Lock Bird", CALLED = "Called by the Grave", TRAG = "Tragoedia", POT = "Pot of Desires";
const REBORN = "Monster Reborn", SEARCH = "Reinforcement of the Army", CALL = "Gottoms' Emergency Call";
const theirs = (name: string) => `1 ${use(name)}`;

// Maxx "C" ---------------------------------------------------------------------

test("Maxx \"C\" draws once for each Special Summon of the other player", () => {
  const t = play({ hand: [REBORN, REBORN], grave: ["Huge", "Huge"] }, { hand: [MAXX] },
    theirs(MAXX), use(REBORN), use(REBORN));
  has(t, "hand", 1, "Small", "Small");
});

test("Maxx \"C\" draws nothing for a Normal Summon, or for its own player's Special Summon", () => {
  has(play({ hand: ["Imp"] }, { hand: [MAXX] }, theirs(MAXX), "summon:Imp"), "hand", 1);
  // The one card is the draw for the turn.
  has(play({ hand: [MAXX, REBORN], grave: ["Huge"] }, {}, use(MAXX), use(REBORN)), "hand", 0, "Small");
});

test("Maxx \"C\" draws one card for monsters summoned by the same effect", () => {
  const t = play(
    { monster: ["X-Saber Airbellum"], spell: [set(CALL)], grave: ["XX-Saber Boggart Knight", "XX-Saber Emmersblade"] },
    { hand: [MAXX] }, use(CALL), theirs(MAXX));
  assert.equal(t.names("monster", 0).length, 3);
  has(t, "hand", 1, "Small");
});

test("Maxx \"C\" is over with the turn, and only one can be used in a turn", () => {
  const t = long(3, { hand: [REBORN], grave: ["Huge"] }, { hand: [MAXX] }, theirs(MAXX), "0 end", "1 end", use(REBORN));
  // Only the draw of the other player's own turn.
  has(t, "hand", 1, "Small");
  refuses(() => play({}, { hand: [MAXX, MAXX] }, theirs(MAXX), theirs(MAXX)));
});

// Tour Guide ---------------------------------------------------------------------

test("Tour Guide brings a Level 3 Fiend from the hand or deck when Normal Summoned", () => {
  has(play({ hand: [GUIDE], deck: ["Imp", "Small"] }, {}, `summon:${GUIDE}`, yes(GUIDE)), "monster", 0, GUIDE, "Imp");
  has(play({ hand: [GUIDE, "Imp"] }, {}, `summon:${GUIDE}`, yes(GUIDE)), "monster", 0, GUIDE, "Imp");
  // Nothing of Level 3, then a Level 3 that is no Fiend.
  refuses(() => play({ hand: [GUIDE], deck: ["Small", "Small"] }, {}, `summon:${GUIDE}`, yes(GUIDE)));
  refuses(() => play({ hand: [GUIDE], deck: ["Cub", "Cub"] }, {}, `summon:${GUIDE}`, yes(GUIDE)));
  refuses(() => play({ hand: [REBORN], grave: [GUIDE], deck: ["Imp", "Imp"] }, {}, use(REBORN), yes(GUIDE)));
});

test("what Tour Guide brings has no effect on the field", () => {
  const t = play({ hand: [GUIDE], deck: ["Imp Hunter", "Small"] }, { monster: ["Huge"] },
    `summon:${GUIDE}`, yes(GUIDE), "position:attack", use("Imp Hunter"));
  has(t, "monster", 1, "Huge");
  has(t, "monster", 0, GUIDE, "Imp Hunter");
  // The same effect works when it came another way.
  has(play({ monster: ["Imp Hunter"] }, { monster: ["Huge"] }, use("Imp Hunter")), "monster", 1);
});

test("what Tour Guide brings cannot be used as Synchro Material", () => {
  has(play({ monster: [GUIDE, "Imp Tuner"], extra: ["Six"] }, {}, "synchro:Six"), "monster", 0, "Six");
  refuses(() => play({ hand: [GUIDE], deck: ["Imp Tuner", "Small"], extra: ["Six"] }, {},
    `summon:${GUIDE}`, yes(GUIDE), "synchro:Six"));
});

// Ghost Ogre ---------------------------------------------------------------------

test("Ghost Ogre destroys a monster that used its effect on the field, which still resolves", () => {
  const t = play({ monster: ["Zapper"] }, { monster: ["Huge"], hand: [OGRE] }, use("Zapper"), theirs(OGRE));
  has(t, "grave", 0, "Zapper");
  has(t, "grave", 1, "Huge", OGRE);
});

test("Ghost Ogre can be used from the field, and a Continuous Spell it destroys then does nothing", () => {
  const t = play({ spell: ["Engine"] }, { monster: ["Huge", OGRE] }, use("Engine"), "card:Huge", theirs(OGRE));
  has(t, "grave", 0, "Engine");
  has(t, "grave", 1, OGRE);
});

test("Ghost Ogre does not answer a card being activated, or a monster that left as its cost", () => {
  refuses(() => play({ hand: ["Pot of Greed"] }, { hand: [OGRE] }, use("Pot of Greed"), theirs(OGRE)));
  refuses(() => play({ monster: ["Exiled Force"] }, { monster: ["Huge"], hand: [OGRE] },
    use("Exiled Force"), theirs(OGRE)));
});

test("Ghost Ogre works once a turn", () => {
  const twice = (...last: string[]) => play({ monster: ["Zapper", "Zapper"] }, { monster: ["Huge", "Huge"], hand: [OGRE, OGRE] },
    use("Zapper"), "card:Huge", theirs(OGRE), use("Zapper"), ...last);
  has(twice(), "grave", 0, "Zapper");
  refuses(() => twice(theirs(OGRE)));
});

// Summons whose materials were holding off a rule --------------------------------

test("using Jinzo as material brings Vanity's Emptiness back, and nothing is summoned", () => {
  const t = play({ monster: ["Jinzo"], spell: ["Vanity's Emptiness"], extra: ["Linker"] }, {}, "link:Linker");
  has(t, "monster", 0);
  has(t, "extra", 0, "Linker");
});

// Ash Blossom ---------------------------------------------------------------------

const ASH = "Ash Blossom & Joyous Spring", TENKI = "Fire Formation - Tenki";

test("Ash Blossom negates drawing, searching and summoning from the deck", () => {
  has(play({ hand: ["Pot of Greed"] }, { hand: [ASH] }, use("Pot of Greed"), theirs(ASH)), "hand", 0, "Small");
  const searched = play({ hand: [SEARCH], deck: ["Fighter", "Small"] }, { hand: [ASH] }, use(SEARCH), theirs(ASH));
  has(searched, "hand", 0, "Small");
  has(searched, "grave", 0, SEARCH);
  has(play({ hand: [GUIDE], deck: ["Imp", "Small"] }, { hand: [ASH] }, `summon:${GUIDE}`, yes(GUIDE), theirs(ASH)),
    "monster", 0, GUIDE);
});

test("Ash Blossom does not answer what takes nothing from the deck, and works once a turn", () => {
  refuses(() => play({ hand: [REBORN], grave: ["Huge"] }, { hand: [ASH] }, use(REBORN), theirs(ASH)));
  refuses(() => play({ hand: ["Dark Hole"] }, { monster: ["Small"], hand: [ASH] }, use("Dark Hole"), theirs(ASH)));
  const twice = (...last: string[]) => play({ hand: ["Pot of Greed", "Pot of Greed"] }, { hand: [ASH, ASH] },
    use("Pot of Greed"), theirs(ASH), use("Pot of Greed"), ...last);
  has(twice(), "hand", 1, ASH);
  refuses(() => twice(theirs(ASH)));
});

test("a Continuous Spell whose effect is negated stays, and what it does while it is there goes on", () => {
  // The monster that would be added is a Beast-Warrior, so it would gain ATK itself.
  const t = play({ hand: [TENKI], monster: ["XX-Saber Boggart Knight"] }, { hand: [ASH] }, use(TENKI), theirs(ASH));
  has(t, "spell", 0, TENKI);
  assert.equal(t.g.face(t.find("XX-Saber Boggart Knight", "monster")).atk, 1800);
});

// Ghost Belle ----------------------------------------------------------------------

const BELLE = "Ghost Belle & Haunted Mansion";

test("Ghost Belle negates the activation of what takes from a graveyard", () => {
  const t = play({ hand: [REBORN], grave: ["Huge"] }, { hand: [BELLE] }, use(REBORN), theirs(BELLE));
  has(t, "monster", 0);
  has(t, "grave", 0, "Huge", REBORN);
  // A card whose activation is negated leaves the field, even one that would have stayed.
  const stayed = play({ spell: [set("Call of the Haunted")], grave: ["Huge"] }, { hand: [BELLE] },
    use("Call of the Haunted"), theirs(BELLE));
  has(stayed, "spell", 0);
  has(stayed, "grave", 0, "Huge", "Call of the Haunted");
});

test("Ghost Belle does not answer what leaves graveyards alone, and works once a turn", () => {
  refuses(() => play({ hand: ["Pot of Greed"] }, { hand: [BELLE] }, use("Pot of Greed"), theirs(BELLE)));
  const twice = (...last: string[]) => play({ hand: [REBORN, REBORN], grave: ["Huge"] }, { hand: [BELLE, BELLE] },
    use(REBORN), theirs(BELLE), use(REBORN), ...last);
  has(twice(), "monster", 0, "Huge");
  refuses(() => twice(theirs(BELLE)));
});

test("Ghost Belle works in the damage step", () => {
  const t = play({ monster: ["Goyo Guardian"] }, { monster: ["Small"], hand: [BELLE] },
    "battle", "Goyo Guardian -> Small", "yes:use Goyo Guardian", theirs(BELLE));
  has(t, "monster", 0, "Goyo Guardian");
  has(t, "grave", 1, "Small", BELLE);
});

// Droll & Lock Bird --------------------------------------------------------------

test("after Droll & Lock Bird no card can be added from a deck to a hand", () => {
  // Card Trooper draws as it is destroyed, whether or not that can happen.
  const me = { monster: ["Card Trooper"], hand: [SEARCH, "Dark Hole", SEARCH], deck: ["Fighter", "Fighter", "Fighter"] };
  has(play(me, {}, use(SEARCH), use("Dark Hole")), "hand", 0, "Fighter", "Fighter", "Fighter", SEARCH);
  const t = play(me, { hand: [DROLL] }, use(SEARCH), theirs(DROLL), use("Dark Hole"));
  has(t, "hand", 0, "Fighter", "Fighter", SEARCH);
  refuses(() => play(me, { hand: [DROLL] }, use(SEARCH), theirs(DROLL), use(SEARCH)));
});

test("Droll & Lock Bird answers the other player's added cards only, and not the draw for the turn", () => {
  refuses(() => play({}, { hand: [DROLL] }, theirs(DROLL)));
  refuses(() => play({ hand: [DROLL, "Pot of Greed"] }, {}, use("Pot of Greed"), use(DROLL)));
});

test("Droll & Lock Bird is over with the turn", () => {
  const t = long(2, { hand: ["Pot of Greed"] }, { hand: [DROLL] }, use("Pot of Greed"), theirs(DROLL));
  has(t, "hand", 1, "Small");
});

// Called by the Grave ------------------------------------------------------------

test("Called by the Grave banishes the monster and negates the effect it already activated", () => {
  has(play({ hand: [REBORN], grave: ["Huge"] }, { hand: [MAXX] }, theirs(MAXX), use(REBORN)), "hand", 1, "Small");
  const t = play({ hand: [CALLED, REBORN], grave: ["Huge"] }, { hand: [MAXX] }, theirs(MAXX), use(CALLED), use(REBORN));
  has(t, "banished", 1, MAXX);
  has(t, "hand", 1);
});

test("Called by the Grave negates what another copy activates later", () => {
  const t = play({ hand: [CALLED, REBORN], grave: ["Huge"] }, { hand: [MAXX], grave: [MAXX] },
    use(CALLED), use(REBORN), theirs(MAXX));
  has(t, "grave", 1, MAXX);
  has(t, "hand", 1);
});

test("Called by the Grave negates monsters of that name on the field until the next turn is over", () => {
  const zapped = (turns: number, ...choices: string[]) =>
    long(turns, { hand: [CALLED], monster: ["Zapper"] }, { monster: ["Huge"], grave: ["Zapper"] }, use(CALLED), ...choices);
  has(zapped(1, use("Zapper")), "monster", 1, "Huge");
  has(zapped(3, "0 end", "1 end", use("Zapper")), "monster", 1);
  const next = long(2, { hand: [CALLED], monster: ["Huge"] }, { monster: ["Zapper"], grave: ["Zapper"] },
    use(CALLED), "0 end", theirs("Zapper"));
  has(next, "monster", 0, "Huge");
});

test("Called by the Grave takes away what a monster of that name does while it stays on the field", () => {
  const atk = (turns: number) => {
    const t = long(turns, { hand: [CALLED], monster: [TRAG] }, { grave: [TRAG] }, use(CALLED));
    return t.g.face(t.find(TRAG, "monster")).atk;
  };
  assert.equal(atk(1), null);
  assert.ok(atk(2)! > 0);
});

test("Called by the Grave takes a monster from the other player's graveyard only", () => {
  refuses(() => play({ hand: [CALLED], grave: ["Huge"] }, {}, use(CALLED)));
  refuses(() => play({ hand: [CALLED] }, { grave: ["Pot of Greed"] }, use(CALLED)));
});

// Tragoedia ----------------------------------------------------------------------

test("Tragoedia comes from the hand on battle damage only, with 600 ATK for each card held", () => {
  const t = play({ monster: ["Small"] }, { hand: [TRAG, "Imp", "Imp"] },
    "battle", "Small -> player", `1 ${yes(TRAG)}`, "1 position:attack");
  const id = t.find(TRAG, "monster");
  assert.equal(t.g.face(id).atk, 1200);
  assert.equal(t.g.face(id).def, 1200);
  refuses(() => play({ hand: ["Ookazi"] }, { hand: [TRAG] }, use("Ookazi"), `1 ${yes(TRAG)}`));
});

test("Tragoedia takes a monster of the level of the one it sends, for good", () => {
  const t = long(2, { monster: [TRAG], hand: ["Imp"] }, { monster: ["Huge", "Imp Tuner"] }, use(TRAG));
  has(t, "monster", 0, TRAG, "Imp Tuner");
  has(t, "grave", 0, "Imp");
  refuses(() => play({ monster: [TRAG], hand: ["Imp"] }, { monster: ["Huge"] }, use(TRAG)));
});

test("Tragoedia can take the level of a monster in your graveyard", () => {
  const me = { monster: [TRAG, "Imp Tuner"], grave: ["Imp"], extra: ["Six"] };
  has(play(me, {}, use(TRAG), "synchro:Six"), "monster", 0, "Six");
  refuses(() => play(me, {}, "synchro:Six"));
});

// Pot of Desires -----------------------------------------------------------------

test("Pot of Desires banishes ten cards face-down and draws two", () => {
  const t = play({ hand: [POT], deck: Array(13).fill("Small") }, {}, use(POT));
  has(t, "banished", 0, ...Array<string>(10).fill("Small"));
  assert.ok(t.g.all("banished").every((id) => t.g.thing(id)!.state.down));
  assert.equal(t.names("hand", 0).length, 3);
});

test("Pot of Desires needs twelve cards in the deck, and only one can be activated in a turn", () => {
  // The draw for the turn leaves eleven.
  refuses(() => play({ hand: [POT], deck: Array(12).fill("Small") }, {}, use(POT)));
  refuses(() => play({ hand: [POT, POT], deck: Array(30).fill("Small") }, {}, use(POT), use(POT)));
});
