// The cards played most in tournaments in 2009 and 2010, and the rules that came with them.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Player, Zone } from "../ygo/types.ts";
import type { Start } from "./ygo-table.ts";
import { Table, guard, set } from "./ygo-table.ts";
import { CARDS, untried } from "./ygo-played-cards.ts";

const play = (me: Start, foe: Start, ...choices: string[]): Table => new Table(me, foe, CARDS).turns(1, ...choices);
const refuses = (run: () => unknown) => assert.throws(run, /never came up/);
const has = (t: Table, zone: Zone, player: Player, ...names: string[]) =>
  assert.deepEqual(t.g.all(zone).filter((id) => t.g.thing(id)!.controller === player)
    .map((id) => t.g.known(id).card).toSorted(), names.toSorted());
const holds = (t: Table, zone: Zone, player: Player, name: string, there = true) =>
  assert.equal(t.names(zone, player).includes(name), there, `${name} in ${zone}`);
const atk = (t: Table, name: string) => t.g.face(t.find(name, "monster")).atk;
const use = (name: string) => `activate:${name}`;
const yes = (name: string) => `yes:use ${name}`;
const FISSURE = "Dimensional Fissure";

test("every new card is in some deck of the random duels", () => assert.deepEqual(untried, []));

// Summoning --------------------------------------------------------------------

test("a monster with its own way in cannot come any other way, unless its text allows it", () => {
  const FAUL = "XX-Saber Faultroll";
  const two = ["XX-Saber Boggart Knight", "XX-Saber Emmersblade"];
  holds(play({ monster: two, hand: [FAUL] }, {}, `special summon:${FAUL}`), "monster", 0, FAUL);
  refuses(() => play({ monster: two.slice(1), hand: [FAUL] }, {}, `special summon:${FAUL}`));
  refuses(() => play({ monster: ["Small", "Small"], hand: [FAUL] }, {}, `summon:${FAUL}`));
  refuses(() => play({ hand: ["Monster Reborn"], grave: [FAUL] }, {}, use("Monster Reborn")));
  refuses(() => play({ hand: ["Monster Reborn"], grave: ["Chaos Sorcerer"] }, {}, use("Monster Reborn")));
  // Wulf comes by effects only, and Blizzard by a Normal Summon only.
  refuses(() => play({ hand: ["Wulf, Lightsworn Beast"] }, {}, "summon:Wulf, Lightsworn Beast"));
  holds(play({ hand: ["Monster Reborn"], grave: ["Wulf, Lightsworn Beast"] }, {}, use("Monster Reborn")),
    "monster", 0, "Wulf, Lightsworn Beast");
  refuses(() => play({ hand: ["Monster Reborn"], grave: ["Blackwing - Blizzard the Far North"] }, {}, use("Monster Reborn")));
});

test("Dark Armed Dragon needs exactly three DARK monsters in the graveyard, and banishes them to destroy", () => {
  const DAD = "Dark Armed Dragon";
  const t = play({ hand: [DAD], grave: ["Middle", "Small", "Wall"] }, { monster: ["Huge"] },
    `special summon:${DAD}`, "position:attack", use(DAD), "card:Wall", "card:Huge");
  has(t, "banished", 0, "Wall");
  has(t, "grave", 1, "Huge");
  for (const grave of [["Middle", "Small"], ["Middle", "Small", "Wall", "Huge"]]) {
    refuses(() => play({ hand: [DAD], grave }, {}, `special summon:${DAD}`));
  }
});

test("Judgment Dragon counts different Lightsworn names", () => {
  const JD = "Judgment Dragon", three = ["Lyla, Lightsworn Sorceress", "Lumina, Lightsworn Summoner", "Jain, Lightsworn Paladin"];
  const foe = { monster: ["Huge"], spell: [set("Waboku")] };
  const t = play({ hand: [JD], grave: [...three, "Ryko, Lightsworn Hunter"] }, foe, `special summon:${JD}`, "position:attack", use(JD));
  has(t, "monster", 0, JD);
  has(t, "monster", 1);
  has(t, "spell", 1);
  assert.equal(t.life[0], 7000);
  refuses(() => play({ hand: [JD], grave: [...three, three[0]!] }, foe, `special summon:${JD}`));
});

