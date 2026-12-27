// Ten cards drawn at random after the engine was finished, to see what a card
// nobody planned for costs. Kept in the order they were drawn.

import {
  activate, addCounters, adjust, asRuler, attacks, bane, banishThis, barrier, buried, cancel,
  cannotChase, card, chant, cheaper, choose, chooseOne, copyToField, counters, double, drain,
  draw, enter, enterPaid, expel, field, flying, gainControlWhileHere, gainWillCoin, inGraveyard,
  isChant, isJRuler, isResonator, itself, jRulers, keywords, lasting, leaves, lifeForX, limit,
  limitCounters, may, mine, pays, pierce, playFree, precision, prevent, quickcast, removeCounter,
  revolution, ruler, rulerFromOutside, rulers, search, shuffle, solo, spell, surviveOnce,
  swiftness, target, toField, toHand, totalCost, type Event, type Face, type Id, yours, yourTurn,
} from "../effects.ts";

const bradOrKiLua = (f: Face) => f.name.includes("Brad") || f.name.includes("Ki Lua");

export const drawn = {
  "Alvarez, the Demon Castle": card(
    adjust((s, id, f) => f.races.includes("Vampire") && s.g.thing(id)!.controller === s.you, 200),
    activate("return a Vampire", { will: "{B}", price: banishThis }, {
      targets: [inGraveyard((c, f, id) => isResonator(f) && f.races.includes("Vampire") && yours(c, f, id))],
      run: (c) => toHand(c, target(c)),
    }),
  ),

  "Summoning from the Fairy Tale World": chant({ run: function* (c) {
    const millium = jRulers(c).some((id) => [
      "Millium, Prince of the Light Palace", "Millium, Voice of a New Generation",
    ].includes(c.g.face(id).name));
    const tale = (f: Face) => isResonator(f) && f.races.includes("Fairy Tale");
    yield* toHand(c, yield* search(c, tale, millium ? 2 : 1));
    yield* shuffle(c);
  } }),

  "Prideful Mage": card(
    quickcast,
    enter({
      targets: [spell()],
      run: function* (c) {
        if (c.g.table.life[c.you] > 2000) return;
        for (const id of target(c)) if (!(yield* pays(c, id, "{1}"))) yield* cancel(c, [id]);
      },
    }),
  ),

  "Starving Dragon": card(
    flying,
    enter({ run: (c) => draw(c, 1) }),
    buried({ run: function* (c) {
      yield* toField(c, yield* search(c, (f) => !isChant(f) && totalCost(f) <= 4, 1, ["hand"]));
    } }),
  ),

  "Angled Fires of Tindalos": card(
    ...limit("X"),
    pierce,
    ...bane,
    ...barrier(isChant),
    lifeForX(200, 2000),
    cannotChase((s) => mine(s, (f) => isJRuler(f) && f.races.includes("Cthulhu")).length > 0),
    adjust(itself, (s) => 100 * limitCounters(s)),
    solo(activate("Ultraterrestrial Fire", {
      will: "{U}", price: removeCounter("limit"), when: yourTurn, once: "Ultraterrestrial Fire",
    }, { run: (c) => copyToField(c, c.self, { counters: { limit: limitCounters(c) } }) })),
  ),

  "Riven Emotion: Compassion and Indifference": card(
    precision,
    ...drain,
    enterPaid(["W", "R"], { run: (c) => lasting(c, "your next main phase",
      prevent((s, e) => s.g.face(e.source).attributes.length !== 5)) }),
    enterPaid(["U", "G"], { run: function* (c) {
      const others = field(c, (f, id) => id !== c.self &&
        f.types.some((t) => t === "Resonator" || t === "Regalia" || t.startsWith("Addition")));
      yield* toHand(c, yield* choose(c, "return to hand", others, 0, 1));
    } }),
  ),

  "Yggdrasil, the World Tree": ruler([
    asRuler(surviveOnce(100, function* (c) {
      if (!(yield* may(c, "search for the Seven Lands"))) return [];
      const found: Id[] = [];
      for (const name of ["Avatar of the Seven Lands, Alice", "Blade of the Seven Lands, Excalibur X"]) {
        found.push(...(yield* search(c, (f) => f.name === name, 1, ["deck", "hand"])));
      }
      return [
        ...found.map((id): Event => ({ type: "move", id, to: "field", as: c.you })),
        { type: "shuffle", zone: "deck", player: c.you },
      ];
    })),
  ]),

  "Dark Charlotte, Alternative": card(
    adjust(itself, (s) => 200 * mine(s, (f) => f.races.includes("Dark Sphere")).length),
    attacks({ run: function* (c) {
      if (keywords(c.g.face(c.self)) < 5 || !(yield* may(c, "search for Excalibur Fallen"))) return;
      for (const id of yield* search(c, (f) => f.name === "Excalibur Fallen")) yield* playFree(c, id);
      yield* shuffle(c);
    } }),
    ...revolution(swiftness, ...barrier((f) => f.attributes.includes("W"))),
  ),

  "Brad and Ki Lua": card(
    cheaper("G", (c) => rulers(c, bradOrKiLua).length),
    activate("knowledge", { will: "{G}", once: true }, { run: function* (c) {
      yield* addCounters(c, yield* choose(c, "knowledge counter", jRulers(c)), "knowledge", 1);
      yield* draw(c, 1);
    } }),
    activate("double", { will: "{R}", when: yourTurn, once: true }, { run: function* (c) {
      yield* double(c);
      const icy = jRulers(c).filter((id) => counters(c, id, "ice") > 0);
      yield* addCounters(c, yield* choose(c, "ice counter", icy), "ice", -1);
    } }),
    leaves({ run: function* (c) {
      if (!rulers(c, bradOrKiLua).length || !(yield* rulerFromOutside(c, bradOrKiLua))) return;
      yield* expel(c, rulers(c, (f) => f.races.includes("Moonchild")));
      const two = (name: string) => function* () {
        yield* addCounters(c, yield* choose(c, `${name} counters`, rulers(c)), name, 2);
      };
      yield* chooseOne(c, {
        "will coin": () => gainWillCoin(c, "R", "G"), "knowledge counters": two("knowledge"), "ice counters": two("ice"),
      });
    } }),
  ),

  "Valentina, Owner of the Theater": card(
    enter({ run: (c) => gainControlWhileHere(c, field(c, (f, id) =>
      isResonator(f) && c.g.thing(id)!.controller !== c.you)) }),
  ),
};
