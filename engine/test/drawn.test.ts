// The ten cards drawn at random, each doing everything it says.

import assert from "node:assert/strict";
import { test } from "node:test";
import { CARDS } from "./drawn-cards.ts";
import { Table } from "./table.ts";

test("Alvarez raises your Vampires, and leaves to bring one back", () => {
  const t = new Table(CARDS,
    { field: ["Alvarez, the Demon Castle", "Bat", "Small"], graveyard: ["Bat", "Small"], stones: 1 },
    { field: ["Bat"], graveyard: ["Bat"] });
  const sizes = () => t.g.all("field").map((id) => t.g.face(id)).filter((f) => f.name === "Bat")
    .map((f) => f.atk);
  assert.deepEqual(sizes(), [300, 100]);
  t.turns(1, "activate");
  assert.deepEqual(sizes(), [100, 100]);
  assert.deepEqual(t.names("hand", 0), ["Bat"]);
  assert.deepEqual(t.names("graveyard", 0), ["Small", "Alvarez, the Demon Castle"]);
});

test("Alvarez cannot be played off with no Vampire to bring back, or no will", () => {
  const offer = (graveyard: string[], stones: number) => () => new Table(CARDS,
    { field: ["Alvarez, the Demon Castle"], graveyard, stones }).turns(1, "activate");
  assert.throws(offer(["Small"], 1), /never came up/);
  assert.throws(offer(["Bat"], 0), /never came up/);
});

test("Summoning finds one Fairy Tale resonator, or up to two with the right ruler", () => {
  const start = (ruler: string) => new Table(CARDS, {
    ruler, hand: ["Summoning from the Fairy Tale World"], stones: 1,
    deck: ["Small", "Tale", "Big", "Other Tale", "Bat"],
  });
  const one = start("Plain Ruler").turns(1, "play", "Other Tale");
  assert.deepEqual(one.names("hand", 0), ["Other Tale"]);
  assert.deepEqual(one.names("deck", 0).sort(), ["Bat", "Big", "Small", "Tale"]);
  assert.throws(() => start("Plain Ruler").turns(1, "play", "Tale+Other Tale"), /choose 0 to 1/);
  assert.throws(() => start("Plain Ruler").turns(1, "play", "Big"), /never came up/);
  const two = start("Millium").turns(1, "play", "Tale+Other Tale");
  assert.deepEqual(two.names("hand", 0), ["Tale", "Other Tale"]);
  const none = start("Millium").turns(1, "play");
  assert.deepEqual(none.names("hand", 0), []);
});

test("Prideful Mage cancels a spell when you are nearly dead, unless its player pays", () => {
  const start = (life: number, stones: number) => new Table(CARDS,
    { hand: ["Big"], stones }, { hand: ["Prideful Mage"], stones: 1, life });
  const play = ["play:Big", "1 Prideful Mage"];
  assert.deepEqual(start(2000, 1).turns(1, ...play).names("field"), ["Prideful Mage"]);
  assert.deepEqual(start(2100, 1).turns(1, ...play).names("field", 0), ["Big"]);
  const paid = start(2000, 2).turns(1, ...play, "0 pay {1}");
  assert.deepEqual(paid.names("field", 0), ["Big"]);
  assert.ok(paid.g.all("stones").every((id) => paid.g.thing(id)!.state.rested));
  assert.deepEqual(start(2000, 2).turns(1, ...play, "0 no").names("graveyard", 0), ["Big"]);
});

test("Starving Dragon draws, and puts something cheap down when it dies", () => {
  const start = () => new Table(CARDS,
    { hand: ["Starving Dragon", "Costly", "Fire Bolt"], deck: ["Small", "Big"], stones: 1 });
  const t = start().turns(1, "play:Starving Dragon");
  assert.deepEqual(t.names("hand", 0), ["Costly", "Fire Bolt", "Big"]);
  t.do(t.g.do({ type: "destroy", id: t.find("Starving Dragon") }));
  t.turns(1, "0 Big");
  assert.deepEqual(t.names("field"), ["Big"]);
  assert.deepEqual(t.names("hand", 0), ["Costly", "Fire Bolt"]);
});