test("Chaos Sorcerer banishes a LIGHT and a DARK, and cannot attack in a turn it banishes", () => {
  const CS = "Chaos Sorcerer";
  has(play({ hand: [CS], grave: ["Small", "Light"] }, {}, `special summon:${CS}`), "banished", 0, "Light", "Small");
  refuses(() => play({ hand: [CS], grave: ["Small", "Small"] }, {}, `special summon:${CS}`));
  has(play({ monster: [CS] }, { monster: ["Huge"] }, use(CS), "card:Huge"), "banished", 1, "Huge");
  refuses(() => play({ monster: [CS] }, { monster: ["Huge"] }, use(CS), "card:Huge", "battle", `${CS} -> player`));
  refuses(() => play({ monster: [CS] }, { monster: [set("Huge")] }, use(CS), "card:face-down card"));
});

test("Sirocco comes without tributes only while the other side alone has monsters", () => {
  const SIR = "Blackwing - Sirocco the Dawn";
  holds(play({ hand: [SIR] }, { monster: ["Huge"] }, `summon:${SIR}`), "monster", 0, SIR);
  refuses(() => play({ hand: [SIR] }, {}, `summon:${SIR}`));
});

test("materials can be limited by the monster that is being made", () => {
  const rose = (...monster: string[]) =>
    play({ hand: ["Debris Dragon"], monster, extra: ["Black Rose Dragon"] }, {}, "summon:Debris Dragon", "synchro:Black Rose Dragon");
  holds(rose("Cub"), "monster", 0, "Black Rose Dragon");
  // Debris Dragon makes Dragons, and never with a Level 4 monster.
  refuses(() => play({ hand: ["Debris Dragon"], monster: ["Weed"], extra: ["Brionac, Dragon of the Ice Barrier"] }, {},
    "summon:Debris Dragon", "synchro:Brionac, Dragon of the Ice Barrier"));
  const boggart = (made: string, ...rest: string[]) =>
    play({ monster: ["XX-Saber Boggart Knight", ...rest], extra: [made] }, {}, `synchro:${made}`);
  refuses(() => boggart("Black Rose Dragon", "Earth Tuner"));
  // Vayu makes nothing at all from the field.
  refuses(() => play({ monster: ["Middle", "Blackwing - Vayu the Emblem of Honor"], extra: ["Ally of Justice Catastor"] }, {},
    "synchro:Ally of Justice Catastor"));
});

test("Pot of Duality and Special Summons exclude each other for the turn", () => {
  const me = { hand: ["Pot of Duality", "Monster Reborn"], grave: ["Huge"] };
  const t = play(me, {}, use("Pot of Duality"));
  assert.equal(t.names("hand", 0).length, 3);
  refuses(() => play(me, {}, use("Pot of Duality"), use("Monster Reborn")));
  refuses(() => play(me, {}, use("Monster Reborn"), use("Pot of Duality")));
  refuses(() => play({ hand: ["Pot of Duality", "Pot of Duality"] }, {}, use("Pot of Duality"), use("Pot of Duality")));
});

// The graveyard ----------------------------------------------------------------

test("a cost of sending a card to the graveyard cannot be paid when it would be banished", () => {
  // A judge ruled this for Honest at a tournament on 2010-02-27.
  const fight = (...spell: string[]) => play({ monster: ["Bright Dragon"], hand: ["Honest"], spell }, { monster: ["Huge"] },
    "battle", "Bright Dragon -> Huge", use("Honest"));
  has(fight(), "grave", 1, "Huge");
  refuses(() => fight(FISSURE));
  refuses(() => play({ monster: ["Rescue Cat"], deck: Array(9).fill("Cub"), spell: [FISSURE] }, {}, use("Rescue Cat")));
  refuses(() => play({ monster: ["Card Trooper"], spell: [FISSURE] }, {}, use("Card Trooper")));
  refuses(() => play({ hand: ["Monster Reborn"], spell: [FISSURE] }, { monster: [], hand: ["D.D. Crow"], grave: ["Huge"] },
    use("Monster Reborn"), "1 " + use("D.D. Crow")));
  // A discard or a tribute need not end up there.
  const t = play({ hand: ["Solar Recharge", "Honest", "Jain, Lightsworn Paladin"], spell: [FISSURE] }, {}, use("Solar Recharge"));
  has(t, "grave", 0, "Solar Recharge");
  holds(t, "banished", 0, "Jain, Lightsworn Paladin");
  const lone = play({ monster: ["Lonefire Blossom"], deck: Array(9).fill("Weed"), spell: [FISSURE] }, {}, use("Lonefire Blossom"));
  has(lone, "banished", 0, "Lonefire Blossom");
  has(lone, "monster", 0, "Weed");
});

