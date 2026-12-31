// The third ten cards drawn at random, in the order they were drawn.

import {
  beats, bringFromDeck, burn, byEffect, canDraw, cannotAttack, cannotTarget, canSetThis, canSummon,
  canSummonFromDeck, change, choose, discard, doomsLink, draw, equipThis, faceUp, field, forbid, grave, inGrave,
  instead, isMonster, isSpell, isTrap, linked, mill, monster, monsterActivated, named, negateAndDestroy, on, once,
  onceKey, other, placeCounter, pointedTheirs, printed, removeCounters, setThis, spellRoom, stays, staysSame,
  summon, synchro, target, toDeckBottom, until, whenDestroyed, whileEquipped, wouldDestroy, yourEnd, yours,
} from "../effects.ts";
import type { Effect, Face, Id, Player, Program, Scope } from "../effects.ts";

const isAlien = (f: Face): boolean => isMonster(f) && named(f, "Alien");

const spells = (s: Scope): Id[] => grave(s, s.you).filter((id) => isSpell(s.g.face(id)));

/** How many cards this player has on the field. */
const cardsOf = (s: Scope, player: Player): number => field(s, player).length + field(s, player, "spell").length;
/** Both effects of Backup Team count as one for what can be used in a turn. */
const unusedTeam = (s: Scope): boolean => !s.g.table.spent.includes(onceKey(s, "either"));
const useTeam: NonNullable<Effect["cost"]> = {
  can: unusedTeam,
  *pay(s) { yield* s.g.do({ type: "spend", what: onceKey(s, "either") }); },
};

/** Whether the Union has not been put on or taken off this turn, which are one effect between them. */
const rested = (s: Scope): boolean => !s.g.table.spent.includes(unionKey(s));
const unionKey = (s: Scope): string => `union ${s.self} ${s.g.known(s.self).since}`;
const tire: NonNullable<Effect["cost"]> = {
  can: rested,
  *pay(s) { yield* s.g.do({ type: "spend", what: unionKey(s) }); },
};
/** Whether the Union would be destroyed in place of the monster it is on. One that is going too cannot be. */
const shields = (s: Scope, ids: readonly Id[], e: { battle?: boolean }): boolean => {
  const id = linked(s);
  return id !== undefined && ids.includes(id) && !ids.includes(s.self) && (e.battle === true || byEffect(s, e)) &&
    s.g.allows({ type: "destroy", id, ...(e.battle ? { battle: true } : {}) }) && s.g.allows({ type: "destroy", id: s.self });
};
/** Whether it was on a monster when it was destroyed, and not destroyed by the rules for having lost it. */
const wasEquipped = (s: Scope, was: Id): boolean => {
  const { zone, state } = s.g.known(was);
  const on = state.linked === undefined ? undefined : s.g.thing(state.linked);
  return zone === "spell" && state.linked !== undefined &&
    (s.g.table.cause !== null || (on?.zone === "monster" && !on.state.down));
};

const sendable = (s: Scope): Id[] =>
  s.g.zone("hand", s.you).filter((id) => s.g.allows({ type: "move", id, to: "grave", how: "cost" }));
/** Sends a card from the hand to the graveyard, which is not a discard. */
const sendFromHand: NonNullable<Effect["cost"]> = {
  can: (s) => sendable(s).length > 0,
  *pay(s) {
    for (const id of yield* choose(s, "send to graveyard", sendable(s))) {
      yield* s.g.do({ type: "move", id, to: "grave", how: "cost" });
    }
  },
};

/** What this is attacking, if that is face-up and has more ATK. */
const stronger = (s: Scope): Id | undefined => {
  const id = s.g.table.battle?.target;
  if (typeof id !== "number" || !s.g.thing(id) || !s.g.thing(s.self) || !faceUp(s, id) || !faceUp(s, s.self)) return undefined;
  return (s.g.face(id).atk ?? 0) > (s.g.face(s.self).atk ?? 0) ? id : undefined;
};

const isTempest = (f: Face): boolean => f.name === "Tempest, Dragon Ruler of Storms";
/** The other cards that can be discarded with Lightning. */
const gusts = (s: Scope): Id[] => s.g.zone("hand", s.you).filter((id) => {
  const face = s.g.face(id);
  return id !== s.self && isMonster(face) && (face.race === "Dragon" || face.attribute === "WIND");
});

