// Spells and traps named most often in Konami's reports of tournament games in 2009 and 2010.

import {
  banish, banishedCard, banishesInstead, canDraw, canSummon, cardOnField, choose, destroy, destroyed, destroysTargets, dooms, doomsLink, discard, discardA, discardAtRandom, discardOne, draw, faceUp, field,
  forbid, grave, inDeck, inGrave, isMonster, isTrap, justSummoned, mill, monster, monsterActivated, monsterRoom, named,
  negateAndDestroy, negates, noSpecials, on, once,
  other, payDeck, payLife, printed, roomFor, search, sendToGrave, shuffleDeck, spellOrTrap, stays, summon, takeControl,
  target, then, toDeck, toHand, tribute, until, yours, yourTurn,
} from "../effects.ts";
import type { Face, Id, Program, Scope } from "../effects.ts";

const isSworn = (f: Face): boolean => isMonster(f) && named(f, "Lightsworn");
const isSaber = (f: Face): boolean => isMonster(f) && named(f, "X-Saber");
const isWing = (f: Face): boolean => isMonster(f) && named(f, "Blackwing");
const isLowSworn = (f: Face): boolean => isSworn(f) && f.level !== null && f.level <= 4;

/** Whether a monster could be Normal Summoned or Set from the hand, going by its own text. */
const isNormal = (f: Face): boolean => f.level !== null &&
  !["Fusion", "Ritual", "Synchro", "Xyz", "Link", "Token"].some((kind) => f.kinds.includes(kind)) &&
  !f.abilities.some((a) => a.kind === "only" && a.by !== "normal");

const both = (s: Scope, zone: "monster" | "spell"): Id[] => [...field(s, s.you, zone), ...field(s, other(s.you), zone)];
const weaker = (than: number) => (f: Face): boolean => isWing(f) && f.atk !== null && f.atk < than;

