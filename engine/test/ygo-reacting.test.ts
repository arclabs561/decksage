// Cards that answer what an effect is about to do, tokens, and the rules that came with them.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Player, Zone } from "../ygo/types.ts";
import { CARDS } from "./ygo-reacting-cards.ts";
import type { Start } from "./ygo-table.ts";
import { Table, randomGame, set } from "./ygo-table.ts";

const play = (me: Start, foe: Start, ...choices: string[]): Table => new Table(me, foe, CARDS).turns(1, ...choices);
const refuses = (run: () => unknown) => assert.throws(run, /never came up/);
const has = (t: Table, zone: Zone, player: Player, ...names: string[]) =>
  assert.deepEqual(t.g.all(zone).filter((id) => t.g.thing(id)!.controller === player)
    .map((id) => t.g.known(id).card).toSorted(), names.toSorted());
const use = (name: string) => `activate:${name}`;
const theirs = (name: string) => `1 activate:${name}`;
const STAR = "Stardust Dragon", ROAD = "Starlight Road", BODY = "My Body as a Shield", WARN = "Solemn Warning";
const OPP = "Royal Oppression", GORZ = "Gorz the Emissary of Darkness", GOAT = "Scapegoat", WAVE = "Cold Wave";
const back = `yes:use ${STAR}`;
const SHEEP = Array(4).fill("Sheep Token"), FLUFF = Array(2).fill("Fluff Token");
const BLACK = "Black Rose Dragon";

test("the random duels do use the new cards", () => {
  const seen = new Set<string>();
  for (let seed = 101; seed <= 106; seed++) {
    const { g } = randomGame(CARDS, { main: [...CARDS.keys()].slice(-8).flatMap((n) => [n, n, n, n]), extra: [STAR] }, seed);
    for (const zone of ["grave", "banished"]) for (const id of g.all(zone)) seen.add(g.known(id).card);
  }
  for (const name of [ROAD, BODY, WARN, OPP, GORZ, "Dandylion", GOAT, WAVE]) assert.ok(seen.has(name), name);
});

// Effects that destroy --------------------------------------------------------

test("Stardust Dragon negates what would destroy, and comes back in the End Phase", () => {
  const t = play({ hand: ["Raigeki"] }, { monster: [["Stardust Dragon", { proper: true }], "Small"] },
    use("Raigeki"), theirs(STAR), `1 ${back}`);
  has(t, "monster", 1, "Small", STAR);
  has(t, "grave", 0, "Raigeki");
  // One that did not come from the extra deck in its own way stays in the graveyard.
  refuses(() => play({ hand: ["Raigeki"] }, { monster: [STAR] }, use("Raigeki"), theirs(STAR), `1 ${back}`));
  // Its return is offered only on the turn it was used.
  refuses(() => play({}, { monster: ["Small"], grave: [STAR] }, `1 ${back}`));
});

test("Stardust Dragon answers only what is sure to destroy a card on the field", () => {
  const star: Start = { monster: [STAR] };
  refuses(() => play({ hand: ["Pot of Greed"] }, star, use("Pot of Greed"), theirs(STAR)));
  // Negating an activation destroys a card that is not on the field any more.
  refuses(() => play({ hand: ["Pot of Greed"], monster: [STAR] }, { hand: ["Small"], spell: [set("Magic Jammer")] },
    use("Pot of Greed"), theirs("Magic Jammer"), use(STAR)));
  refuses(() => play({ hand: ["Raigeki"], monster: [STAR] }, { monster: ["Small"], spell: [set(BODY)] },
    use("Raigeki"), theirs(BODY), use(STAR)));
  refuses(() => play({ monster: [STAR], spell: [set(WARN)] }, { hand: [GORZ] },
    "battle", `${STAR} -> player`, `1 yes:use ${GORZ}`, use(WARN), use(STAR)));
  // Negating a monster's effect destroys the monster.
  has(play({ monster: [STAR, "Dark Armed Dragon"], grave: ["Small"] },
    { monster: ["Wall"], hand: ["Small"], spell: [set("Divine Wrath")] },
    use("Dark Armed Dragon"), "card:Wall", theirs("Divine Wrath"), use(STAR)), "monster", 0, "Dark Armed Dragon");
  // This one may destroy a card, or not.
  refuses(() => play({ monster: [STAR] }, { monster: [set("Ryko, Lightsworn Hunter")] },
    "battle", `${STAR} -> face-down card`, use(STAR)));
});