test("Dimensional Fissure banishes monsters only, and not those returning from banishment", () => {
  const t = play({ monster: ["Middle"], hand: ["Dark Hole", "Burial from a Different Dimension"], spell: [FISSURE] }, {},
    use("Dark Hole"), use("Burial from a Different Dimension"));
  has(t, "grave", 0, "Dark Hole", "Burial from a Different Dimension", "Middle");
  has(t, "banished", 0);
});

test("Honest adds the other monster's ATK, for a LIGHT monster only", () => {
  const t = play({ monster: ["Bright Dragon"], hand: ["Honest"] }, { monster: ["Middle"] },
    "battle", "Bright Dragon -> Middle", use("Honest"));
  assert.equal(t.life[1], 8000 - 1900);
  refuses(() => play({ monster: ["Middle"], hand: ["Honest"] }, { monster: ["Huge"] }, "battle", "Middle -> Huge", use("Honest")));
  refuses(() => play({ monster: ["Bright Dragon"], hand: ["Honest"] }, {}, "battle", "Bright Dragon -> player", use("Honest")));
});

test("Plaguespreader Zombie comes back once, and is banished when it leaves", () => {
  const PZ = "Plaguespreader Zombie";
  const t = play({ hand: ["Huge", "Dark Hole"], grave: [PZ] }, {}, use(PZ), "card:Huge", use("Dark Hole"));
  has(t, "banished", 0, PZ);
  assert.equal(t.g.known(t.g.zone("deck", 0).at(-1)!).card, "Huge");
  // Face-down, it is no longer the monster that was summoned that way.
  const hidden = play({ hand: ["Huge", "Dark Hole", "Book of Moon"], grave: [PZ] }, {},
    use(PZ), "card:Huge", use("Book of Moon"), use("Dark Hole"));
  has(hidden, "banished", 0);
});

test("Necro Gardna, Mezuki and D.D. Crow", () => {
  const foe = { monster: ["Small"], grave: ["Necro Gardna"] };
  const t = play({ monster: ["Middle"] }, foe, "battle", "Middle -> Small", "1 " + use("Necro Gardna"));
  has(t, "monster", 1, "Small");
  has(t, "banished", 1, "Necro Gardna");
  holds(play({ grave: ["Mezuki", "Old Bones"] }, {}, use("Mezuki")), "monster", 0, "Old Bones");
  refuses(() => play({ grave: ["Mezuki", "Small"] }, {}, use("Mezuki")));
  const crowed = play({ grave: ["Mezuki", "Old Bones"] }, { hand: ["D.D. Crow"] }, use("Mezuki"), "1 " + use("D.D. Crow"));
  has(crowed, "monster", 0);
  has(crowed, "banished", 0, "Mezuki", "Old Bones");
});

test("Pot of Avarice does nothing if one of its five is gone", () => {
  const me = { hand: ["Pot of Avarice"], grave: ["Small", "Middle", "Wall", "Huge", "Light"] };
  assert.equal(play(me, {}, use("Pot of Avarice")).names("hand", 0).length, 3);
  const t = play(me, { hand: ["D.D. Crow"] }, use("Pot of Avarice"), "1 " + use("D.D. Crow"), "1 card:Huge");
  has(t, "grave", 0, "Small", "Middle", "Wall", "Light", "Pot of Avarice");
  refuses(() => play({ ...me, grave: me.grave.slice(1) }, {}, use("Pot of Avarice")));
});

