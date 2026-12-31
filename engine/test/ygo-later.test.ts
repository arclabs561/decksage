// The cards played most from 2011 on.

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Player, Zone } from "../ygo/types.ts";
import type { Start } from "./ygo-table.ts";
import { Table, guard, set } from "./ygo-table.ts";
import { CARDS } from "./ygo-later-cards.ts";
import { CARDS as WITH_TOKENS } from "./ygo-reacting-cards.ts";

const play = (me: Start, foe: Start, ...choices: string[]): Table => new Table(me, foe, CARDS).turns(1, ...choices);
const turns = (count: number, me: Start, foe: Start, ...choices: string[]): Table =>
  new Table(me, foe, CARDS).turns(count, ...choices);
const refuses = (run: () => unknown) => assert.throws(run, /never came up/);
const holds = (t: Table, zone: Zone, player: Player, name: string, there = true) =>
  assert.equal(t.names(zone, player).includes(name), there, `${name} in ${zone}`);
const atk = (t: Table, name: string) => t.g.face(t.find(name, "monster")).atk;
const use = (name: string) => `activate:${name}`;

const CHAIN = "Fiendish Chain", VOID = "Vanity's Emptiness", LANCE = "Forbidden Lance", PAD = "Enemy Controller";
const SKILL = "Breakthrough Skill", ONE = "One for One", PORT = "Emergency Teleport", SMELL = "Anti-Spell Fragrance";
const REBORN = "Monster Reborn";
const SOUL = "Soul Charge", INSTANT = "Instant Fusion", TENKI = "Fire Formation - Tenki", DROP = "Forbidden Droplet";
const MIRROR = "Moon Mirror Shield", COSMOS = "Macro Cosmos", SUN = "Helios - The Primordial Sun";

// Gozen Match and Rivalry of Warlords -----------------------------------------

const MATCH = "Gozen Match", WARLORDS = "Rivalry of Warlords";

test("each player picks the one attribute to go on with, and the rest are sent away", () => {
  // Small is DARK, Light is LIGHT.
  const t = play({ monster: ["Small", "Light"], spell: [set(MATCH)] }, { monster: ["Small", "Light"] },
    use(MATCH), "0 keep:LIGHT", "1 keep:DARK");
  holds(t, "monster", 0, "Light");
  holds(t, "grave", 0, "Small");
  holds(t, "monster", 1, "Small");
  holds(t, "grave", 1, "Light");
});

test("a monster of another attribute can be set but not summoned", () => {
  const me = { monster: ["Light"], spell: [MATCH], hand: ["Small"], grave: ["Middle"] };
  refuses(() => play(me, {}, "summon:Small"));
  refuses(() => play({ ...me, hand: [REBORN] }, {}, use(REBORN)));
  holds(play(me, {}, "set:Small"), "monster", 0, "face-down card");
  holds(play({ ...me, hand: ["Light"] }, {}, "summon:Light"), "monster", 0, "Light");
  holds(play({ ...me, spell: [MATCH, "Royal Decree"] }, {}, "summon:Small"), "monster", 0, "Small");
});

test("a player goes on with what they had, and is not asked", () => {
  const t = play({ monster: ["Light"], spell: [MATCH], hand: ["Change of Heart"] }, { monster: ["Small"] },
    use("Change of Heart"));
  holds(t, "monster", 0, "Light");
  holds(t, "grave", 1, "Small");
  refuses(() => play({ monster: ["Light"], spell: [MATCH], hand: ["Change of Heart"] }, { monster: ["Small"] },
    use("Change of Heart"), "keep:DARK"));
});

test("a monster an attack turns face-up stays until the damage is worked out", () => {
  const t = play({ monster: ["Small"], spell: [MATCH] }, { monster: ["Light", set("Wall")] },
    "battle", "Small -> face-down card");
  assert.equal(t.life[0], 7000);
  holds(t, "grave", 1, "Wall");
});

test("a Set Gozen Match does nothing", () => {
  const t = play({ monster: ["Small", "Light"], spell: [set(MATCH)] }, {});
  holds(t, "monster", 0, "Small");
  holds(t, "monster", 0, "Light");
});

test("Rivalry of Warlords goes by the type of monster", () => {
  // Small is a Fiend, Fighter a Warrior.
  const t = play({ monster: ["Small", "Fighter"], spell: [set(WARLORDS)] }, {}, use(WARLORDS), "keep:Warrior");
  holds(t, "monster", 0, "Fighter");
  holds(t, "grave", 0, "Small");
});