test("Starving Dragon does nothing when it leaves for anywhere else", () => {
  const t = new Table(CARDS, { field: ["Starving Dragon"], hand: ["Big"] });
  t.do(t.g.do({ type: "move", id: t.find("Starving Dragon"), to: "hand" }));
  assert.ok(!t.g.anyFired);
});

test("a stolen Starving Dragon feeds whoever had it", () => {
  const t = new Table(CARDS, { field: ["Starving Dragon"], hand: ["Big"] }, { hand: ["Small"] });
  t.do(t.g.do({ type: "control", id: t.find("Starving Dragon"), player: 1 }));
  t.do(t.g.do({ type: "destroy", id: t.find("Starving Dragon") }));
  t.turns(1, "1 Small");
  assert.deepEqual([t.names("field", 0), t.names("field", 1)], [[], ["Small"]]);
  assert.deepEqual(t.names("graveyard", 0), ["Starving Dragon"]);
});

const TINDALOS = "Angled Fires of Tindalos";
const counted = (t: Table) => t.g.all("field").filter((id) => t.g.face(id).name === TINDALOS)
  .map((id) => t.g.thing(id)!.state.counters!["limit"]);

test("Tindalos is as big as its X, some of which can be paid with life", () => {
  const start = (life = 4000) => new Table(CARDS, { hand: [TINDALOS], stones: 3, life });
  const t = start().turns(1, "play", "X = 2");
  assert.deepEqual(t.size(TINDALOS), [200, 200]);
  assert.equal(t.g.table.life[0], 4000);
  const u = start().turns(1, "play", "X = 5", "800 life");
  assert.deepEqual(u.size(TINDALOS), [500, 500]);
  assert.equal(u.g.table.life[0], 3200);
  assert.equal(u.g.all("stones").filter((id) => u.g.thing(id)!.state.rested).length, 2);
  assert.equal(start().turns(1, "play", "X = 12").g.table.life[0], 2000);
  assert.throws(() => start().turns(1, "play", "X = 13"), /never came up/);
  assert.throws(() => start(300).turns(1, "play", "X = 4"), /never came up/);
});

test("Tindalos loses a counter when it attacks or blocks, and dies without any", () => {
  const on = (n: number) => [[TINDALOS, { counters: { limit: n }, arrived: 0 }]] as const;
  const t = new Table(CARDS, { field: on(2) }).turns(1, "battle", TINDALOS);
  assert.deepEqual(t.size(TINDALOS), [100, 100]);
  assert.deepEqual(new Table(CARDS, { field: on(1) }).turns(1, "battle", TINDALOS).names("field"), []);
  const b = new Table(CARDS, { field: [["Small", { arrived: 0 }]] }, { field: on(5) })
    .turns(1, "battle", "Small", "block");
  assert.deepEqual(b.names("field"), [TINDALOS]);
  assert.deepEqual(counted(b), [4]);
});

test("Tindalos destroys what it damages", () => {
  const t = new Table(CARDS, { field: [[TINDALOS, { counters: { limit: 1 } }]] }, { field: ["Big"] });
  t.hit(TINDALOS, t.find("Big"), 100);
  assert.deepEqual(t.turns(1).names("field"), [TINDALOS]);
});

test("the other player's chants cannot aim at Tindalos, but yours can", () => {
  const field = [[TINDALOS, { counters: { limit: 2 } }]] as const;
  const bolt = { hand: ["Fire Bolt"], stones: 1 };
  assert.throws(() => new Table(CARDS, bolt, { field }).turns(1, "play:Fire Bolt"), /never came up/);
  const own = new Table(CARDS, { ...bolt, field }).turns(1, "play:Fire Bolt");
  assert.deepEqual(own.names("field"), []);
});

test("nobody can answer Tindalos when its player has a Cthulhu J-ruler", () => {
  const start = (field: string[]) => new Table(CARDS, { field, hand: [TINDALOS], stones: 2 },
    { hand: ["Prideful Mage"], stones: 1, life: 1000 }).turns(1, "play", "X = 1", "1 Prideful Mage");
  assert.deepEqual(start([]).names("field", 0), []);
  assert.deepEqual(start(["Cthulhu Lord"]).names("field", 0), ["Cthulhu Lord", TINDALOS]);
});