// Battle -----------------------------------------------------------------------

test("Ally of Justice Catastor destroys what it fights unless that is DARK", () => {
  // A head judge confirmed on 2010-05-15 that a monster nothing can target is destroyed too.
  const CAT = "Ally of Justice Catastor";
  const t = play({ monster: [CAT] }, { monster: ["Dark Magician"] }, "battle", `${CAT} -> Dark Magician`);
  has(t, "monster", 1);
  assert.deepEqual(t.life, [8000, 8000]);
  const dark = play({ monster: [CAT] }, { monster: ["Huge"] }, "battle", `${CAT} -> Huge`);
  has(dark, "monster", 0);
  assert.equal(dark.life[0], 8000 - 900);
});

test("Goyo Guardian takes what it destroys, if that can be summoned", () => {
  const GOYO = "Goyo Guardian";
  holds(play({ monster: [GOYO] }, { monster: ["Small"] }, "battle", `${GOYO} -> Small`, yes(GOYO)), "monster", 0, "Small");
  refuses(() => play({ monster: [GOYO] }, { monster: [guard("Dark Armed Dragon")] }, "battle", `${GOYO} -> Dark Armed Dragon`, yes(GOYO)));
});

test("Shura brings a Blackwing whose effects are negated", () => {
  const SHURA = "Blackwing - Shura the Blue Flame", GALE = "Blackwing - Gale the Whirlwind";
  const t = play({ monster: [SHURA], deck: ["Small", GALE, "Small", "Small"] }, { monster: ["Small", "Huge"] },
    "battle", `${SHURA} -> Small`, yes(SHURA));
  has(t, "monster", 0, SHURA, GALE);
  assert.equal(t.g.face(t.find(GALE, "monster")).negated, true);
});

test("Gale halves for good, whatever else had raised the ATK", () => {
  const GALE = "Blackwing - Gale the Whirlwind";
  const t = play({ monster: [GALE] }, { monster: ["Huge"], spell: [set("Forbidden Chalice")] },
    use(GALE), "1 " + use("Forbidden Chalice"), "1 card:Huge");
  assert.equal(atk(t, "Huge"), 1700);
  refuses(() => play({ monster: [GALE] }, { monster: ["Huge"] }, use(GALE), use(GALE)));
});

test("Kalut helps a fighting Blackwing, and Sirocco gathers the ATK of the others", () => {
  const SHURA = "Blackwing - Shura the Blue Flame", BORA = "Blackwing - Bora the Spear", SIR = "Blackwing - Sirocco the Dawn";
  const KALUT = "Blackwing - Kalut the Moon Shadow";
  const t = play({ monster: [SHURA], hand: [KALUT] }, { monster: ["Huge"] }, "battle", `${SHURA} -> Huge`, use(KALUT));
  assert.equal(t.life[1], 8000 - 100);
  const all = play({ monster: [SIR, SHURA, BORA] }, {}, use(SIR), `card:${SHURA}`, "battle", `${SHURA} -> player`);
  assert.equal(all.life[1], 8000 - (1700 + 2100 + 1600));
  refuses(() => play({ monster: [SIR, SHURA, BORA] }, {}, use(SIR), `card:${SHURA}`, "battle", `${BORA} -> player`));
});

test("Fulhelmknight stops one attack while it stays face-up", () => {
  const FUL = "XX-Saber Fulhelmknight";
  const me = { monster: ["Middle", "Huge"] };
  const t = play(me, { monster: [FUL] }, "battle", `Middle -> ${FUL}`, "1 " + yes(FUL));
  has(t, "monster", 1, FUL);
  refuses(() => play(me, { monster: [FUL] }, "battle", `Middle -> ${FUL}`, "1 " + yes(FUL), `Huge -> ${FUL}`, "1 " + yes(FUL)));
});

// Triggers and searches ----------------------------------------------------------

