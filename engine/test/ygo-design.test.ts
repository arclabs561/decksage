// The ten cards the Yu-Gi-Oh! rulebook was designed against, checked against
// what their text and the official rulebook say, not against what the code does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { Session } from "../core/core.ts";
import { missing, newGame, observe, playGame } from "../ygo/game.ts";
import { CARDS } from "./ygo-drawn-2-cards.ts";
import { DECK, LIBRARY, Table, guard, set } from "./ygo-table.ts";

const DOWN = "face-down card";

// Rulebook -------------------------------------------------------------------

test("a stronger attacker destroys the other monster and the rest is damage", () => {
  const t = new Table({ monster: ["Middle"] }, { monster: ["Small"] })
    .turns(1, "battle", "Middle -> Small");
  assert.deepEqual([t.names("monster", 1), t.life], [[], [8000, 7200]]);
});

test("equal attackers destroy each other", () => {
  const t = new Table({ monster: ["Small"] }, { monster: ["Small"] }).turns(1, "battle", "Small -> Small");
  assert.deepEqual([t.names("monster", 0), t.names("monster", 1), t.life], [[], [], [8000, 8000]]);
});

test("attacking into a higher defence costs life but no monster", () => {
  const t = new Table({ monster: ["Middle"] }, { monster: [guard("Wall")] })
    .turns(1, "battle", "Middle -> Wall");
  assert.deepEqual([t.names("monster", 0), t.names("monster", 1), t.life], [["Middle"], ["Wall"], [7800, 8000]]);
});

test("beating a monster in defence does no damage", () => {
  const t = new Table({ monster: ["Middle"] }, { monster: [guard("Small")] })
    .turns(1, "battle", "Middle -> Small");
  assert.deepEqual([t.names("monster", 1), t.life], [[], [8000, 8000]]);
});

test("a level 7 monster takes two tributes", () => {
  const t = new Table({ monster: ["Small"], hand: ["Huge", "Small"] });
  assert.throws(() => t.turns(1, "summon:Huge"), /never came up/);
  const u = new Table({ monster: ["Small", "Wall"], hand: ["Huge"] }).turns(1, "summon:Huge");
  assert.deepEqual([u.names("monster", 0), u.names("grave", 0).sort()], [["Huge"], ["Small", "Wall"]]);
});

test("only one normal summon or set a turn", () => {
  const t = new Table({ hand: ["Middle", "Wall"] });
  assert.throws(() => t.turns(1, "summon:Middle", "summon:Wall"), /never came up/);
});

test("the first player neither draws nor battles on the first turn", () => {
  const decks = [0, 1].map(() => ({ main: Array(40).fill("Small"), extra: [] })) as [never, never];
  const match = { library: LIBRARY, decks, seed: 1, arranged: { first: 0 } } as const;
  const g = newGame(match);
  const session = new Session(playGame(g, match));
  assert.equal(g.zone("hand", 0).length, 5);
  assert.ok(!session.decision!.options.some((o) => o.kind === "battle"));
});

test("whoever cannot draw loses", () => {
  const t = new Table({ deck: [] }).turns(1);
  assert.deepEqual(t.g.table.lost, [{ player: 0, reason: "no card left to draw" }]);
});

test("a trap cannot be activated the turn it is set, and a normal spell can", () => {
  const t = new Table({ hand: ["Call of the Haunted", "Swords of Revealing Light"], grave: ["Small"] });
  assert.throws(() => t.turns(1, "set:Call of the Haunted", "activate:Call of the Haunted"), /never came up/);
  const u = new Table({ hand: ["Swords of Revealing Light"] });
  u.turns(1, "set:Swords of Revealing Light", "activate:Swords of Revealing Light");
  assert.deepEqual(u.names("spell", 0), ["Swords of Revealing Light"]);
});

// Cards ----------------------------------------------------------------------

test("Man-Eater Bug, attacked face-down, still destroys its attacker", () => {
  const t = new Table({ monster: ["Middle"] }, { monster: [set("Man-Eater Bug")] })
    .turns(1, "battle", `Middle -> ${DOWN}`);
  assert.deepEqual([t.names("monster", 0), t.names("monster", 1), t.life], [[], [], [8000, 8000]]);
});

