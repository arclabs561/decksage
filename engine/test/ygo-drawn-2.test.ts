// What each of the second ten cards drawn at random does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { Session } from "../core/core.ts";
import { turn } from "../ygo/play.ts";
import { CARDS } from "./ygo-drawn-2-cards.ts";
import type { Start } from "./ygo-table.ts";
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
  const full = table({ monster: ["Small"], hand: [SARI], spell: Array(5).fill("Umi") });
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