test("Thunder King Rai-Oh stops searches and one Special Summon", () => {
  const RAI = "Thunder King Rai-Oh", FAUL = "XX-Saber Faultroll";
  const saber = { monster: ["XX-Saber Boggart Knight", "XX-Saber Emmersblade"], hand: [FAUL] };
  const t = play(saber, { monster: [RAI] }, `special summon:${FAUL}`, "position:attack", "1 " + use(RAI));
  has(t, "grave", 0, FAUL);
  has(t, "grave", 1, RAI);
  refuses(() => play({ hand: ["Middle"] }, { monster: [RAI] }, "summon:Middle", "1 " + use(RAI)));
  refuses(() => play({ hand: ["Charge of the Light Brigade"], deck: Array(9).fill("Lyla, Lightsworn Sorceress") },
    { monster: [RAI] }, use("Charge of the Light Brigade")));
});

test("Garoth answers cards sent together once", () => {
  const GAR = "Garoth, Lightsworn Warrior", JAIN = "Jain, Lightsworn Paladin";
  // Jain sends two at the end of the turn, then Garoth two more, and draws for each Lightsworn among them.
  const t = play({ monster: [GAR, JAIN], deck: [...Array(9).fill("Small"), JAIN, "Small", "Small", "Small", "Small"] }, {});
  assert.equal(t.names("grave", 0).length, 4);
  assert.equal(t.names("hand", 0).length, 2);
});

test("Darksoul searches in the End Phase, for the side it was sent from", () => {
  const DARK = "XX-Saber Darksoul", AIR = "X-Saber Airbellum";
  const deck = ["Small", AIR, "Small", "Small"];
  holds(play({ monster: [DARK], hand: ["Dark Hole"], deck }, {}, use("Dark Hole"), yes(DARK)), "hand", 0, AIR);
  refuses(() => play({ monster: [], hand: ["Lightning Vortex", DARK], deck }, { monster: ["Small"] },
    use("Lightning Vortex"), `card:${DARK}`, "summon:Small", yes(DARK), yes(DARK)));
  refuses(() => play({ hand: ["Change of Heart", "Dark Hole"] }, { monster: [DARK], deck }, use("Change of Heart"), use("Dark Hole"), yes(DARK)));
});

test("Celestia pays only when a Lightsworn was the tribute", () => {
  const CEL = "Celestia, Lightsworn Angel";
  const foe = { monster: ["Huge"] };
  const t = play({ monster: ["Jain, Lightsworn Paladin"], hand: [CEL] }, foe, `summon:${CEL}`, yes(CEL));
  has(t, "monster", 1);
  assert.equal(t.names("grave", 0).length, 5);
  refuses(() => play({ monster: ["Small"], hand: [CEL] }, foe, `summon:${CEL}`, yes(CEL)));
});

test("Brionac returns as many cards as were discarded, once a turn by name", () => {
  const BRI = "Brionac, Dragon of the Ice Barrier";
  const t = play({ monster: [BRI], hand: ["Middle"] }, { monster: ["Huge", "Wall"] }, use(BRI), "card:Middle", "card:Huge");
  has(t, "hand", 1, "Huge");
  has(t, "monster", 1, "Wall");
  refuses(() => play({ monster: [BRI, BRI], hand: ["Middle"] }, { monster: ["Huge", "Wall"] }, use(BRI), use(BRI)));
});

test("Rescue Cat's two Beasts are destroyed at the end of the turn", () => {
  const cat = { monster: ["Rescue Cat"], deck: Array(9).fill("Cub") };
  has(play(cat, {}, use("Rescue Cat"), "battle", "Cub -> player"), "monster", 0);
  assert.equal(play(cat, {}, use("Rescue Cat"), "battle", "Cub -> player").life[1], 7100);
  refuses(() => play({ ...cat, deck: ["Cub", "Small", "Small"] }, {}, use("Rescue Cat")));
});

test("Tytannial negates what aims at a card on the field", () => {
  const TYT = "Tytannial, Princess of Camellias";
  const foe = { monster: [TYT, "Weed"] };
  const t = play({ hand: ["Mind Control"] }, foe, use("Mind Control"), `card:${TYT}`, "1 " + use(TYT), "1 card:Weed");
  has(t, "monster", 1, TYT);
  has(t, "grave", 0, "Mind Control");
  refuses(() => play({ hand: ["Dark Hole"] }, foe, use("Dark Hole"), "1 " + use(TYT)));
});