test("Stardust Dragon does not come back if its own effect was negated", () => {
  const foe: Start = { monster: [[STAR, { proper: true }]] };
  const me: Start = { hand: ["Raigeki", "Small"], spell: [set("Divine Wrath")] };
  has(play(me, foe, use("Raigeki"), theirs(STAR), use("Divine Wrath")), "grave", 1, STAR);
  refuses(() => play(me, foe, use("Raigeki"), theirs(STAR), use("Divine Wrath"), `1 ${back}`));
});

test("Starlight Road needs two of your own cards in danger, and summons only if it destroys", () => {
  const foe: Start = { monster: ["Small", "Wall"], spell: [set(ROAD)], extra: [STAR] };
  const t = play({ hand: ["Raigeki"] }, foe, use("Raigeki"), theirs(ROAD), "1 yes:summon Stardust Dragon");
  has(t, "monster", 1, "Small", "Wall", STAR);
  refuses(() => play({ hand: ["Raigeki"] }, { ...foe, monster: ["Small"] }, use("Raigeki"), theirs(ROAD)));
  // It destroys one, whichever that turns out to be.
  refuses(() => play({ hand: ["Smashing Ground"] }, foe, use("Smashing Ground"), theirs(ROAD)));
  // One of these two is not its player's.
  refuses(() => play({ hand: ["Dark Hole"], monster: ["Small"] }, { ...foe, monster: ["Small"] }, use("Dark Hole"), theirs(ROAD)));
  const storm: Start = { spell: [set(ROAD), set("Mystical Space Typhoon"), set("Waboku")], extra: [STAR] };
  refuses(() => play({ hand: ["Heavy Storm"] }, storm, use("Heavy Storm"), theirs(ROAD),
    theirs("Mystical Space Typhoon"), "1 card:Heavy Storm", "1 yes:summon Stardust Dragon"));
});

test("My Body as a Shield protects monsters, and only from the other player", () => {
  const foe: Start = { monster: ["Small"], spell: [set(BODY), set("Waboku")] };
  const t = play({ hand: ["Raigeki"] }, foe, use("Raigeki"), theirs(BODY));
  has(t, "monster", 1, "Small");
  assert.equal(t.life[1], 6500);
  refuses(() => play({ hand: ["Heavy Storm"] }, foe, use("Heavy Storm"), theirs(BODY)));
  refuses(() => play({ hand: ["Raigeki"] }, { ...foe, life: 1400 }, use("Raigeki"), theirs(BODY)));
  refuses(() => play({ hand: ["Dark Hole", BODY], monster: ["Small"] }, {}, use("Dark Hole"), use(BODY)));
});

// Effects that summon ---------------------------------------------------------

test("Solemn Warning stops any summon but not a set, and any effect that summons", () => {
  const foe: Start = { spell: [set(WARN)] };
  const t = play({ hand: ["Small"] }, foe, "summon:Small", theirs(WARN));
  has(t, "monster", 0);
  assert.equal(t.life[1], 6000);
  has(play({ monster: [set("Small")] }, foe, "flip", theirs(WARN)), "monster", 0);
  has(play({ hand: ["Monster Reborn"], grave: ["Small"] }, foe, use("Monster Reborn"), theirs(WARN)), "monster", 0);
  refuses(() => play({ hand: ["Small"] }, foe, "set:Small", theirs(WARN)));
  refuses(() => play({ hand: ["Pot of Greed"] }, foe, use("Pot of Greed"), theirs(WARN)));
  refuses(() => play({ hand: ["Small"] }, { ...foe, life: 1900 }, "summon:Small", theirs(WARN)));
});

test("Royal Oppression stops the effect of a spell that is already there, which Solemn Warning cannot", () => {
  const me: Start = { spell: ["Old Altar"], grave: ["Small"] };
  const t = play(me, { spell: [OPP] }, use("Old Altar"), theirs(OPP));
  has(t, "monster", 0);
  has(t, "spell", 0);
  refuses(() => play(me, { spell: [set(WARN)] }, use("Old Altar"), theirs(WARN)));
});