// Evenly Matched ---------------------------------------------------------------

const EVEN = "Evenly Matched";

test("at the end of the Battle Phase the other player banishes face-down down to your number", () => {
  const t = play({ monster: ["Small", "Middle", "Huge"] }, { spell: [set(EVEN)] },
    "battle", "end battle", `1 ${use(EVEN)}`, "0 card:Small");
  assert.equal(t.names("monster", 0).length, 1);
  assert.equal(t.g.all("banished").length, 2);
  assert.ok(t.g.all("banished").every((id) => t.g.thing(id)!.state.down));
  holds(t, "grave", 1, EVEN);
});

test("what can be used at any time can answer at the end of the Battle Phase", () => {
  const tools = "Seven Tools of the Bandit";
  const t = play({ monster: ["Small", "Middle"], spell: [set(tools)] }, { spell: [set(EVEN)] },
    "battle", "end battle", `1 ${use(EVEN)}`, `0 ${use(tools)}`);
  assert.equal(t.names("monster", 0).length, 2);
});

test("Evenly Matched waits for the end of the Battle Phase, and for the other side to have more", () => {
  const me = { monster: ["Small", "Middle"] };
  // Activated before the attacks are over, one of them would not be made.
  refuses(() => play(me, { spell: [set(EVEN)] }, `1 ${use(EVEN)}`));
  refuses(() => play(me, { spell: [set(EVEN)] }, "battle", `1 ${use(EVEN)}`, "Small -> player"));
  refuses(() => play({ monster: ["Small"] }, { spell: [set(EVEN)] }, "battle", "end battle", `1 ${use(EVEN)}`));
});

test("Evenly Matched comes from the hand only to an empty field, and counts itself", () => {
  const from = (mine: string[], foe: Start) => play({ monster: mine }, foe, "battle", "end battle", `1 ${use(EVEN)}`);
  const t = from(["Small", "Middle", "Huge"], { hand: [EVEN] });
  assert.equal(t.names("monster", 0).length, 1);
  refuses(() => from(["Small"], { hand: [EVEN] }));
  refuses(() => from(["Small", "Middle", "Huge"], { hand: [EVEN], monster: ["Small"] }));
});

test("Evenly Matched cannot take tokens, which cannot be banished face-down", () => {
  const t = new Table({ hand: ["Scapegoat"], monster: ["Small"] }, { spell: [set(EVEN)] }, new Map([...WITH_TOKENS, ...CARDS]))
    .turns(1, use("Scapegoat"), "battle", "end battle", `1 ${use(EVEN)}`);
  assert.deepEqual(t.names("monster", 0), Array(4).fill("Sheep Token"));
  assert.deepEqual(t.g.all("banished").map((id) => t.g.known(id).card), ["Small"]);
});

// Infinite Impermanence --------------------------------------------------------

const IMP = "Infinite Impermanence", POT = "Pot of Greed";
const at = (name: string, place: number, down = false): [string, object] =>
  [name, { place, ...(down ? { down, pos: "defence" } : {}) }];

test("Infinite Impermanence negates a monster, from the hand if its player controls nothing", () => {
  const me = { monster: ["Zapper"] };
  holds(play(me, { monster: ["Huge"] }, use("Zapper")), "monster", 1, "Huge", false);
  holds(play(me, { monster: ["Huge"], spell: [set(IMP)] }, `1 ${use(IMP)}`, use("Zapper")),
    "monster", 1, "Huge");
  holds(play({ monster: ["Zapper", "Huge"] }, { hand: [IMP] }, `1 ${use(IMP)}`, use("Zapper")), "monster", 0, "Huge");
  refuses(() => play(me, { monster: ["Huge"], hand: [IMP] }, `1 ${use(IMP)}`));
  refuses(() => play({ monster: ["Small"] }, { spell: [set(IMP)] }, `1 ${use(IMP)}`));
});

test("one that was Set negates the spells and traps across from it for the turn", () => {
  // The other player's places are counted from their own side, so their second is your fourth.
  const pot = (theirs: number, mine: number) => play({ monster: ["Zapper"], hand: [POT] },
    { spell: [at(IMP, theirs, true)] }, `1 ${use(IMP)}`, use(POT), `place:spell ${mine}`);
  assert.equal(pot(1, 3).names("hand", 0).length, 1);
  assert.equal(pot(1, 1).names("hand", 0).length, 3);
});