test("Card Trooper gains 500 ATK for each card sent, and draws when destroyed", () => {
  const TROOP = "Card Trooper";
  assert.equal(play({ monster: [TROOP] }, {}, use(TROOP), "number:3", "battle", `${TROOP} -> player`).life[1], 8000 - 1800);
  assert.equal(play({ monster: [TROOP], hand: ["Dark Hole"] }, {}, use("Dark Hole")).names("hand", 0).length, 2);
});

// Spells and traps ---------------------------------------------------------------

test("Bottomless Trap Hole takes every strong monster just summoned, and banishes it", () => {
  const foe = { spell: [set("Bottomless Trap Hole")] };
  has(play({ hand: ["Middle"] }, foe, "summon:Middle", "1 " + use("Bottomless Trap Hole")), "banished", 0, "Middle");
  refuses(() => play({ hand: ["Small"] }, foe, "summon:Small", "1 " + use("Bottomless Trap Hole")));
  const BOG = "XX-Saber Boggart Knight", CALL = "Gottoms' Emergency Call";
  const t = play({ monster: ["X-Saber Airbellum"], grave: [BOG, BOG], spell: [set(CALL)] }, foe, use(CALL), "1 " + use("Bottomless Trap Hole"));
  has(t, "banished", 0, BOG, BOG);
  has(t, "monster", 0, "X-Saber Airbellum");
});

test("Gottoms' Emergency Call summons both or neither", () => {
  const CALL = "Gottoms' Emergency Call", FUL = "XX-Saber Fulhelmknight", BOG = "XX-Saber Boggart Knight";
  const me = { monster: ["X-Saber Airbellum"], grave: [FUL, BOG], spell: [set(CALL)] };
  has(play(me, {}, use(CALL)), "monster", 0, "X-Saber Airbellum", FUL, BOG);
  has(play(me, { hand: ["D.D. Crow"] }, use(CALL), "1 " + use("D.D. Crow")), "monster", 0, "X-Saber Airbellum");
});

test("Brain Control needs a face-up monster that could be Normal Summoned", () => {
  const foe = (name: string, down = false): Start => ({ monster: [down ? set(name) : name] });
  const t = play({ hand: ["Brain Control"] }, foe("Huge"), use("Brain Control"), "battle", "Huge -> player");
  assert.deepEqual(t.life, [7200, 5000]);
  has(t, "monster", 1, "Huge");
  refuses(() => play({ hand: ["Brain Control"] }, foe("Huge", true), use("Brain Control")));
  for (const name of ["Goyo Guardian", "Judgment Dragon"]) refuses(() => play({ hand: ["Brain Control"] }, foe(name), use("Brain Control")));
});

test("a monster under Mind Control can be a material but not attack or be tributed", () => {
  const me = { hand: ["Mind Control", "Raiza the Storm Monarch"], monster: [] };
  refuses(() => play(me, { monster: ["Small"] }, use("Mind Control"), "summon:Raiza the Storm Monarch"));
  refuses(() => play(me, { monster: ["Small"] }, use("Mind Control"), "battle", "Small -> player"));
  const t = play({ hand: ["Mind Control"], monster: ["Earth Tuner"], extra: ["Black Rose Dragon"] }, { monster: ["Small"] },
    use("Mind Control"), "synchro:Black Rose Dragon");
  has(t, "monster", 0, "Black Rose Dragon");
});

test("Typhoon can be activated from the hand while only the other side has spells and traps", () => {
  const foe = { spell: ["Messenger of Peace", set("Waboku")] };
  has(play({ hand: ["Typhoon"] }, foe, use("Typhoon")), "spell", 1, "Waboku");
  refuses(() => play({ hand: ["Typhoon"], spell: [set("Waboku")] }, foe, use("Typhoon")));
});

test("Trap Stun leaves the traps on the field without effect for the turn", () => {
  const me = { monster: ["Middle"], spell: [set("Trap Stun")] };
  const foe = { monster: ["Small"], spell: [set("Mirror Force")] };
  const t = play(me, foe, use("Trap Stun"), "battle", "Middle -> Small", "1 " + use("Mirror Force"));
  has(t, "monster", 0, "Middle");
  has(t, "monster", 1);
});

