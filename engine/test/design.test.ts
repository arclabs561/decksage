// The ten cards the engine was designed against, each doing the thing that makes
// it awkward. Facts are made up except names, races and attributes.

import assert from "node:assert/strict";
import { test } from "node:test";
import { design } from "../fow/cards/design.ts";
import { playerRef } from "../fow/types.ts";
import type { Entry } from "../fow/rules.ts";
import type { Id } from "../fow/types.ts";
import { CARDS } from "./design-cards.ts";
import { Table, resonator, vanilla } from "./table.ts";

/** Runs a chant's text on one card, without playing it. */
function cast(t: Table, key: keyof typeof design, id: Id): void {
  const [ability] = design[key].front;
  assert.ok(ability?.kind === "chant" && ability.script.run);
  t.do(ability.script.run({
    g: t.g, self: id, you: 0, x: 0, event: null, awakened: false, targets: [[id]],
  }));
}

test("Pandora does judgment, destroys every resonator, and stays", () => {
  const t = new Table(CARDS,
    { ruler: "Pandora, Girl of the Box / Pandora of Light", stones: 5, field: ["Small"] },
    { field: ["Big"] });
  t.turns(1, "judgment");
  assert.deepEqual(t.names("field"), ["Pandora of Light"]);
  assert.deepEqual(t.names("graveyard").sort(), ["Big", "Small"]);
});

test("a destroyed J-ruler goes back to the ruler area and cannot do judgment again", () => {
  const t = new Table(CARDS,
    { ruler: "Pandora, Girl of the Box / Pandora of Light", stones: 5 });
  t.turns(1, "judgment");
  t.do(t.g.do({ type: "destroy", id: t.find("Pandora of Light") }));
  assert.deepEqual(t.names("ruler", 0), ["Pandora, Girl of the Box"]);
  assert.throws(() => t.turns(2, "judgment"), /never came up/);
});

test("Chamimi raises your other cards, new ones too, and stops when Chamimi leaves", () => {
  const t = new Table(CARDS,
    { ruler: "Chamimi / Chamimi, Guardian of the Sacred Bow", stones: 6, field: ["Small"], hand: ["Big"] },
    { field: ["Fire Imp"] });
  t.turns(1, "judgment", "play:Big");
  assert.deepEqual(t.size("Small"), [700, 700]);
  assert.deepEqual(t.size("Big"), [1300, 1300]);
  assert.deepEqual(t.size("Fire Imp"), [200, 400]);
  assert.deepEqual(t.size("Chamimi, Guardian of the Sacred Bow"), [700, 700]);
  t.do(t.g.do({ type: "destroy", id: t.find("Chamimi, Guardian of the Sacred Bow") }));
  assert.deepEqual(t.size("Small"), [300, 300]);
});

test("Cherudim destroys and grows only if awakened", () => {
  const start = () => new Table(CARDS,
    { hand: ["Angel of Wisdom, Cherudim"], stones: 2 }, { field: ["Fire Imp", "Small"] });
  const paid = start().turns(1, "play:Angel of Wisdom, Cherudim", "yes");
  assert.deepEqual(paid.names("graveyard"), ["Fire Imp"]);
  assert.deepEqual(paid.size("Angel of Wisdom, Cherudim"), [300, 300]);
  const plain = start().turns(1, "play:Angel of Wisdom, Cherudim", "no");
  assert.deepEqual(plain.names("graveyard"), []);
  assert.deepEqual(plain.size("Angel of Wisdom, Cherudim"), [100, 100]);
});

test("Spirit of Fire adds to fire chants, once for each copy, and to nothing else", () => {
  // The chants deal 300 and Big has 900, so it takes three copies.
  const left = (copies: number, chant: string) => new Table(CARDS,
    { field: Array(copies).fill("Spirit of Fire"), hand: [chant], stones: 1 }, { field: ["Big"] })
    .turns(1, `play:${chant}`, "Big").names("field", 1);
  assert.deepEqual(left(2, "Fire Bolt"), ["Big"]);
  assert.deepEqual(left(3, "Fire Bolt"), []);
  assert.deepEqual(left(3, "Water Bolt"), ["Big"]);
});

test("Rikugou takes damage meant for you", () => {
  const t = new Table(CARDS, { field: ["Big"] }, { field: ["Rikugou, Tree Shikigami"] });
  t.hit("Big", playerRef(1), 900);
  assert.equal(t.g.table.life[1], 4000);
  assert.equal(t.damageOn("Rikugou, Tree Shikigami"), 900);
  t.hit("Big", playerRef(0), 900);
  assert.equal(t.g.table.life[0], 3100);
});

test("Rikugou grows while you control a Yin-Yang Master, whatever made it one", () => {
  const master: [string, Entry] = ["Master",
    vanilla(resonator("Master", 100, 100, { races: ["Yin-Yang Master"] }))];
  const t = new Table([...CARDS, master],
    { field: ["Rikugou, Tree Shikigami", "Master"] });
  assert.deepEqual(t.size("Rikugou, Tree Shikigami"), [300, 1700]);
  cast(t, "Charlotte's Water Transformation Magic", t.find("Master"));
  assert.deepEqual(t.size("Rikugou, Tree Shikigami"), [100, 1500]);
});