test("one activated from the hand negates no column", () => {
  const t = play({ monster: ["Zapper"], hand: [POT] }, { hand: [IMP] },
    `1 ${use(IMP)}`, "1 place:spell 2", use(POT), "place:spell 2");
  assert.equal(t.names("hand", 0).length, 3);
});

test("what is already in the column is negated, and only for the turn", () => {
  const me = { monster: ["Zapper"], spell: [at(VOID, 2)], hand: [REBORN], grave: ["Huge"] };
  const foe = { spell: [at(IMP, 2, true)] };
  refuses(() => play(me, foe, use(REBORN)));
  holds(play(me, foe, `1 ${use(IMP)}`, use(REBORN), "place:spell 0"), "monster", 0, "Huge");
  refuses(() => turns(3, me, foe, `1 ${use(IMP)}`, "0 end", "1 end", use(REBORN)));
});

// Fiendish Chain ---------------------------------------------------------------

test("a chained monster is negated and cannot attack", () => {
  const t = play({ spell: [set(CHAIN)] }, { monster: ["Worker"] }, use(CHAIN));
  assert.equal(t.g.face(t.find("Worker", "monster")).negated, true);
  refuses(() => play({ monster: ["Worker"], spell: [set(CHAIN)] }, {}, use(CHAIN), "battle", "Worker -> player"));
});

test("the trap goes when the chained monster is destroyed", () => {
  const t = play({ spell: [set(CHAIN)], hand: ["Raigeki"] }, { monster: ["Worker"] }, use(CHAIN), use("Raigeki"));
  holds(t, "grave", 0, CHAIN);
});

test("a chained monster turned face-down is let go, and the trap outlives it", () => {
  const t = play({ spell: [set(CHAIN)], hand: ["Book of Moon", "Raigeki"] }, { monster: ["Worker"] },
    use(CHAIN), "pass", use("Book of Moon"), use("Raigeki"));
  holds(t, "spell", 0, CHAIN);
});

test("a monster that is negated already can still be chained", () => {
  const t = play({ spell: [set(SKILL), set(CHAIN)] }, { monster: ["Worker"] }, use(SKILL), "pass", use(CHAIN));
  holds(t, "spell", 0, CHAIN);
});

test("only a monster with an effect can be chained", () => {
  refuses(() => play({ spell: [set(CHAIN)] }, { monster: ["Small"] }, use(CHAIN)));
});

// Vanity's Emptiness -----------------------------------------------------------

test("nobody Special Summons under Vanity's Emptiness", () => {
  refuses(() => play({ hand: [REBORN], grave: ["Small"], spell: [[VOID, { live: true }]] }, {}, use(REBORN)));
});

test("it is destroyed when its player's card goes from the field to the graveyard", () => {
  const after = play({ monster: ["Small"], hand: ["Dark Hole"], spell: [[VOID, { live: true }]] }, {}, use("Dark Hole"));
  holds(after, "grave", 0, VOID);
});

test("it stays when only the other player's cards go there", () => {
  const t = play({ monster: ["Middle"], spell: [[VOID, { live: true }]] }, { monster: ["Small"] },
    "battle", "Middle -> Small");
  holds(t, "grave", 1, "Small");
  holds(t, "spell", 0, VOID);
});

test("a card discarded from a hand does not destroy it", () => {
  const t = play({ hand: Array(7).fill("Small"), spell: [[VOID, { live: true }]] }, {}, "end");
  holds(t, "grave", 0, "Small");
  holds(t, "spell", 0, VOID);
});

// Forbidden Lance --------------------------------------------------------------

test("other spells pass a lanced monster by", () => {
  const t = play({ monster: ["Middle"], hand: [LANCE, "Dark Hole"] }, {}, use(LANCE), use("Dark Hole"));
  holds(t, "monster", 0, "Middle");
});

test("the lance is over when the turn is", () => {
  assert.equal(atk(play({ monster: ["Huge"], hand: [LANCE] }, {}, use(LANCE)), "Huge"), 3000);
});

test("the lance's own loss of ATK decides a battle", () => {
  const t = play({ monster: ["Middle"], hand: [LANCE] }, { monster: ["Small"] },
    "battle", "Middle -> Small", use(LANCE), "card:Small");
  assert.equal(t.life[1], 8000 - 1600);
});

