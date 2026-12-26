// Ten cards drawn at random after the engine was finished, to see what a card
// nobody planned for costs. Kept in the order they were drawn.

import {
  activate, adjust, bane, banishThis, barrier, buried, cancel, cannotChase, card, chant, choose,
  copyToField, drain, draw, enter, enterPaid, field, flying, inGraveyard, isChant, isJRuler,
  isResonator, itself, jRulers, lasting, lifeForX, limit, limitCounters, mine, pays, pierce,
  precision, prevent, quickcast, removeCounter, search, shuffle, solo, spell, target, toField,
  toHand, totalCost, type Face, yours, yourTurn,
} from "../effects.ts";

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
};