test("a monster whose effect in the hand is negated goes to the graveyard", () => {
  const t = play({ monster: ["Small"], spell: [set(WARN)] }, { hand: [GORZ] },
    "battle", "Small -> player", `1 yes:use ${GORZ}`, use(WARN));
  has(t, "grave", 1, GORZ);
  has(t, "hand", 1);
});

test("either player can use Royal Oppression, and it can be turned up to stop a summon", () => {
  const dragon: Start = { monster: ["Earth Tuner", "Wall"], extra: [BLACK] };
  const made = [`synchro:${BLACK}`, "position:attack"];
  const t = play(dragon, { spell: [set(OPP)] }, ...made, theirs(OPP));
  has(t, "monster", 0);
  has(t, "spell", 1, OPP);
  assert.equal(t.life[1], 7200);
  const foe: Start = { spell: [OPP, set("Call of the Haunted")], grave: ["Small"] };
  const mine = play({}, foe, theirs("Call of the Haunted"), use(OPP));
  has(mine, "monster", 1);
  assert.deepEqual(mine.life, [7200, 8000]);
  // Turned up in a chain, it has not resolved yet and stops nothing in it.
  has(play({ hand: ["Monster Reborn"], grave: ["Small"] }, { spell: [set(OPP)] }, use("Monster Reborn"), theirs(OPP)),
    "monster", 0, "Small");
  has(play({ ...dragon, spell: [set("Seven Tools of the Bandit")] }, { spell: [set(WARN), set(OPP)] },
    ...made, theirs(WARN), use("Seven Tools of the Bandit"), theirs(OPP)), "monster", 0, BLACK);
  refuses(() => play({ hand: ["Small"] }, { spell: [OPP] }, "summon:Small", theirs(OPP)));
  // Without the life to pay it can still be turned up later, but not to stop the summon.
  has(play(dragon, { spell: [set(OPP)], life: 700 }, ...made, theirs(OPP)), "monster", 0, BLACK);
});

// Tokens ----------------------------------------------------------------------

test("a token has the numbers its maker gives it, and is nowhere once it leaves the field", () => {
  const t = play({ monster: ["Middle"] }, { hand: [GORZ] }, "battle", "Middle -> player", `1 yes:use ${GORZ}`);
  has(t, "monster", 1, GORZ, "Emissary of Darkness Token");
  const token = t.g.face(t.find("Emissary of Darkness Token", "monster"));
  assert.deepEqual([token.atk, token.def], [1800, 1800]);
  const gone = play({ hand: ["Raigeki", "Dark Hole"] }, { monster: ["Dandylion"] }, use("Raigeki"), use("Dark Hole"));
  has(gone, "monster", 1);
  has(gone, "grave", 1, "Dandylion");
  const BRIO = "Brionac, Dragon of the Ice Barrier";
  const bounced = play({ hand: ["Raigeki", "Small"], monster: [BRIO] }, { monster: ["Dandylion"] }, use("Raigeki"), use(BRIO));
  has(bounced, "monster", 1, "Fluff Token");
  has(bounced, "hand", 1);
  refuses(() => play({ hand: [GOAT, "Book of Moon"] }, {}, use(GOAT), use("Book of Moon")));
});

test("Gorz comes only onto an empty field, and gives effect damage back", () => {
  const t = play({ hand: ["Ookazi"] }, { hand: [GORZ] }, use("Ookazi"), `1 yes:use ${GORZ}`);
  assert.deepEqual(t.life, [7200, 7200]);
  has(t, "monster", 1, GORZ);
  refuses(() => play({ hand: ["Ookazi"] }, { hand: [GORZ], spell: [set("Waboku")] }, use("Ookazi"), `1 yes:use ${GORZ}`));
  refuses(() => play({ hand: ["Backfire", GORZ] }, {}, use("Backfire"), `yes:use ${GORZ}`));
  // The first of two is a card its player controls by the time the second resolves.
  has(play({ hand: ["Ookazi"] }, { hand: [GORZ, GORZ] }, use("Ookazi"), `1 yes:use ${GORZ}`, `1 yes:use ${GORZ}`),
    "hand", 1, GORZ);
});

