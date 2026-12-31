// Monsters played from the hand on the other player's turn, and others from 2011 on.

import {
  banish, canDraw, canSummon, change, choose, destroy, discardThis, doomsLink, draw, faceUp, forbid, giveUp, grants, inGrave,
  instead, isMonster, justNow, levelOf, monster, monsterRoom, negates, once, onField, on, printed, sendThis,
  shuffleDeck, silence, staysSame, summon, summonedBy, target, then, until, whose, wouldTake, yours,
} from "../effects.ts";
import type { Id, Player, Program, Scope } from "../effects.ts";

const SPECIAL_NOT = ["normal", "set", "flip"];

/** Whether a move is the other player Special Summoning. */
const theirSpecial = (s: Scope, e: { summon?: string; now?: Id; by?: Player }): boolean =>
  e.summon !== undefined && !SPECIAL_NOT.includes(e.summon) && (e.by ?? whose(s, e.now!)) !== s.you;

/** The link this card answers, if it is an effect of a card that is on the field. */
const fieldEffect = (s: Scope): Id | undefined => {
  const below = s.g.all("chain").findLast((id) => s.g.thing(id)!.state.item!.source !== s.self);
  if (below === undefined) return undefined;
  const { source, card } = s.g.thing(below)!.state.item!;
  // One that left as its cost is no longer on the field to destroy.
  return !card && onField(s.g.thing(source)?.zone) ? below : undefined;
};

/** The Level 3 Fiends in your hand and deck that could be summoned. */
const guided = (s: Scope): Id[] =>
  [...s.g.zone("hand", s.you), ...s.g.zone("deck", s.you)].filter((id) => {
    const face = s.g.face(id);
    return isMonster(face) && face.level === 3 && face.race === "Fiend" && canSummon(s, id);
  });

/** The levels Tragoedia's cost can name: of the card sent, or before that of any that could be. */
const sentLevels = (s: Scope): (number | null)[] => {
  const sent = s.g.table.recent.flatMap((e) =>
    (e.type === "move" && e.how === "cost" && e.from === "hand" && whose(s, e.id) === s.you ? [e.id] : []));
  const from = sent.length ? sent : s.g.zone("hand", s.you).filter((id) => isMonster(s.g.face(id)));
  return from.map((id) => levelOf(s, id));
};