export const playedSpells = {
  "Bottomless Trap Hole": once({
    targets: [{
      ...monster((s, f, id) => faceUp(s, id) && !yours(s, id) && (f.atk ?? 0) >= 1500),
      now: (s, id) => justSummoned(s, id),
      every: true,
    }],
    ...dooms((c) => target(c)),
    *run(c) { yield* destroyed(c, target(c), "banished"); },
  }),
  "Saber Slash": once({
    if: (s) => sabers(s) > 0 && slashed(s).length >= sabers(s),
    ...dooms(slashed, sabers),
    *run(c) {
      const many = sabers(c), there = slashed(c);
      if (many && there.length >= many) yield* destroy(c, yield* choose(c, "destroy", there, many));
    },
  }),
  "Giant Trunade": once({
    if: (s) => both(s, "spell").some((id) => id !== s.self),
    run: (c) => toHand(c, both(c, "spell").filter((id) => id !== c.self)),
  }),
  "Brain Control": once({
    if: monsterRoom,
    cost: payLife(() => 800),
    targets: [monster((s, _, id) => !yours(s, id) && faceUp(s, id) && isNormal(printed(s.g, id)))],
    *run(c) {
      for (const id of target(c)) yield* takeControl(c, id, "end phase");
    },
  }),
  "Mind Control": once({
    if: monsterRoom,
    targets: [monster((s, _, id) => !yours(s, id))],
    *run(c) {
      for (const id of target(c)) {
        yield* takeControl(c, id, "end phase");
        yield* until(c, "end phase", forbid("attack", (_, e) => e.id === id));
        yield* until(c, "end phase", forbid("move", (_, e) => e.id === id && e.how === "tribute"));
      }
    },
  }),
  "Charge of the Light Brigade": once({
    if: (s) => inDeck(s, isLowSworn),
    cost: payDeck(3),
    takes: ["deck"],
    *run(c) { yield* search(c, isLowSworn); },
  }),
  "Solar Recharge": once({
    if: (s) => canDraw(s, 2),
    cost: discardA(isSworn),
    takes: ["deck"],
    *run(c) {
      yield* draw(c, 2);
      yield* mill(c, 2);
    },
  }),
  "Pot of Duality": once({
    once: "activation",
    takes: ["deck"],
    if: (s) => canDraw(s, 3) && s.g.table.specials[s.you] !== s.g.table.turn &&
      s.g.zone("deck", s.you).slice(-3).some((id) => s.g.allows({ type: "move", id, to: "hand" })),
    cost: {
      can: () => true,
      *pay(s) {
        for (const rule of noSpecials((now, player) => player === now.you)) yield* until(s, "turn", rule);
      },
    },
    *run(c) {
      yield* toHand(c, yield* choose(c, "add to hand", c.g.zone("deck", c.you).slice(-3)));
      yield* shuffleDeck(c);
    },
  }),
  "Pot of Avarice": once({
    if: (s) => canDraw(s, 2),
    takes: ["deck", "grave"],
    targets: [{ ...inGrave((s, _, id) => yours(s, id)), least: 5, most: 5 }],
    *run(c) {
      if (target(c).length === 5 && (yield* toDeck(c, target(c))) > 0) yield* draw(c, 2);
    },
  }),
  "Gold Sarcophagus": once({
    if: (s) => canDraw(s, 1),
    *run(c) {
      const [now] = yield* banish(c, yield* choose(c, "banish", c.g.zone("deck", c.you)));
      yield* shuffleDeck(c);
      if (now === undefined) return;
      const due = c.g.table.turn + (yourTurn(c) ? 4 : 3);
      yield* until(c, "game", then("phase",
        (s, e) => e.name === "standby" && s.g.table.turn === due && s.g.thing(now)?.zone === "banished",
        (d) => toHand(d, [now])));
    },
  }),
  "Burial from a Different Dimension": once({
    targets: [{ ...banishedCard((_, f) => isMonster(f)), most: 3 }],
    *run(c) { yield* sendToGrave(c, target(c)); },
  }),
  "Black Whirlwind": stays({},
    on("move", (s, e) => {
      if (e.summon !== "normal" || !yours(s, e.now!)) return false;
      const face = s.g.face(e.now!);
      return isWing(face) && inDeck(s, weaker(face.atk ?? 0));
    }, {
      takes: ["deck"],
      *run(c) {
        const id = c.event?.type === "move" ? c.event.now! : -1;
        if (c.g.thing(id) && faceUp(c, id)) yield* search(c, weaker(c.g.face(id).atk ?? 0));
      },
    }, { optional: true }),
  ),

  "Dimensional Fissure": stays({}, ...banishesInstead((_, f) => isMonster(f))),

  "Typhoon": [{
    kind: "card",
    stays: false,
    fromHand: (s) => !field(s, s.you, "spell").length && field(s, other(s.you), "spell").length > 1,
    effect: { targets: [spellOrTrap((s, _, id) => faceUp(s, id))], ...destroysTargets },
  }],
  "Mind Crush": once({
    if: (s) => s.g.zone("hand", s.you).length > 0 && s.g.zone("hand", other(s.you)).length > 0,
    declares: true,
    *run(c) {
      const named = c.g.zone("hand", other(c.you)).filter((id) => printed(c.g, id).name === c.declared);
      if (named.length) yield* discard(c, named);
      else yield* discardAtRandom(c, c.you);
    },
  }),
  "Divine Wrath": once({
    during: ["open", "damage", "calculation"],
    if: (s) => monsterActivated(s) !== undefined,
    cost: discardOne,
    ...doomsLink(monsterActivated),
    run: (c) => negateAndDestroy(c, monsterActivated(c)!),
  }),
  "Trap Dustshoot": once({
    if: (s) => s.g.zone("hand", other(s.you)).length > 3,
    *run(c) {
      const found = c.g.zone("hand", other(c.you)).filter((id) => isMonster(c.g.face(id)));
      if (found.length) yield* toDeck(c, yield* choose(c, "to deck", found));
    },
  }),
  "Gottoms' Emergency Call": once({
    if: (s) => roomFor(s, 2) &&
      both(s, "monster").some((id) => faceUp(s, id) && isSaber(s.g.face(id))),
    targets: [{ ...inGrave((s, f, id) => isSaber(f) && canSummon(s, id)), least: 2, most: 2 }],
    summons: true,
    takes: ["grave"],
    *run(c) {
      // Both or neither.
      if (target(c).length < 2 || !roomFor(c, 2)) return;
      for (const id of target(c)) yield* summon(c, id);
    },
  }),
  "Icarus Attack": once({
    // The monster that pays cannot be one of the two.
    if: (s) => both(s, "monster").length + both(s, "spell").filter((id) => id !== s.self).length > 2,
    cost: tribute((_, f) => f.race === "Winged Beast"),
    targets: [{ ...cardOnField(), least: 2, most: 2 }],
    ...destroysTargets,
  }),
  "Trap Stun": once({ run: (c) => until(c, "turn", negates((s, f, id) => isTrap(f) && id !== s.self)) }),
  "Beckoning Light": once({
    if: (s) => {
      const hand = s.g.zone("hand", s.you).filter((id) => id !== s.self).length;
      return hand > 0 && lights(s).length >= hand;
    },
    takes: ["grave"],
    *run(c) {
      const before = new Set(grave(c, c.you));
      yield* discard(c, c.g.zone("hand", c.you));
      const gone = grave(c, c.you).filter((id) => !before.has(id)).length;
      if (gone > 0 && lights(c).length >= gone) yield* toHand(c, yield* choose(c, "add to hand", lights(c), gone));
    },
  }),
} satisfies Record<string, Program>;

/** How many cards Saber Slash destroys, and which it can choose from. */
function sabers(s: Scope): number {
  return field(s, s.you).filter((id) => faceUp(s, id) && isSaber(s.g.face(id)) && s.g.thing(id)!.state.pos === "attack").length;
}
function slashed(s: Scope): Id[] {
  return [...both(s, "monster"), ...both(s, "spell")].filter((id) => id !== s.self && faceUp(s, id));
}

function lights(s: Scope): Id[] {
  return grave(s, s.you).filter((id) => isMonster(s.g.face(id)) && s.g.face(id).attribute === "LIGHT");
}
