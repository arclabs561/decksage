// The ten cards the engine was designed against. The key is the front name, the
// back name if there is one, and "(Paradoxical)" for that kind of reprint.

import type { Id } from "../effects.ts";
import {
  addCounters, adjust, awakened, awakening, card, chant, choose, damage, destroy, draw, enter,
  field, flying, gain, gainControl, instead, isJResonator, isResonator, judgment, may, mine,
  order, playerRef, quickcast, remnant, resonator, ruler, target, toBottom, toHand, totalCost,
  untilEndOfTurn, yours, isChant,
} from "../effects.ts";

export const design = {
  "Pandora, Girl of the Box / Pandora of Light": ruler(
    [judgment("{W}{B}{3}")],
    enter({ run: function* (c) {
      yield* destroy(c, field(c, isResonator));
    } }),
  ),

  // Its rune allowance is not played: there are no runes here yet.
  "Chamimi / Chamimi, Guardian of the Sacred Bow": ruler(
    [judgment("{G}{G}{3}")],
    adjust((s, id, face) =>
      id !== s.self && isJResonator(face) && s.g.thing(id)!.controller === s.you, 400),
  ),

  "Angel of Wisdom, Cherudim": card(
    flying,
    awakening("{M}"),
    awakened({
      targets: [resonator((_, f) => f.attributes.some((a) => a === "R" || a === "B"))],
      run: function* (c) {
        if ((yield* destroy(c, target(c))).length) yield* addCounters(c, [c.self], "+100/+100", 2);
      },
    }),
  ),

  "Spirit of Fire": card(
    instead("damage",
      (s, e) => isChant(s.g.face(e.source)) && s.g.face(e.source).attributes.includes("R"),
      function* (_, e) {
        return [{ ...e, amount: e.amount + 200 }];
      }, "increase"),
  ),

  "Rikugou, Tree Shikigami": card(
    instead("damage", (s, e) => e.target === playerRef(s.you), function* (s, e) {
      return [{ ...e, target: s.self }];
    }, "redirect"),
    adjust((s, id) =>
      id === s.self && mine(s, (f) => f.races.includes("Yin-Yang Master")).length > 0, 200),
  ),

  "Morgiana, the Wise Servant": card(
    instead("draw", (s, e) => e.player === s.you && s.g.table.phase !== "draw", function* (s, e) {
      if (!(yield* may(s, "look at three cards instead of drawing"))) return [e];
      const top = s.g.zone("deck", s.you).slice(-3);
      const kept = yield* choose(s, "put into hand", top);
      yield* toHand(s, kept);
      const rest = top.filter((id: Id) => !kept.includes(id));
      yield* toBottom(s, yield* order(s, "put on the bottom", rest));
      return [];
    }),
  ),

  "Magic Boomerang": chant({ modes: [
    { label: "give Flying", script: {
      targets: [resonator()],
      run: (c) => untilEndOfTurn(c, target(c), "abilities", gain(flying)),
    } },
    { label: "return to hand", script: {
      targets: [resonator(yours)],
      run: (c) => toHand(c, target(c)),
    } },
    { label: "400 damage", script: {
      targets: [resonator()],
      run: (c) => damage(c, target(c), 400),
    } },
  ] }, quickcast),

  "Charm of the Princess": chant({
    targets: [resonator((c, f) => totalCost(f) <= c.x)],
    run: (c) => gainControl(c, target(c)),
  }),

  "Voice of the False God": chant({ run: function* (c) {
    const picked = yield* choose(c, "destroy", mine(c, isResonator));
    const [gone] = yield* destroy(c, picked);
    if (gone !== undefined) yield* draw(c, c.g.face(gone).races.includes("Human") ? 3 : 2);
  } }, quickcast),

  "Charlotte's Water Transformation Magic": chant({
    targets: [resonator()],
    run: function* (c) {
      yield* untilEndOfTurn(c, target(c), "abilities", () => ({ abilities: [] }));
      yield* untilEndOfTurn(c, target(c), "kind", () => ({ races: ["Bear"] }));
      yield* untilEndOfTurn(c, target(c), "adjust", () => ({ atk: 400, def: 400 }));
    },
  }, quickcast, ...remnant),
};