test("Man-Eater Bug can be flip summoned and picks any monster", () => {
  const t = new Table({ monster: [set("Man-Eater Bug")] }, { monster: ["Huge", "Small"] })
    .turns(1, "flip:Man-Eater Bug", "Huge");
  assert.deepEqual([t.names("monster", 0), t.names("monster", 1)], [["Man-Eater Bug"], ["Small"]]);
});

test("Skill Drain leaves Man-Eater Bug's effect with nothing to do", () => {
  const t = new Table({ monster: [set("Man-Eater Bug")] }, { monster: ["Huge"], spell: ["Skill Drain"] })
    .turns(1, "flip:Man-Eater Bug", "Huge");
  assert.deepEqual(t.names("monster", 1), ["Huge"]);
});

test("Sangan finds a weak monster, whose effects then wait for the next turn", () => {
  const deck = ["Huge", "Kuriboh", "Small", "Small", "Small"];
  const t = new Table({ monster: ["Middle"] }, { monster: ["Sangan"], deck })
    .turns(1, "battle", "Middle -> Sangan", "1 Kuriboh");
  assert.ok(t.names("hand", 1).includes("Kuriboh"));
  const u = new Table({ monster: ["Middle", "Small"] }, { monster: ["Sangan"], deck });
  assert.throws(() => u.turns(1, "battle", "Middle -> Sangan", "1 Kuriboh", "Small -> player",
    "activate:Kuriboh"), /never came up/);
});

test("Sangan cannot find a strong monster", () => {
  const t = new Table({ monster: ["Middle"] }, { monster: ["Sangan"], deck: ["Huge", "Middle", "Middle"] })
    .turns(1, "battle", "Middle -> Sangan");
  assert.deepEqual(t.names("hand", 1), []);
});

test("Kuriboh stops the damage of one battle and not of the next", () => {
  const t = new Table({ monster: ["Middle", "Small"] }, { hand: ["Kuriboh"] })
    .turns(1, "battle", "Middle -> player", "activate:Kuriboh", "Small -> player");
  assert.deepEqual([t.life, t.names("grave", 1)], [[8000, 7000], ["Kuriboh"]]);
});

test("Solemn Judgment stops a normal summon for half its player's life", () => {
  const t = new Table({ hand: ["Sangan"] }, { spell: [set("Solemn Judgment")] })
    .turns(1, "summon:Sangan", "1 activate:Solemn Judgment");
  assert.deepEqual([t.names("monster", 0), t.names("grave", 0), t.life], [[], ["Sangan"], [8000, 4000]]);
  assert.deepEqual(t.names("grave", 1), ["Solemn Judgment"]);
});

test("Solemn Judgment stops a spell, and another stops that one", () => {
  const swords = "activate:Swords of Revealing Light";
  const t = new Table({ hand: ["Swords of Revealing Light"] }, { spell: [set("Solemn Judgment")] })
    .turns(1, swords, "1 activate:Solemn Judgment");
  assert.deepEqual([t.names("spell", 0), t.names("grave", 0)], [[], ["Swords of Revealing Light"]]);
  const u = new Table({ hand: ["Swords of Revealing Light"], spell: [set("Solemn Judgment")] },
    { spell: [set("Solemn Judgment")] })
    .turns(1, swords, "1 activate:Solemn Judgment", "0 activate:Solemn Judgment");
  assert.deepEqual([u.names("spell", 0), u.life], [["Swords of Revealing Light"], [4000, 4000]]);
});

test("only a counter trap can answer a counter trap", () => {
  const t = new Table({ hand: ["Swords of Revealing Light", "Mystical Space Typhoon"] },
    { spell: [set("Solemn Judgment")] });
  assert.throws(() => t.turns(1, "activate:Swords of Revealing Light", "1 activate:Solemn Judgment",
    "0 activate:Mystical Space Typhoon", "battle"), /never came up/);
});

test("Call of the Haunted and its monster leave together", () => {
  const start = { spell: [set("Call of the Haunted")], grave: ["Middle"] };
  const t = new Table(start, { hand: ["Mystical Space Typhoon"] })
    .turns(2, "activate:Call of the Haunted", "1 activate:Mystical Space Typhoon");
  assert.deepEqual([t.names("monster", 0), t.names("spell", 0)], [[], []]);
  const u = new Table(start, { monster: ["Huge"] })
    .turns(2, "activate:Call of the Haunted", "1 battle", "Huge -> Middle");
  assert.deepEqual([u.names("monster", 0), u.names("spell", 0)], [[], []]);
});