export const handTraps = {
  "Maxx \"C\"": [{
    kind: "use",
    zones: ["hand"],
    effect: {
      speed: 2,
      once: "name",
      takes: ["deck"],
      cost: sendThis,
      *run(c) {
        yield* until(c, "turn", then("move", theirSpecial, function* (d) {
          const key = (now: Id) => `${d.self} drew for ${now}`;
          if (d.event?.type !== "move" || d.g.table.spent.includes(key(d.event.now!))) return;
          // Monsters that arrived together draw one card between them.
          for (const e of d.g.table.recent) {
            if (e.type === "move" && theirSpecial(d, e)) yield* d.g.do({ type: "spend", what: key(e.now!) });
          }
          yield* draw(d);
        }));
      },
    },
  }],

  "Tour Guide From the Underworld": [
    summonedBy("normal", {
      if: (s) => guided(s).length > 0,
      summons: true,
      takes: ["deck"],
      *run(c) {
        for (const id of yield* choose(c, "summon", guided(c))) {
          const now = yield* summon(c, id);
          if (now === undefined) continue;
          yield* silence(c, now);
          const same = staysSame(c, now);
          yield* until(c, "game", grants((s, _, it) => same(s, it), { kind: "synchro limit", ok: () => false }));
        }
        yield* shuffleDeck(c);
      },
    }),
  ],

  "Ghost Ogre & Snow Rabbit": [{
    kind: "use",
    zones: ["hand", "monster"],
    effect: {
      speed: 2,
      once: "name",
      if: (s) => fieldEffect(s) !== undefined,
      cost: giveUp,
      ...doomsLink(fieldEffect),
      *run(c) {
        const below = fieldEffect(c);
        if (below !== undefined) yield* destroy(c, [c.g.thing(below)!.state.item!.source]);
      },
    },
  }],

  "Ash Blossom & Joyous Spring": [{
    kind: "use",
    zones: ["hand"],
    effect: {
      speed: 2,
      once: "name",
      if: (s) => wouldTake(s, "deck") !== undefined,
      cost: discardThis,
      *run(c) {
        const below = wouldTake(c, "deck");
        if (below !== undefined) yield* c.g.do({ type: "negate", link: below, effect: true });
      },
    },
  }],

  "Ghost Belle & Haunted Mansion": [{
    kind: "use",
    zones: ["hand"],
    effect: {
      speed: 2,
      during: ["open", "damage", "calculation"],
      once: "name",
      if: (s) => wouldTake(s, "grave") !== undefined,
      cost: discardThis,
      *run(c) {
        const below = wouldTake(c, "grave");
        if (below !== undefined) yield* c.g.do({ type: "negate", link: below });
      },
    },
  }],

  "Droll & Lock Bird": [{
    kind: "use",
    zones: ["hand"],
    effect: {
      speed: 2,
      if: (s) => s.g.table.phase !== "draw" &&
        justNow(s, "move", (_, e) => e.to === "hand" && e.from === "deck" && whose(s, e.now!) !== s.you),
      cost: sendThis,
      run: (c) => until(c, "turn", forbid("move", (s, e) => e.to === "hand" && s.g.thing(e.id)?.zone === "deck")),
    },
  }],

  "Called by the Grave": once({
    targets: [inGrave((s, _, id) => !yours(s, id))],
    takes: ["grave"],
    *run(c) {
      for (const id of target(c)) {
        const { name } = printed(c.g, id);
        if (!(yield* banish(c, [id])).length) continue;
        const namesake = (s: Scope, source: Id): boolean => {
          const face = printed(s.g, source);
          return face.name === name && (s.g.known(source).state.as ?? face.kinds).includes("Monster");
        };
        yield* until(c, "next turn",
          negates((s, _, it) => s.g.thing(it)!.zone === "monster" && printed(s.g, it).name === name));
        // Effects used from elsewhere are not reached by that, so their links are negated, now and as they come.
        for (const link of c.g.all("chain")) {
          const item = c.g.thing(link)!.state.item!;
          if (!item.card && namesake(c, item.source)) yield* c.g.do({ type: "negate", link, effect: true });
        }
        yield* until(c, "next turn", instead("chain",
          (s, e) => !e.item.negated && !e.item.card && namesake(s, e.item.source),
          function* (_, e) { return [{ ...e, item: { ...e.item, negated: true } }]; }));
      }
    },
  }),

  "Tragoedia": [
    on("damage", (s, e) => e.battle === true && e.player === s.you, {
      if: (s) => canSummon(s, s.self),
      summons: true,
      *run(c) { if (c.g.thing(c.self) && canSummon(c, c.self)) yield* summon(c, c.self); },
    }, { optional: true, zones: ["hand"] }),
    change("adjust", (s, _, id) => id === s.self, (s, f) => {
      const more = 600 * s.g.zone("hand", s.you).length;
      return { atk: (f.atk ?? 0) + more, def: (f.def ?? 0) + more };
    }),
    {
      kind: "use",
      effect: {
        once: "card",
        // The monster taken needs a place to go.
        if: monsterRoom,
        cost: {
          can: (s) => sendable(s).length > 0,
          *pay(s) {
            for (const id of yield* choose(s, "send to graveyard", sendable(s))) {
              yield* s.g.do({ type: "move", id, to: "grave", how: "cost" });
            }
          },
        },
        targets: [{
          ...monster((s, _, id) => !yours(s, id) && faceUp(s, id)),
          now: (s, id) => sentLevels(s).includes(levelOf(s, id)),
        }],
        *run(c) {
          for (const id of target(c)) {
            yield* until(c, "game", {
              kind: "static", layer: "control",
              affects: (_, it) => it === id,
              change: (now, face) => ({ ...face, claimed: now.you }),
            });
          }
        },
      },
    },
    {
      kind: "use",
      effect: {
        once: "card",
        targets: [inGrave((s, f, id) => yours(s, id) && f.level !== null && f.level !== s.g.face(s.self).level)],
        *run(c) {
          const [id] = target(c);
          if (id === undefined || !c.g.thing(c.self) || !faceUp(c, c.self)) return;
          const { level } = c.g.face(id);
          const same = staysSame(c, c.self);
          yield* until(c, "turn", change("adjust", (s, _, it) => same(s, it), () => ({ level })));
        },
      },
    },
  ],

  "Pot of Desires": once({
    once: "activation",
    takes: ["deck"],
    // The two below the ten that leave are what would be drawn.
    if: (s) => s.g.zone("deck", s.you).slice(-12, -10).every((id) => s.g.allows({ type: "move", id, to: "hand" })),
    cost: {
      can: (s) => canDraw(s, 12) && s.g.zone("deck", s.you).slice(-10)
        .every((id) => s.g.allows({ type: "move", id, to: "banished", how: "cost" })),
      *pay(s) {
        yield* s.g.do(...s.g.zone("deck", s.you).slice(-10).toReversed()
          .map((id) => ({ type: "move", id, to: "banished", how: "cost", state: { down: true } }) as const));
      },
    },
    run: (c) => draw(c, 2),
  }),
} satisfies Record<string, Program>;

/** The monsters in your hand that Tragoedia could send: some monster of theirs has their level. */
function sendable(s: Scope): Id[] {
  const levels = s.g.all("monster")
    .filter((id) => !yours(s, id) && faceUp(s, id))
    .map((id) => levelOf(s, id));
  return s.g.zone("hand", s.you).filter((id) => {
    const face = s.g.face(id);
    return isMonster(face) && levels.includes(levelOf(s, id)) &&
      s.g.allows({ type: "move", id, to: "grave", how: "cost" });
  });
}