test("Tindalos copies itself once a turn, on your turn, with one ruler", () => {
  const field = [[TINDALOS, { x: 3 }]] as const;
  const t = new Table(CARDS, { field, stones: 2 }).turns(1, "activate");
  assert.deepEqual(counted(t), [2, 5]); // its own Limit (3), and 2 more
  assert.throws(() => t.turns(1, "0 activate"), /never came up/);
  assert.throws(() => new Table(CARDS, { field, stones: 2 }).turns(1, "activate", "activate"),
    /never came up/);
  const two = { field: [...field, "Cthulhu Lord"], stones: 2 };
  assert.throws(() => new Table(CARDS, two).turns(1, "activate"), /never came up/);
});

test("a token costs nothing, and is gone once it leaves the field", () => {
  const field = [[TINDALOS, { x: 3 }]] as const;
  const t = new Table(CARDS, { field, stones: 1 }).turns(1, "activate");
  const token = t.g.all("field").at(-1)!;
  assert.deepEqual(t.g.face(token).cost, { colours: [], generic: 0, x: 0 });
  t.do(t.g.do({ type: "destroy", id: token }));
  assert.deepEqual([t.names("field"), t.names("graveyard")], [[TINDALOS], []]);
});

const RIVEN = "Riven Emotion: Compassion and Indifference";

test("Riven Emotion stops damage by cards without all five colours until your next main phase", () => {
  const t = new Table(CARDS, { hand: [RIVEN], stones: 5, field: ["Small"] }).turns(1, "play");
  t.hit("Small", "p1", 100);
  assert.deepEqual(t.g.table.life, [4000, 4000]);
  t.hit(RIVEN, "p1", 100);
  assert.equal(t.g.table.life[1], 3900);
  t.turns(1);
  t.hit("Small", "p1", 100);
  assert.equal(t.g.table.life[1], 3900);
  t.turns(1);
  t.hit("Small", "p1", 100);
  assert.equal(t.g.table.life[1], 3800);
});

test("Riven Emotion may return another card, and only if it was played", () => {
  const start = (field: string[]) => new Table(CARDS, { hand: [RIVEN], stones: 5 }, { field });
  assert.deepEqual(start(["Big"]).turns(1, "play").names("field", 1), ["Big"]);
  const t = start(["Big", "Alvarez, the Demon Castle"]).turns(1, "play", "Alvarez, the Demon Castle");
  assert.deepEqual([t.names("field", 1), t.names("hand", 1)], [["Big"], ["Alvarez, the Demon Castle"]]);
  const put = new Table(CARDS, { hand: [RIVEN], field: ["Small"] });
  put.do(put.g.do({ type: "move", id: put.find(RIVEN, "hand"), to: "field" }));
  assert.equal(put.g.anyFired, false);
});

test("Riven Emotion's player gains the life it takes", () => {
  const t = new Table(CARDS, { field: [[RIVEN, { arrived: 0 }]], life: 1000 }).turns(1, "battle", RIVEN);
  assert.deepEqual(t.g.table.life, [1400, 3600]);
});

test("Yggdrasil saves its player once a game, and fetches Alice and the blade", () => {
  const start = () => new Table(CARDS, { field: [["Big", { arrived: 0 }]] }, {
    ruler: "Yggdrasil, the World Tree", life: 300, hand: ["Blade"], deck: ["Avatar", ...Array(9).fill("Small")],
  });
  const names = ["Avatar of the Seven Lands, Alice", "Blade of the Seven Lands, Excalibur X"];
  const t = start().turns(1, "battle", "attack player", "yes", names[0]!, names[1]!);
  assert.deepEqual([t.g.table.life[1], t.names("field", 1).sort()], [100, names]);
  t.hit("Big", "p1", 900);
  assert.equal(t.g.table.life[1], -800);
  const u = start().turns(1, "battle", "attack player");
  assert.deepEqual([u.g.table.life[1], u.names("field", 1)], [100, []]);
});

