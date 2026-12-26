// Ten cards drawn at random from all of them after the rulebook was written, in
// the order they were drawn.

import {
  attach, banish, banishThis, canSummon, canTurn, cardInGrave, change, changePosition, choose, destroy, destroyedIfTargeted,
  canSetFromDeck, couldMake, discardAtRandom, discardOne, draw, equipOnly, equipYours, faceUp, fighting, forbid, grants, grave, inGrave, instead,
  isMonster, isSpell, justNow, link, linked, mainPhase, mark, may, monster, named, negates, on, once, other, printed, sendToGrave, setFromDeck, shuffleDeck, specialSummoned,
  spellOrTrap, stays, summon, synchro, target, theirDoing, then, toExtra, toHand, tribute, until, waited, whose, winDuel, yours, yourTurn,
} from "../effects.ts";
import type { Face, Id, Program, Scope } from "../effects.ts";

/** Level 8 "Myutant" monsters to summon in place of this one, from the hand or deck. */
const otherMyutants = (s: Scope, instead: Id): Id[] =>
  (["hand", "deck"] as const).flatMap((zone) => [...s.g.zone(zone, s.you)]).filter((id) => {
    const face = printed(s.g, id);
    return isMonster(face) && named(face, "Myutant") && face.level === 8 &&
      face.attribute !== printed(s.g, instead).attribute;
  });

const isChaosSynchro = (s: Scope, id: Id): boolean => {
  const face = printed(s.g, id);
  return face.kinds.includes("Synchro") && named(face, "Chaos") && face.name !== "Chaos Archfiend" &&
    canSummon(s, id);
};

/** How many different "Phantasm Spiral" Equip Spells this monster has. */
const spirals = (s: Scope, id: Id): number =>
  new Set(s.g.all("spell").filter((e) => s.g.thing(e)!.state.linked === id)
    .map((e) => s.g.face(e)).filter((f) => f.kinds.includes("Equip") && named(f, "Phantasm Spiral"))
    .map((f) => f.name)).size;

/** Your Normal Monsters among cards that are about to be destroyed. */
const normals = (s: Scope, { ids, battle }: { ids: readonly Id[]; battle?: boolean }): Id[] =>
  ids.filter((id) => {
    const face = s.g.face(id);
    return isMonster(face) && face.kinds.includes("Normal") && yours(s, id) &&
      s.g.allows({ type: "destroy", id, ...(battle ? { battle } : {}) });
  });

/** "Fire Formation" cards with none of these names. */
const otherFormation = (names: readonly string[]) => (f: Face): boolean =>
  named(f, "Fire Formation") && !names.includes(f.name);

/** The names of the cards in your graveyard. */
const buried = (s: Scope): string[] => grave(s, s.you).map((id) => s.g.face(id).name);

const isRankUp = (id: Id, s: Scope): boolean => named(printed(s.g, id), "Rank-Up-Magic");