test("Morgiana replaces each draw outside the draw phase, if you want", () => {
  const start = () => new Table(CARDS, {
    field: ["Morgiana, the Wise Servant", "Small"], hand: ["Voice of the False God"], stones: 1,
    deck: ["Small", "Small", "Big", "Fire Imp", "Person"],
  });
  // The first draw sees Person, Fire Imp and Big. The second is an ordinary draw.
  const t = start().turns(1, "play:Voice of the False God", "Small", "yes", "Big",
    "Person+Fire Imp", "no");
  assert.deepEqual(t.names("hand", 0), ["Big", "Small"]);
  assert.deepEqual(t.names("deck", 0), ["Fire Imp", "Person", "Small"]);
  const no = start().turns(1, "play:Voice of the False God", "Small", "no", "no");
  assert.deepEqual(no.names("hand", 0), ["Person", "Fire Imp"]);
});

test("Morgiana leaves the draw phase alone", () => {
  const t = new Table(CARDS, {}, { field: ["Morgiana, the Wise Servant"], deck: ["Small", "Big"] });
  t.turns(2);
  assert.deepEqual(t.names("hand", 1), ["Big"]);
});

test("Magic Boomerang does the one thing chosen, and only offers what can be aimed", () => {
  const start = (mine: string[]) => new Table(CARDS,
    { hand: ["Magic Boomerang"], stones: 1, field: mine }, { field: ["Fire Imp"] });
  const back = start(["Small"]).turns(1, "play", "return to hand");
  assert.deepEqual([back.names("field"), back.names("hand", 0)], [["Fire Imp"], ["Small"]]);
  const hit = start(["Small"]).turns(1, "play", "400 damage", "Fire Imp");
  assert.deepEqual(hit.names("field"), ["Small"]);
  assert.throws(() => start([]).turns(1, "play", "return to hand"), /never came up/);
});

test("Magic Boomerang gives flying for one turn", () => {
  const t = new Table(CARDS,
    { hand: ["Magic Boomerang"], stones: 1, field: ["Small"] }, { field: ["Big"] });
  t.turns(1, "play", "give Flying", "Small", "battle", "attack player"); // Big gets no say
  assert.equal(t.g.table.life[1], 3700);
  assert.equal(t.g.face(t.find("Small")).abilities.length, 0);
});

test("Charm of the Princess takes what X allows, and it cannot attack yet", () => {
  const start = () => new Table(CARDS,
    { hand: ["Charm of the Princess"], stones: 2 }, { field: ["Small", "Big"] });
  const t = start().turns(1, "play", "Big"); // X can only be 1: nothing here costs 0
  assert.deepEqual(t.names("field", 0), ["Big"]);
  assert.throws(() => start().turns(1, "play", "Big", "battle"), /never came up/);
});

test("a stolen card goes to its owner's graveyard", () => {
  const t = new Table(CARDS,
    { hand: ["Charm of the Princess"], stones: 2 }, { field: ["Big"] });
  t.turns(1, "play");
  t.do(t.g.do({ type: "destroy", id: t.find("Big") }));
  assert.deepEqual(t.names("graveyard", 1), ["Big"]);
});

test("Voice of the False God asks what the destroyed card was", () => {
  const drawn = (field: string[], ...pick: string[]) => new Table(CARDS,
    { hand: ["Voice of the False God"], stones: 1, field })
    .turns(1, "play", ...pick).names("hand", 0).length;
  assert.equal(drawn(["Small", "Person"], "Person"), 3);
  assert.equal(drawn(["Small", "Person"], "Small"), 2);
  assert.equal(drawn([]), 0);
});

test("Charlotte's magic overwrites the bonuses there already, and not one that comes later", () => { // [902.3, 909.3g, 1129.4]
  const start = {
    ruler: "Chamimi / Chamimi, Guardian of the Sacred Bow", stones: 6,
    field: ["Angel of Wisdom, Cherudim"], hand: ["Charlotte's Water Transformation Magic"],
  };
  const t = new Table(CARDS, start);
  const id = t.find("Angel of Wisdom, Cherudim");
  const { g } = t;
  t.turns(1, "judgment");
  cast(t, "Charlotte's Water Transformation Magic", id);
  const { atk, def, races, abilities } = g.face(id);
  assert.deepEqual([atk, def, races, abilities], [400, 400, ["Bear"], []]);
  t.do(g.do({ type: "clean" }));
  assert.deepEqual([g.face(id).atk, g.face(id).abilities.length > 0], [500, true]);
  const later = new Table(CARDS, start);
  const angel = later.find("Angel of Wisdom, Cherudim");
  cast(later, "Charlotte's Water Transformation Magic", angel);
  later.do(later.g.do({ type: "move", id: later.find("Chamimi", "ruler"), to: "field", state: { side: 1 } }));
  assert.equal(later.g.face(angel).atk, 800);
});

test("a chant with Remnant works once more from the graveyard, then is removed", () => {
  const name = "Charlotte's Water Transformation Magic";
  const t = new Table(CARDS, { hand: [name], stones: 2, field: ["Small"] });
  t.turns(1, `play:${name}`, `play:${name}`);
  assert.deepEqual([t.names("graveyard", 0), t.names("removed", 0)], [[], [name]]);
});