test("Jinzo brought back by Call of the Haunted outlives it, but not the other way round", () => {
  const start = { spell: [set("Call of the Haunted")], grave: ["Jinzo"] };
  const t = new Table(start, { hand: ["Mystical Space Typhoon"] })
    .turns(2, "activate:Call of the Haunted", "1 activate:Mystical Space Typhoon");
  assert.deepEqual([t.names("monster", 0), t.names("spell", 0)], [["Jinzo"], []]);
  // Once Jinzo is gone nothing negates the trap, so it goes too (official ruling
  // listed at yugipedia.com/wiki/Card_Rulings:Jinzo).
  const u = new Table(start, { monster: ["Huge"] })
    .turns(2, "activate:Call of the Haunted", "1 battle", "Huge -> Jinzo");
  assert.deepEqual([u.names("monster", 0), u.names("spell", 0)], [[], []]);
});

test("Jinzo stops traps from being activated at all", () => {
  const t = new Table({ monster: ["Jinzo"], hand: ["Small"] }, { spell: [set("Solemn Judgment")] });
  assert.throws(() => t.turns(1, "summon:Small", "1 activate:Solemn Judgment"), /never came up/);
});

test("Jinzo and Skill Drain: whichever applied first wins", () => {
  const drained = new Table({ spell: ["Skill Drain"], monster: [] }, { monster: ["Small"], hand: ["Jinzo"] })
    .turns(2, "1 summon:Jinzo");
  assert.equal(drained.g.face(drained.find("Jinzo", "monster")).negated, true);
  assert.equal(drained.g.face(drained.find("Skill Drain", "spell")).negated, undefined);
  const trapless = new Table({ monster: ["Jinzo"] }, { spell: ["Skill Drain"] });
  assert.equal(trapless.g.face(trapless.find("Jinzo", "monster")).negated, undefined);
  assert.equal(trapless.g.face(trapless.find("Skill Drain", "spell")).negated, true);
});

test("Skill Drain that resolves after Jinzo has arrived is the newer one", () => {
  // Skill Drain was set long before. Jinzo comes back in answer to it.
  const t = new Table(
    { spell: [set("Skill Drain")] },
    { spell: [set("Call of the Haunted")], grave: ["Jinzo"] },
  ).turns(1, "0 activate:Skill Drain", "1 activate:Call of the Haunted");
  assert.equal(t.g.face(t.find("Jinzo", "monster")).negated, undefined);
  assert.equal(t.g.face(t.find("Skill Drain", "spell")).negated, true);
});

test("Snatch Steal takes a monster, pays for it, and gives it back", () => {
  const t = new Table({ hand: ["Snatch Steal"] }, { monster: ["Huge"] }).turns(2, "activate:Snatch Steal");
  assert.deepEqual([t.names("monster", 0), t.names("monster", 1), t.life], [["Huge"], [], [8000, 9000]]);
  const u = new Table({ hand: ["Snatch Steal"] }, { monster: ["Huge"], hand: ["Mystical Space Typhoon"] })
    .turns(2, "activate:Snatch Steal", "1 activate:Mystical Space Typhoon");
  assert.deepEqual([u.names("monster", 0), u.names("monster", 1)], [[], ["Huge"]]);
});

test("a stolen monster that leaves takes Snatch Steal with it", () => {
  const t = new Table({ hand: ["Snatch Steal", "Huge"], monster: ["Small"] }, { monster: ["Middle"] })
    .turns(1, "activate:Snatch Steal", "summon:Huge");
  assert.deepEqual([t.names("spell", 0), t.names("grave", 1)], [[], ["Middle"]]);
  assert.deepEqual(t.names("grave", 0).sort(), ["Small", "Snatch Steal"]);
});

test("Swords turns monsters up, stops attacks, and lasts three of their turns", () => {
  const foe = { monster: [set("Small"), "Huge"] };
  const t = new Table({ hand: ["Swords of Revealing Light"] }, foe).turns(1, "activate:Swords of Revealing Light");
  assert.deepEqual(t.names("monster", 1), ["Small", "Huge"]);
  t.turns(4);
  assert.deepEqual(t.names("spell", 0), ["Swords of Revealing Light"]);
  assert.ok(!t.g.allows({ type: "attack", id: t.find("Huge", "monster"), target: null }));
  t.turns(1);
  assert.deepEqual(t.names("spell", 0), []);
  assert.ok(t.g.allows({ type: "attack", id: t.find("Huge", "monster"), target: null }));
});