test("a lance frees its monster from a trap already on it", () => {
  // Its piercing works again, though the trap had negated it.
  const t = play({ monster: ["Airknight Parshath"], hand: [LANCE] }, { monster: [guard("Small")], spell: [set(CHAIN)] },
    `1 ${use(CHAIN)}`, "pass", use(LANCE),
    "battle", "Airknight Parshath -> Small");
  assert.equal(t.life[1], 8000 - 100);
});

test("there is nothing to lance on an empty field", () => {
  refuses(() => play({ hand: [LANCE] }, {}, use(LANCE)));
});

// Enemy Controller -------------------------------------------------------------

test("the controller turns a monster to defence when there is nothing to tribute", () => {
  const t = play({ hand: [PAD] }, { monster: ["Middle"] }, use(PAD));
  assert.equal(t.g.thing(t.find("Middle", "monster"))!.state.pos, "defence");
  holds(t, "monster", 1, "Middle");
});

test("tributing a monster takes control instead, until the end of the turn", () => {
  const t = play({ monster: ["Small"], hand: [PAD] }, { monster: ["Middle"] },
    use(PAD), "yes:tribute to take control", "battle", "Middle -> player");
  holds(t, "grave", 0, "Small");
  assert.equal(t.life[1], 8000 - 1800);
  holds(t, "monster", 1, "Middle");
});

test("declining the tribute keeps the monster", () => {
  const t = play({ monster: ["Small"], hand: [PAD] }, { monster: ["Middle"] }, use(PAD), "no");
  holds(t, "monster", 0, "Small");
  assert.equal(t.g.thing(t.find("Middle", "monster"))!.state.pos, "defence");
});

test("a face-down monster cannot be chosen", () => {
  refuses(() => play({ hand: [PAD] }, { monster: [set("Middle"), "Small"] }, use(PAD), "card:face-down card"));
});

test("the controller needs a face-up monster on the other side", () => {
  refuses(() => play({ monster: ["Small"], hand: [PAD] }, { monster: [set("Middle")] }, use(PAD)));
});

// Breakthrough Skill -----------------------------------------------------------

test("the skill negates for the turn only", () => {
  const t = play({ spell: [set(SKILL)] }, { monster: ["Worker"] }, use(SKILL));
  holds(t, "grave", 0, SKILL);
  assert.ok(!t.g.face(t.find("Worker", "monster")).negated);
  // One already negated cannot be chosen again, which shows that it was.
  refuses(() => play({ spell: [set(SKILL), set(SKILL)] }, { monster: ["Worker"] }, use(SKILL), "pass", use(SKILL)));
  refuses(() => play({ spell: [set(SKILL)] }, { monster: ["Small"] }, use(SKILL)));
});

test("from the graveyard the skill is banished to negate, on its player's turn", () => {
  const t = play({ grave: [SKILL] }, { monster: ["Worker"] }, use(SKILL));
  holds(t, "banished", 0, SKILL);
  // Negated, the wall does not send its attacker back.
  const attacked = play({ grave: [SKILL], monster: ["Middle"] }, { monster: [guard("Wall of Illusion")] },
    use(SKILL), "battle", "Middle -> Wall of Illusion");
  holds(attacked, "monster", 0, "Middle");
});

test("the graveyard effect waits a turn, and is not for the other player's turn", () => {
  refuses(() => play({ spell: [set(SKILL)] }, { monster: ["Worker", "Worker"] }, use(SKILL), use(SKILL)));
  refuses(() => play({ monster: ["Worker"] }, { grave: [SKILL] }, `1 ${use(SKILL)}`));
});

// One for One ------------------------------------------------------------------

// The last card of a deck given here is the one drawn for the turn.
const SPARE = "Raigeki";

test("a monster sent from the hand brings a Level 1 monster from the deck", () => {
  const t = play({ hand: [ONE, "Small"], deck: ["Pip", SPARE] }, {}, use(ONE), "position:attack");
  holds(t, "grave", 0, "Small");
  holds(t, "monster", 0, "Pip");
});

test("it can be the only Level 1 monster that is sent, only if another is left", () => {
  refuses(() => play({ hand: [ONE, "Pip"], deck: [SPARE] }, {}, use(ONE)));
  const t = play({ hand: [ONE, "Pip", "Pip"], deck: [SPARE] }, {}, use(ONE), "position:attack");
  holds(t, "grave", 0, "Pip");
  holds(t, "monster", 0, "Pip");
});