test("Yggdrasil does not save its player from their own cards, or from lost life", () => {
  const start = () => new Table(CARDS, { field: ["Big"], ruler: "Yggdrasil, the World Tree", life: 300 });
  const t = start();
  t.hit("Big", "p0", 900);
  assert.equal(t.g.table.life[0], -600);
  const u = start();
  u.do(u.g.do({ type: "life", player: 0, change: -300 }));
  assert.equal(u.g.table.life[0], 0);
});

const CHARLOTTE = "Dark Charlotte, Alternative";

test("Dark Charlotte is bigger for each Dark Sphere you control", () => {
  const t = new Table(CARDS, { field: [CHARLOTTE, "Sphere", "Sphere"] }, { field: ["Sphere"] });
  assert.deepEqual(t.size(CHARLOTTE), [700, 700]);
});

test("Dark Charlotte plays Excalibur Fallen for nothing, given five keyword abilities", () => {
  const start = (...more: string[]) => new Table(CARDS,
    { field: [CHARLOTTE, ...more], deck: ["Excalibur Fallen", ...Array(9).fill("Small")] },
    { field: ["Big"] });
  const t = start("Teacher").turns(1, "battle", "attack player", "yes", "card:Excalibur Fallen", "card:Big");
  assert.deepEqual([t.names("field", 1), t.names("graveyard", 0)], [[], ["Excalibur Fallen"]]);
  assert.throws(() => start().turns(1, "battle", "attack player", "yes"), /never came up/);
  const no = start("Teacher").turns(1, "battle", "attack player", "yes");
  assert.deepEqual(no.names("field", 1), ["Big"]);
});

test("Dark Charlotte is swift and safe from light only while ordered", () => {
  // It arrives on turn 1, the turn that is played.
  const field = (ordered: boolean) => ({ field: [[CHARLOTTE, { ordered, arrived: 1 }]] as const });
  const swift = (o: boolean) => new Table(CARDS, field(o)).turns(1, "battle", CHARLOTTE);
  assert.equal(swift(true).g.table.life[1], 3700);
  assert.throws(() => swift(false), /never came up/);
  const bolt = (o: boolean, name: string) =>
    new Table(CARDS, { hand: [name], stones: 1 }, field(o)).turns(1, `play:${name}`);
  assert.throws(() => bolt(true, "Light Bolt"), /never came up/);
  assert.deepEqual(bolt(false, "Light Bolt").names("field"), []);
  assert.deepEqual(bolt(true, "Fire Bolt").names("field"), []);
});

const BRAD = "Brad and Ki Lua";

test("Brad and Ki Lua cost {G} less for a ruler with one of their names", () => {
  const start = (ruler: string, stones: number) =>
    new Table(CARDS, { hand: [BRAD], ruler, stones }).turns(1, `play:${BRAD}`);
  assert.deepEqual(start("Brad Ruler", 2).names("field"), [BRAD]);
  assert.throws(() => start("Brad Ruler", 1), /never came up/);
  assert.throws(() => start("Plain Ruler", 2), /never came up/);
});

test("Brad and Ki Lua draw with a knowledge counter, once a turn", () => {
  const start = () => new Table(CARDS, { field: [BRAD], stones: 4 });
  const t = start().turns(1, `${BRAD}: knowledge`);
  assert.deepEqual(t.g.thing(t.find("Plain Ruler", "ruler"))!.state.counters, { knowledge: 1 });
  assert.equal(t.names("hand", 0).length, 1);
  assert.throws(() => start().turns(1, `${BRAD}: knowledge`, `${BRAD}: knowledge`), /never came up/);
});

test("Brad and Ki Lua double for the turn and take an ice counter", () => {
  const t = new Table(CARDS, { field: [BRAD], stones: 1 });
  const id = t.find("Plain Ruler", "ruler");
  t.do(t.g.do({ type: "counters", id, name: "ice", change: 2 }));
  t.turns(1, `${BRAD}: double`, "battle", BRAD);
  assert.equal(t.g.table.life[1], 3000);
  assert.deepEqual(t.g.thing(id)!.state.counters, { ice: 1 });
  assert.deepEqual(t.size(BRAD), [500, 500]);
});