test("Mystical Space Typhoon in answer to a continuous trap stops it", () => {
  const t = new Table({ spell: [set("Call of the Haunted")], grave: ["Middle"] },
    { spell: [set("Mystical Space Typhoon")] })
    .turns(1, "0 activate:Call of the Haunted", "1 activate:Mystical Space Typhoon");
  assert.deepEqual([t.names("monster", 0), t.names("grave", 0)], [[], ["Middle", "Call of the Haunted"]]);
});

test("Mystical Space Typhoon in answer to Swords does not stop it turning monsters up", () => {
  const t = new Table({ hand: ["Swords of Revealing Light"] },
    { monster: [set("Middle")], spell: [set("Mystical Space Typhoon")] })
    .turns(1, "activate:Swords of Revealing Light", "1 activate:Mystical Space Typhoon");
  assert.deepEqual([t.names("spell", 0), t.g.face(t.g.all("monster")[0]!).name], [[], "Middle"]);
  assert.ok(t.g.allows({ type: "attack", id: t.find("Middle", "monster"), target: null }));
});

// The whole thing ------------------------------------------------------------

test("no option or view names the other player's hidden cards", () => {
  const hidden = new Set<string>();
  for (let seed = 1; seed <= 30; seed++) {
    const match = { library: LIBRARY, decks: [
      { main: Array(40).fill("Small"), extra: [] }, DECK,
    ], seed } as const;
    const g = newGame(match);
    const session = new Session(playGame(g, match));
    let n = seed;
    while (session.decision) {
      const { player, options, least } = session.decision;
      if (player === 0) {
        const other = [...g.zone("hand", 1), ...g.all("monster"), ...g.all("spell")].filter((id) =>
          g.thing(id)!.controller === 1 && (g.thing(id)!.zone === "hand" || g.thing(id)!.state.down));
        const seen = new Set<string>();
        JSON.stringify([observe(g, 0), options], (_, value) => {
          if (value?.id !== undefined && value.name) seen.add(`${value.id} ${value.name}`);
          return value;
        });
        for (const id of g.zone("hand", 0)) assert.ok(seen.has(`${id} ${g.known(id).card}`), "your own hand is shown");
        for (const id of other) {
          assert.ok(!seen.has(`${id} ${g.known(id).card}`), g.known(id).card);
          hidden.add(g.known(id).card);
        }
      }
      n = (n * 48271) % 2147483647;
      const from = n % options.length;
      session.answer(options.map((_, i) => (i + from) % options.length).slice(0, Math.max(least, 1)));
    }
  }
  assert.ok(hidden.size > 5);
});

test("a card nobody has written a program for is refused", () => {
  const library = new Map([...LIBRARY, ["Unknown", { facts: LIBRARY.get("Small")!.facts }] as const]);
  const deck = { main: ["Unknown", "Small"], extra: [] };
  assert.deepEqual(missing(library, [deck]), ["Unknown"]);
  assert.throws(() => newGame({ library, decks: [deck, deck], seed: 1 }), /no program for: Unknown/);
});

test("the turn player goes on with a phase if somebody responds to its end", () => {
  const start = () =>
    new Table({ spell: [set("Let Go")] }, { monster: ["Middle"], hand: ["Wall"] }, CARDS);
  const t = start().turns(2, "1 end", "0 activate:Let Go", "1 summon:Wall", "1 end");
  assert.deepEqual(t.names("monster", 1), ["Wall"]);
  assert.throws(() => start().turns(2, "1 end", "1 summon:Wall"), /never came up/);
});

test("a card on the board is shown by its number there, whatever else its facts come with", () => {
  const numbered = new Map([...LIBRARY].map(([name, entry]) => [name, { ...entry, facts: { ...entry.facts, id: 999 } }]));
  const t = new Table({ hand: ["Small"] }, {}, numbered);
  const { hand } = observe(t.g, 0) as { hand: { id: number }[] };
  assert.deepEqual(hand.map(({ id }) => id), t.g.zone("hand", 0));
});