test("it needs a monster to send and nothing above Level 1 will do", () => {
  refuses(() => play({ hand: [ONE], deck: [SPARE] }, {}, use(ONE)));
  refuses(() => play({ hand: [ONE, "Small"], deck: ["Mind", SPARE] }, {}, use(ONE)));
});

// Emergency Teleport -----------------------------------------------------------

test("a teleported monster stays until the End Phase and is then banished", () => {
  const t = play({ hand: [PORT], deck: ["Mind", SPARE] }, {}, use(PORT), "position:attack", "battle", "Mind -> player");
  assert.equal(t.life[1], 8000 - 800);
  holds(t, "banished", 0, "Mind");
});

test("one teleported in the End Phase is still banished that turn", () => {
  const t = play({ spell: [set(PORT)], deck: ["Mind", SPARE] }, { spell: [set(CHAIN)] },
    "end", "pass", use(PORT), "position:attack");
  holds(t, "banished", 0, "Mind");
});

test("only a Psychic monster of Level 3 or lower can be teleported", () => {
  refuses(() => play({ hand: [PORT], deck: ["Great Mind", "Pip", SPARE] }, {}, use(PORT)));
});

// Anti-Spell Fragrance ---------------------------------------------------------

test("under the fragrance no spell is activated from the hand", () => {
  refuses(() => play({ hand: ["Raigeki"] }, { monster: ["Small"], spell: [[SMELL, { live: true }]] }, use("Raigeki")));
});

test("a set spell waits for its player's next turn", () => {
  const smell: Start = { spell: [[SMELL, { live: true }]], monster: ["Small"] };
  refuses(() => play({ hand: ["Raigeki"] }, smell, "set:Raigeki", use("Raigeki")));
  refuses(() => turns(2, { hand: [LANCE], monster: ["Worker"] }, smell, `set:${LANCE}`, "end", use(LANCE)));
  const t = turns(3, { hand: ["Raigeki"] }, smell, "set:Raigeki", "end", "end", use("Raigeki"));
  holds(t, "grave", 1, "Small");
});

test("traps are left alone, and can answer on the other player's turn", () => {
  turns(2, { hand: [CHAIN] }, { monster: ["Worker"], spell: [[SMELL, { live: true }]] },
    `set:${CHAIN}`, "end", use(CHAIN));
});

// Soul Charge ------------------------------------------------------------------

test("Soul Charge brings back as many as are picked, at 1000 life each", () => {
  const t = play({ hand: [SOUL], grave: ["Small", "Middle", "Huge"] }, {},
    use(SOUL), "number:2", "card:Huge", "position:attack", "position:attack");
  holds(t, "monster", 0, "Huge");
  holds(t, "grave", 0, "Middle");
  assert.equal(t.life[0], 6000);
});

test("there is no Battle Phase on the turn of a Soul Charge", () => {
  refuses(() => play({ hand: [SOUL], grave: ["Small"] }, {}, use(SOUL), "position:attack", "battle"));
  turns(3, { hand: [SOUL], grave: ["Small"] }, {}, use(SOUL), "position:attack", "end", "end", "battle");
});

test("no more are offered than there is room for, and once a turn only", () => {
  const full = ["Small", "Small", "Small", "Small"];
  refuses(() => play({ hand: [SOUL], monster: full, grave: ["Huge", "Middle"] }, {}, use(SOUL), "number:2"));
  refuses(() => play({ hand: [SOUL, SOUL], grave: ["Small", "Huge"] }, {}, use(SOUL), "number:1", "card:Huge", use(SOUL)));
  refuses(() => play({ hand: [SOUL], monster: [...full, "Small"], grave: ["Huge"] }, {}, use(SOUL)));
});

test("Soul Charge cannot follow a Battle Phase", () => {
  refuses(() => play({ hand: [SOUL], grave: ["Small"] }, {}, "battle", use(SOUL)));
});

// Instant Fusion ---------------------------------------------------------------

test("an instant fusion costs 1000, cannot attack and is destroyed in the End Phase", () => {
  const t = play({ hand: [INSTANT], extra: ["Pair"] }, {}, use(INSTANT), "position:attack");
  holds(t, "grave", 0, "Pair");
  assert.equal(t.life[0], 7000);
  refuses(() => play({ hand: [INSTANT], extra: ["Pair"] }, {}, use(INSTANT), "position:attack", "battle", "Pair -> player"));
});