export const drawn3 = {
  "Code A Ancient Ruins": stays(
    {},
    whenDestroyed((s, f, id) => s.g.known(id).zone === "monster" && isAlien(f), (c) => placeCounter(c, c.self, "A")),
    {
      kind: "use",
      effect: {
        once: "card",
        cost: removeCounters("A", 2),
        targets: [inGrave((s, f, id) => yours(s, id) && isAlien(f) && canSummon(s, id))],
        summons: true,
        takes: ["grave"],
        *run(c) { for (const id of target(c)) yield* summon(c, id); },
      },
    },
  ),

  "Magical Explosion": once({
    if: (s) => !s.g.zone("hand", s.you).length && spells(s).length > 0,
    *run(c) { yield* burn(c, other(c.you), 200 * spells(c).length); },
  }),

  "Parsec, the Interstellar Dragon": [{
    kind: "no tributes",
    if: (s) => field(s, s.you).some((id) => faceUp(s, id) && s.g.face(id).level === 8 && !s.g.face(id).kinds.includes("Xyz")),
  }],

  "Backup Team": once(
    {
      if: (s) => cardsOf(s, other(s.you)) > 0 && canDraw(s, cardsOf(s, other(s.you))),
      cost: useTeam,
      takes: ["deck"],
      *run(c) {
        const before = c.g.zone("hand", c.you).length;
        yield* draw(c, cardsOf(c, other(c.you)));
        yield* toDeckBottom(c, c.g.zone("hand", c.you), c.g.zone("hand", c.you).length - before);
      },
    },
    {
      kind: "use",
      zones: ["grave"],
      effect: {
        speed: 2,
        if: (s) => s.g.table.phase === "end" && cardsOf(s, other(s.you)) > cardsOf(s, s.you) && canSetThis(s),
        cost: useTeam,
        *run(c) {
          if (!c.g.thing(c.self) || !canSetThis(c)) return;
          const now = yield* setThis(c);
          yield* until(c, "game", instead("move", (_, e) => e.id === now && e.to !== "banished",
            function* (_, e) { return [{ ...e, to: "banished" }]; }));
        },
      },
    },
  ),

  "Unauthorized Bootup Device": [
    {
      kind: "use",
      effect: {
        if: spellRoom,
        cost: tire,
        targets: [monster((s, _, id) => id !== s.self && yours(s, id) && faceUp(s, id))],
        *run(c) {
          if (!c.g.thing(c.self) || !faceUp(c, c.self)) return;
          const now = yield* equipThis(c, target(c)[0]);
          // The card is the same one there, so what it did this turn still counts.
          if (now !== undefined) yield* tire.pay({ ...c, self: now });
        },
      },
    },
    {
      kind: "use",
      zones: ["spell"],
      effect: {
        if: (s) => canSummon(s, s.self),
        cost: tire,
        summons: true,
        *run(c) {
          const now = c.g.thing(c.self) && canSummon(c, c.self) ? yield* summon(c, c.self) : undefined;
          if (now !== undefined) yield* tire.pay({ ...c, self: now });
        },
      },
    },
    ...whileEquipped(() => ({})),
    instead("destroy all", (s, e) => shields(s, e.ids, e), function* (s, e) {
      return [{ type: "destroy", id: s.self }, { ...e, ids: e.ids.filter((id) => id !== linked(s)) }];
    }, { zones: ["spell"] }),
    // An effect that banishes what it destroys does not destroy it as one of a group.
    instead("destroy", (s, e) => e.to === "banished" && !e.battle && shields(s, [e.id], e), function* (s) {
      return [{ type: "destroy", id: s.self }];
    }, { zones: ["spell"] }),
    on("move", (s, e) => e.now === s.self && e.to === "grave" && e.how === "destroy" && wasEquipped(s, e.id), {
      once: "name",
      if: (s) => canSummon(s, s.self),
      summons: true,
      takes: ["grave"],
      *run(c) { if (c.g.thing(c.self) && canSummon(c, c.self)) yield* summon(c, c.self); },
    }, { optional: true, zones: ["grave"] }),
  ],

  "Prime Material Falcon": [{
    kind: "use",
    effect: {
      speed: 2,
      during: ["open", "damage", "calculation"],
      if: (s) => monsterActivated(s) !== undefined &&
        wouldDestroy(s, (id) => isSpell(printed(s.g, id)) || isTrap(printed(s.g, id))) > 0,
      cost: sendFromHand,
      ...doomsLink(monsterActivated),
      *run(c) { yield* negateAndDestroy(c, monsterActivated(c)!); },
    },
  }],

  "Remote Rebirth": once({
    targets: [inGrave((s, _, id) => !yours(s, id) && pointedTheirs(s).length > 0 && canSummon(s, id, "attack", other(s.you)))],
    summons: true,
    takes: ["grave"],
    *run(c) {
      const free = pointedTheirs(c);
      if (free.length) for (const id of target(c)) yield* summon(c, id, undefined, other(c.you), "special", free);
    },
  }),

  "Dark Diviner": [
    synchro((_, f) => f.attribute === "DARK", (_, f) => f.race === "Insect", 1),
    forbid("destroy", (s, e) => e.id === s.self && e.battle === true),
    on("attack", (s, e) => e.id === s.self && stronger(s) !== undefined, {
      *run(c) {
        const id = stronger(c);
        if (id === undefined) return;
        const { atk } = c.g.face(c.self);
        const same = staysSame(c, id);
        // It ends with the Battle Phase, of which a turn has one.
        yield* until(c, "turn", change("adjust",
          (s, _, it) => same(s, it) && s.g.table.phase === "battle", () => ({ atk })));
      },
    }),
    beats({ takes: ["deck"], *run(c) { yield* mill(c, 3, other(c.you)); } }, undefined, false),
  ],

  "Lightning, Dragon Ruler of Drafts": [{
    kind: "use",
    zones: ["hand"],
    effect: {
      once: "name",
      if: (s) => canSummonFromDeck(s, isTempest),
      cost: {
        can: (s) => gusts(s).length > 0,
        *pay(s) { yield* discard(s, [s.self, ...(yield* choose(s, "discard", gusts(s)))]); },
      },
      summons: true,
      takes: ["deck"],
      *run(c) {
        for (const id of yield* bringFromDeck(c, isTempest)) {
          const same = staysSame(c, id);
          for (const rule of cannotAttack(same)) yield* until(c, "turn", rule);
        }
      },
    },
  }],

  "Aurkus, Lightsworn Druid": [
    cannotTarget((s, id) => isMonster(s.g.face(id)) && named(s.g.face(id), "Lightsworn")),
    yourEnd({ takes: ["deck"], *run(c) { yield* mill(c, 2); } }),
  ],
} satisfies Record<string, Program>;