test("Gold Sarcophagus gives the card in the second Standby Phase after", () => {
  const after = (turns: number) => new Table({ hand: ["Gold Sarcophagus"], deck: [...Array(8).fill("Small"), "Huge", "Small"] }, {}, CARDS)
    .turns(turns, use("Gold Sarcophagus"), "card:Huge");
  has(after(4), "banished", 0, "Huge");
  holds(after(5), "hand", 0, "Huge");
});

test("Doomcaliber Knight has to negate the first monster effect, even its own side's", () => {
  const DK = "Doomcaliber Knight", LUM = "Lumina, Lightsworn Summoner", LYLA = "Lyla, Lightsworn Sorceress";
  const me = { hand: ["Small"], grave: [LYLA] };
  for (const [mine, theirs] of [[[LUM], [DK]], [[LUM, DK], []]]) {
    const t = play({ ...me, monster: mine! }, { monster: theirs! }, use(LUM));
    has(t, "monster", 0);
    has(t, "monster", 1);
  }
  // Two answer the same effect together. The first negates it, and the second does nothing.
  const both = play({ ...me, monster: [LUM, DK] }, { monster: [DK] }, use(LUM));
  has(both, "monster", 0);
  has(both, "monster", 1);
  has(play({ hand: ["Pot of Greed"] }, { monster: [DK] }, use("Pot of Greed")), "monster", 1, DK);
  refuses(() => play({ hand: ["Monster Reborn"], grave: [DK] }, {}, use("Monster Reborn")));
});

test("Fossil Dyna stops Special Summons, and destroys what came that way when flipped", () => {
  const FD = "Fossil Dyna Pachycephalo";
  refuses(() => play({ hand: ["Monster Reborn"], grave: ["Huge"] }, { monster: [FD] }, use("Monster Reborn")));
  refuses(() => play({ monster: ["Earth Tuner", "Small"], extra: ["Black Rose Dragon"] }, { monster: [FD] }, "synchro:Black Rose Dragon"));
  const t = play({ monster: [set(FD), "Middle"], hand: ["Monster Reborn"], grave: ["Huge"] }, {}, use("Monster Reborn"), `flip:${FD}`);
  has(t, "monster", 0, FD, "Middle");
});

test("Mind Crush discards every copy of the declared card, or one of your own", () => {
  const me = { hand: ["Small"], spell: [set("Mind Crush")] };
  const foe = { hand: ["Pot of Greed", "Middle", "Pot of Greed"] };
  has(play(me, foe, use("Mind Crush"), "name:Pot of Greed"), "hand", 1, "Middle");
  const miss = play(me, foe, use("Mind Crush"), "name:Huge");
  assert.equal(miss.names("hand", 1).length, 3);
  assert.equal(miss.names("hand", 0).length, 1);
  refuses(() => play(me, foe, use("Mind Crush"), "name:Goyo Guardian"));
});

test("Divine Wrath negates a monster's effect for a discard", () => {
  const LUM = "Lumina, Lightsworn Summoner";
  const me = { monster: [LUM], hand: ["Small"], grave: ["Lyla, Lightsworn Sorceress"] };
  const t = play(me, { spell: [set("Divine Wrath")], hand: ["Wall"] }, use(LUM), "1 " + use("Divine Wrath"));
  has(t, "monster", 0);
  has(t, "grave", 1, "Divine Wrath", "Wall");
  refuses(() => play(me, { spell: [set("Divine Wrath")] }, use(LUM), "1 " + use("Divine Wrath")));
});

test("Saber Slash destroys one face-up card for each X-Saber in Attack Position", () => {
  const me = { monster: ["X-Saber Airbellum", guard("XX-Saber Emmersblade")], hand: ["Saber Slash"] };
  const t = play(me, { monster: ["Huge", "Wall"] }, use("Saber Slash"), "card:Huge");
  has(t, "monster", 0, "X-Saber Airbellum", "XX-Saber Emmersblade");
  has(t, "monster", 1, "Wall");
});
