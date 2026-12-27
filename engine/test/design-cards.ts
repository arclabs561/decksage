// The ten cards the engine was designed against. Facts are made up except names,
// races and attributes.

import assert from "node:assert/strict";
import { test } from "node:test";
import { design } from "../fow/cards/design.ts";
import type { Entry } from "../fow/rules.ts";
import type { Facts } from "../fow/types.ts";
import { BASICS, chantCard, facts, randomGame, resonator } from "./table.ts";

const FACTS: Record<keyof typeof design, Facts> = {
  "Pandora, Girl of the Box / Pandora of Light": facts(
    { name: "Pandora, Girl of the Box", types: ["Ruler"] },
    { name: "Pandora of Light", types: ["J-Ruler"], atk: 700, def: 700 }),
  "Chamimi / Chamimi, Guardian of the Sacred Bow": facts(
    { name: "Chamimi", types: ["Ruler"] },
    { name: "Chamimi, Guardian of the Sacred Bow", types: ["J-Ruler"], atk: 700, def: 700 }),
  "Angel of Wisdom, Cherudim": resonator("Angel of Wisdom, Cherudim", 100, 100, { cost: "{1}" }),
  "Spirit of Fire": resonator("Spirit of Fire", 100, 100),
  "Rikugou, Tree Shikigami": resonator("Rikugou, Tree Shikigami", 100, 1500),
  "Morgiana, the Wise Servant": resonator("Morgiana, the Wise Servant", 100, 100, { races: ["Human"] }),
  "Magic Boomerang": chantCard("Magic Boomerang", "{1}"),
  "Charm of the Princess": chantCard("Charm of the Princess", "{U}{X}"),
  "Voice of the False God": chantCard("Voice of the False God", "{1}"),
  "Charlotte's Water Transformation Magic": chantCard("Charlotte's Water Transformation Magic", "{1}"),
};

export const CARDS: [string, Entry][] = Object.entries(design).map(([key, program]) =>
  [key, { facts: FACTS[key as keyof typeof design], program }]);

/** In files of their own, so that they run side by side. */
export const randomGames = (from: number, to: number): void =>
  void test(`all ten together survive random games ${from} to ${to}, and the same seed plays the same`, () => {
  const library = new Map([...BASICS, ...CARDS]);
  const names = Object.keys(design).filter((n) => !n.includes(" / "));
  const main = [...names, "Small", "Big", "Fire Bolt"].flatMap((n) => Array(4).fill(n) as string[]);
  const used = new Set<string>();
  for (let seed = from; seed <= to; seed++) {
    const ruler = Object.keys(design)[seed % 2]!;
    const deck = { rulers: [ruler], stones: Array(10).fill("Any Stone") as string[], main };
    const { g, session } = randomGame(library, deck, seed);
    assert.ok(session.result!.reason);
    for (const id of [...g.all("graveyard"), ...g.all("field"), ...g.all("removed")]) {
      used.add(g.thing(id)!.card);
    }
    if (seed % 20 === 0) assert.deepEqual(randomGame(library, deck, seed).session.answers, session.answers);
  }
  assert.deepEqual(names.filter((n) => !used.has(n)), []);
});