test("Dandylion makes both tokens or none, which cannot be tributed for a summon that turn", () => {
  const vortex: Start = { hand: ["Lightning Vortex", "Dandylion"] }, foe: Start = { monster: ["Wall"] };
  has(play(vortex, foe, use("Lightning Vortex")), "monster", 0, ...FLUFF);
  has(play({ ...vortex, monster: Array(4).fill("Small") }, foe, use("Lightning Vortex")), "monster", 0, ...Array(4).fill("Small"));
  const big: Start = { hand: ["Lightning Vortex", "Dandylion", "Huge", "Jinzo"] };
  for (const how of ["summon", "set"]) refuses(() => play(big, foe, use("Lightning Vortex"), `${how}:Jinzo`));
  const next = new Table({ hand: ["Raigeki"] }, { monster: ["Dandylion"], hand: ["Jinzo"] }, CARDS)
    .turns(2, use("Raigeki"), "1 summon:Jinzo", "1 card:Fluff Token");
  has(next, "monster", 1, "Fluff Token", "Jinzo");
  // They can still pay for an effect.
  has(play({ ...vortex, monster: ["Lonefire Blossom"], deck: ["Weed", "Small"] }, foe, use("Lightning Vortex"),
    use("Lonefire Blossom"), "card:Fluff Token"), "monster", 0, "Lonefire Blossom", "Fluff Token", "Weed");
});

test("Scapegoat rules out other summons that turn, unless its activation is negated", () => {
  has(play({ hand: [GOAT, "Small"] }, {}, use(GOAT), "set:Small"), "monster", 0, "Small", ...SHEEP);
  refuses(() => play({ hand: [GOAT, "Small"] }, {}, use(GOAT), "summon:Small"));
  refuses(() => play({ hand: [GOAT, "Small"] }, {}, "summon:Small", use(GOAT)));
  refuses(() => play({ hand: [GOAT], monster: ["Small", "Small"] }, {}, use(GOAT)));
  refuses(() => play({ hand: [GOAT], spell: [set("Call of the Haunted")], grave: ["Small"] }, {}, use(GOAT), use("Call of the Haunted")));
  has(play({ hand: [GOAT, "Small"] }, { spell: [set("Magic Jammer")], hand: ["Small"] },
    use(GOAT), theirs("Magic Jammer"), "summon:Small"), "monster", 0, "Small");
  refuses(() => play({ hand: [GOAT, "Small"] }, { spell: [OPP] }, use(GOAT), theirs(OPP), "summon:Small"));
});

test("Sheep Tokens can never be tributed for a summon by the one who made them", () => {
  const t = new Table({}, { spell: [set(GOAT)], hand: ["Jinzo"] }, CARDS);
  refuses(() => t.turns(2, theirs(GOAT), "1 summon:Jinzo"));
});

// The start of a phase --------------------------------------------------------

test("Cold Wave comes first in the main phase, and lasts through the other player's turn", () => {
  const T = "Mystical Space Typhoon", P = "Pot of Greed";
  refuses(() => play({ hand: [WAVE, P] }, {}, use(WAVE), use(P)));
  refuses(() => play({ hand: [WAVE, T] }, {}, use(WAVE), `set:${T}`));
  refuses(() => play({ hand: [WAVE, "Small"] }, {}, "summon:Small", use(WAVE)));
  refuses(() => play({ hand: [WAVE, P] }, {}, `set:${P}`, use(WAVE)));
  refuses(() => play({ hand: [WAVE], monster: ["Small"] }, {}, "to defence:Small", use(WAVE)));
  // A card that is face-up already cannot be used either, but a monster can.
  refuses(() => play({ hand: [WAVE, "Blackwing - Gale the Whirlwind"], monster: ["Blackwing - Bora the Spear"] },
    { spell: [OPP] }, use(WAVE), "special summon", theirs(OPP)));
  has(play({ hand: [WAVE], monster: ["Dark Armed Dragon"], grave: ["Small"] }, { monster: ["Wall"] },
    use(WAVE), use("Dark Armed Dragon"), "card:Wall"), "monster", 1);
  const two = (turns: number, ...more: string[]) =>
    new Table({ hand: [WAVE], deck: Array(9).fill(P) }, { deck: Array(9).fill(P) }, CARDS).turns(turns, use(WAVE), ...more);
  refuses(() => two(2, theirs(P)));
  two(3, `0 ${use(P)}`);
});