test("Brad and Ki Lua bring in a ruler when they leave, and expel Moonchild", () => {
  const start = (ruler: string, ...outside: string[]) => {
    const t = new Table(CARDS, { field: [BRAD], hand: ["Small"], ruler, outside });
    t.do(t.g.do({ type: "move", id: t.find(BRAD), to: "hand" }));
    return t;
  };
  const t = start("Ki Lua Ruler", "Brad Ruler", "Plain Ruler").turns(1, "will coin", "play:Small");
  assert.deepEqual(t.names("ruler", 0), ["Brad, Ruler"]);
  assert.deepEqual(t.names("outside", 0), ["Plain Ruler", "Ki Lua, Ruler"]);
  assert.deepEqual([t.names("field", 0), t.names("items")], [["Small"], []]);
  const u = start("Ki Lua Ruler", "Brad Ruler").turns(1, "ice counters");
  assert.deepEqual(u.g.thing(u.find("Brad, Ruler", "ruler"))!.state.counters, { ice: 2 });
  for (const no of [start("Plain Ruler", "Brad Ruler"), start("Ki Lua Ruler", "Plain Ruler")]) {
    assert.throws(() => no.turns(1, "will coin"), /never came up/);
  }
});

test("a will coin is only spent when stones are not enough", () => {
  const t = new Table(CARDS, { field: [BRAD], hand: ["Small", "Big"], ruler: "Brad Ruler", outside: ["Brad Ruler"], stones: 1 });
  t.do(t.g.do({ type: "destroy", id: t.find(BRAD) }));
  t.turns(1, "will coin", "play:Small");
  assert.deepEqual(t.names("items"), ["Will Coin"]);
});

test("a ruler that is the last one is not expelled, and an expelled one stays out", () => {
  const t = new Table(CARDS, { field: [BRAD], ruler: "Ki Lua Ruler", outside: ["Ki Lua Ruler"] });
  t.do(t.g.do({ type: "destroy", id: t.find(BRAD) }));
  t.turns(1, "will coin");
  assert.equal(t.names("ruler", 0).length, 2);
  const u = new Table(CARDS, { field: [BRAD, BRAD], ruler: "Ki Lua Ruler", outside: ["Brad Ruler"] });
  u.do(u.g.do({ type: "destroy", id: u.find(BRAD) }));
  u.turns(1, "will coin");
  u.do(u.g.do({ type: "destroy", id: u.find(BRAD) }));
  assert.throws(() => u.turns(1, "will coin"), /never came up/);
});

const VALENTINA = "Valentina, Owner of the Theater";

test("Valentina takes the other player's resonators for as long as she stays", () => {
  const t = new Table(CARDS, { hand: [VALENTINA], stones: 1 }, { field: ["Big", "Small", "Sphere"] });
  t.turns(1, `play:${VALENTINA}`);
  assert.deepEqual(t.names("field", 0).sort(), ["Big", "Small", VALENTINA]);
  assert.deepEqual(t.names("field", 1), ["Sphere"]);
  t.do(t.g.do({ type: "destroy", id: t.find(VALENTINA) }));
  assert.deepEqual(t.names("field", 1).sort(), ["Big", "Small", "Sphere"]);
});

test("a later claim outlives Valentina, and hers ends under it", () => {
  const start = () => new Table(CARDS, { hand: [VALENTINA], stones: 1 }, { field: ["Big"] })
    .turns(1, `play:${VALENTINA}`);
  const t = start();
  t.do(t.g.do({ type: "control", id: t.find("Big"), player: 1 }));
  t.do(t.g.do({ type: "destroy", id: t.find(VALENTINA) }));
  assert.deepEqual(t.names("field", 1), ["Big"]);
  const u = start();
  u.do(u.g.do({ type: "control", id: u.find("Big"), player: 0 }));
  u.do(u.g.do({ type: "destroy", id: u.find(VALENTINA) }));
  assert.deepEqual(u.names("field", 0), ["Big"]);
});

test("Valentina takes nothing if she is gone before her effect resolves", () => {
  const v = new Table(CARDS, { hand: [VALENTINA] }, { field: ["Big"] });
  v.do(v.g.do({ type: "move", id: v.find(VALENTINA, "hand"), to: "field" }));
  v.do(v.g.do({ type: "destroy", id: v.find(VALENTINA) }));
  v.turns(1);
  assert.deepEqual(v.names("field", 1), ["Big"]);
});