export const drawn = {
  "Xyz Bento": once(
    {
      during: ["open", "damage"],
      if: (s) =>
        grave(s, other(s.you)).some((id) => isMonster(s.g.face(id))) &&
        justNow(s, "move", (_, e) =>
          e.from === "monster" && whose(s, e.id) !== s.you &&
          (e.to === "grave" || (e.how === "destroy" && e.battle === true))),
      targets: [monster((s, f, id) => yours(s, id) && f.kinds.includes("Xyz"))],
      run: function* (c) {
        for (const to of target(c)) {
          const theirs = grave(c, other(c.you)).filter((id) => isMonster(c.g.face(id)));
          for (const id of yield* choose(c, "attach", theirs)) yield* attach(c, id, to);
        }
      },
    },
    {
      kind: "use",
      zones: ["grave"],
      effect: {
        speed: 2,
        cost: banishThis,
        targets: [monster((s, _, id) => s.g.thing(id)!.state.came?.from === "extra" && canTurn(s, id))],
        run: (c) => changePosition(c, target(c)),
      },
    },
  ),

  "Myutant Blast": equipYours(
    monster((_, f) => named(f, "Myutant") && (f.level ?? 0) >= 8),
    on("damage step",
      (s, e) => e.id === linked(s) && e.target !== null && !yours(s, e.target) && specialSummoned(s, e.target),
      {
        run: function* (c) {
          const { target: id } = c.g.table.battle!;
          if (id !== null && c.g.thing(id)) yield* banish(c, [id]);
        },
      },
      { optional: true }),
    {
      kind: "use",
      effect: {
        once: "name",
        if: (s) => linked(s) !== undefined && otherMyutants(s, linked(s)!).length > 0,
        cost: banishThis,
        run: function* (c) {
          const was = linked(c)!;
          if (!(yield* sendToGrave(c, c.g.thing(was) ? [was] : []))) return;
          const [id] = yield* choose(c, "summon", otherMyutants(c, was));
          if (id !== undefined) yield* summon(c, id);
          yield* shuffleDeck(c);
        },
      },
    },
  ),

  "Reaper on the Nightmare": [
    forbid("destroy", (s, e) => e.id === s.self && e.battle === true),
    destroyedIfTargeted,
    { kind: "direct" },
    on("damage",
      (s, e) => e.source === s.self && e.battle === true && e.player !== s.you &&
        s.g.table.battle?.target === null,
      { run: (c) => discardAtRandom(c, other(c.you)) }),
  ],

  "Reverse Breaker": equipOnly(
    monster((s, f, id) => faceUp(s, id) && named(f, "Utopia")),
    on("attack", (s, e) => e.id === linked(s), {
      targets: [spellOrTrap((s, _, id) => !yours(s, id))],
      silences: (s, answer) => answer.card && answer.player !== s.you,
      run: (c) => destroy(c, target(c)),
    }),
  ),

  "Restoration of the Monarchs": stays(
    {
      once: "name",
      targets: [inGrave((s, f, id) =>
        yours(s, id) && (f.atk === 2400 || f.atk === 2800) && f.def === 1000 && canSummon(s, id, "defence"))],
      run: function* (c) {
        for (const id of target(c)) {
          const now = yield* summon(c, id, "defence");
          if (now === undefined) continue;
          yield* until(c, "game", negates((_, __, it) => it === now));
          yield* link(c, now);
        }
      },
    },
    { kind: "equip" },
    grants((s, _, id) => id === linked(s), { kind: "tribute", worth: 2 }),
    then("move", (s, e) => e.id === s.self, (c) => destroy(c, [linked(c) ?? -1])),
  ),

  "Chaos Archfiend": [
    synchro((_, f) => f.attribute === "LIGHT", (_, f) => f.attribute === "DARK"),
    change("adjust", (s, _, id) => id === s.self && s.g.table.banished === s.g.table.turn,
      (_, f) => ({ atk: (f.atk ?? 0) + 2000 })),
    { kind: "attacks all" },
    instead("destroy",
      (s, e) => e.battle === true && fighting(s, s.self, e.id),
      function* (_, e) {
        return [{ ...e, to: "banished" }];
      }),
    on("move",
      (s, e) => e.id === s.self && theirDoing(s, e) && s.g.known(e.id).owner === s.you,
      {
        once: "name",
        if: (s) => s.g.zone("extra", s.you).some((id) => isChaosSynchro(s, id)),
        run: function* (c) {
          const there = c.g.zone("extra", c.you).filter((id) => isChaosSynchro(c, id));
          for (const id of yield* choose(c, "summon", there)) yield* summon(c, id);
        },
      },
      { optional: true }),
  ],

  "Raidraptor - Necro Vulture": [
    {
      kind: "use",
      effect: {
        once: "card",
        cost: tribute((_, f) => named(f, "Raidraptor")),
        targets: [cardInGrave((s, f, id) => yours(s, id) && isSpell(f) && isRankUp(id, s))],
        run: function* (c) {
          yield* toHand(c, target(c));
          yield* until(c, "turn", forbid("attempt", (s, e) => e.player === s.you && e.how === "xyz"));
          yield* until(c, "turn", forbid("summon", (s, e) => {
            const { cause } = s.g.table;
            return e.as === s.you && e.how === "xyz" && !(cause && isRankUp(cause.id, s));
          }));
        },
      },
    },
  ],

  "Synchro Transmission": once(
    { once: "name", if: (s) => mainPhase(s) && couldMake(s, "synchro"), *run() {}, afterwards: "synchro" },
    {
      kind: "use",
      zones: ["grave"],
      effect: {
        once: "name",
        speed: 2,
        if: (s) => mainPhase(s) && yourTurn(s) && waited(s),
        cost: banishThis,
        targets: [inGrave((s, f, id) => yours(s, id) && f.kinds.includes("Synchro"))],
        run: function* (c) {
          if (yield* toExtra(c, target(c))) yield* draw(c);
        },
      },
    },
  ),

  "Phantasm Spiral Assault": [
    {
      kind: "card",
      stays: false,
      fromHand: (s) => [...s.g.all("spell"), ...s.g.all("monster")].some((id) => s.g.face(id).name === "Umi"),
      effect: {
        targets: [monster((s, f, id) => yours(s, id) && f.name === "Phantasm Spiral Dragon")],
        run: function* (c) {
          for (const dragon of target(c)) {
            yield* until(c, "game", then("move",
              (s, e) => e.how === "destroy" && e.battle === true && fighting(s, dragon, e.id) &&
                s.g.face(e.id).kinds.includes("Effect") && whose(s, e.id) !== s.you &&
                yours(s, dragon) && spirals(s, dragon) >= 3,
              function* (d) {
                if ((yield* mark(d, dragon)) >= 3) yield* winDuel(d);
              }));
          }
        },
      },
    },
    instead("destroy all", (s, e) => normals(s, e).length > 0, function* (s, e) {
      if (!(yield* may(s, "save your Normal Monsters"))) return [e];
      const saved = normals(s, e);
      return [
        { type: "move", id: s.self, to: "banished" },
        { ...e, ids: e.ids.filter((id) => !saved.includes(id)) },
      ];
    }, { zones: ["grave"] }),
  ],

  "Brotherhood of the Fire Fist - Ram": [
    on("move", (s, e) => e.now === s.self && e.summon === "normal",
      {
        once: "name",
        cost: discardOne,
        targets: [spellOrTrap((s, f, id) => yours(s, id) && faceUp(s, id) && named(f, "Fire Formation") &&
          canSetFromDeck(s, otherFormation([f.name])))],
        run: function* (c) {
          for (const id of target(c)) yield* setFromDeck(c, otherFormation([c.g.face(id).name]));
        },
      },
      { optional: true }),
    on("move",
      (s, e) => {
        const by = s.g.table.cause && printed(s.g, s.g.table.cause.id);
        return e.now === s.self && e.to === "monster" && by !== null && isMonster(by) && named(by, "Fire Fist");
      },
      {
        once: "name",
        if: (s) => canSetFromDeck(s, otherFormation(buried(s))),
        run: (c) => setFromDeck(c, otherFormation(buried(c))),
      },
      { optional: true }),
  ],
} satisfies Record<string, Program>;