test("only a Fusion Monster of Level 5 or lower comes out, and only for life you have", () => {
  refuses(() => play({ hand: [INSTANT], extra: ["Grand"] }, {}, use(INSTANT)));
  refuses(() => play({ hand: [INSTANT], extra: ["Pair"], life: 900 }, {}, use(INSTANT)));
});

// Fire Formation - Tenki -------------------------------------------------------

test("Tenki searches a small Beast-Warrior and raises your Beast-Warriors", () => {
  const t = play({ hand: [TENKI], monster: ["Chief", "Small"], deck: ["Scout", SPARE] }, { monster: ["Chief"] },
    use(TENKI), "yes:add a card");
  holds(t, "hand", 0, "Scout");
  assert.deepEqual(t.g.all("monster").map((id) => t.g.face(id).atk).toSorted(), [1000, 2000, 2100]);
});

test("Tenki does not search a Level 5 one, and need not search at all", () => {
  refuses(() => play({ hand: [TENKI], deck: ["Chief", SPARE] }, {}, use(TENKI), "yes:add a card"));
  holds(play({ hand: [TENKI], deck: ["Scout", SPARE] }, {}, use(TENKI), "no"), "hand", 0, "Scout", false);
});

// Forbidden Droplet ------------------------------------------------------------

test("each card sent halves and negates one monster", () => {
  const t = play({ hand: [DROP, "Small"] }, { monster: ["Chief", "Worker"] }, use(DROP), "card:Chief");
  holds(t, "grave", 0, "Small");
  assert.equal(atk(t, "Chief"), 2000);
  // It is over when the turn is, so the battle shows it.
  const fought = play({ monster: ["Middle"], hand: [DROP, "Small"] }, { monster: ["Chief"] }, use(DROP), "battle",
    "Middle -> Chief");
  assert.equal(fought.life[1], 8000 - 800);
});

test("what was sent cannot be answered by that type of card", () => {
  // Magic Jammer can only be chained to the spell itself, so it cannot simply wait.
  const JAMMER = "Magic Jammer";
  const foe: Start = { monster: ["Worker"], hand: ["Small"], spell: [set(JAMMER)] };
  refuses(() => play({ hand: [DROP], spell: [set(SKILL)], deck: [SPARE] }, foe,
    use(DROP), `card:${SKILL}`, `1 ${use(JAMMER)}`));
  play({ hand: [DROP, "Small"] }, foe, use(DROP), `1 ${use(JAMMER)}`);
});

test("the droplet needs a monster with an effect to work on and a card to send", () => {
  refuses(() => play({ hand: [DROP, "Small"] }, { monster: ["Small"] }, use(DROP)));
  refuses(() => play({ monster: ["Worker"] }, { spell: [set(DROP)] }, `1 ${use(DROP)}`));
});

// Moon Mirror Shield -----------------------------------------------------------

test("the shield makes its monster 100 stronger than the one it battles", () => {
  const t = play({ monster: ["Small"], hand: [MIRROR] }, { monster: ["Huge"] }, use(MIRROR), "battle", "Small -> Huge");
  holds(t, "grave", 1, "Huge");
  assert.equal(t.life[1], 7900);
  assert.equal(atk(t, "Small"), 1000);
});

test("a shield that leaves the field is paid for and goes back to the deck", () => {
  const t = play({ monster: ["Small"], hand: [MIRROR, "Raigeki"] }, { monster: ["Huge"] }, use(MIRROR),
    "battle", "Small -> Huge");
  assert.equal(t.life[0], 8000);
  const gone = play({ monster: ["Small"], hand: [MIRROR, "Dark Hole"] }, {}, use(MIRROR), use("Dark Hole"),
    "yes:place it on top");
  holds(gone, "grave", 0, MIRROR, false);
  holds(gone, "deck", 0, MIRROR);
  assert.equal(gone.life[0], 7500);
});

// Macro Cosmos -----------------------------------------------------------------

test("under Macro Cosmos what would go to the graveyard is banished", () => {
  const t = play({ hand: ["Raigeki"], spell: [set(COSMOS)] }, { monster: ["Small"] }, use(COSMOS), use("Raigeki"));
  holds(t, "banished", 1, "Small");
  holds(t, "banished", 0, "Raigeki");
});

test("it can bring Helios from the deck as it resolves", () => {
  const t = play({ spell: [set(COSMOS)], deck: [SUN, SPARE] }, {}, use(COSMOS), "yes:summon Helios", "position:attack");
  holds(t, "monster", 0, SUN);
});
