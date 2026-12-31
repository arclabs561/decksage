// Spells that most players know.

import {
  boosts, burn, canDraw, canHide, canSummon, change, changePosition, choose, destroy, destroyed, destroysAll,
  destroysOne, destroysTargets, discard, dooms, discardOne, draw, equip, faceUp, field, forbid, gainLife, highest, inDeck, inGrave, isMonster,
  isSpell, isTrap, banish, link, linked, may, monster, monsterRoom, negates, once, other, payLife, plus, printed,
  search, sendToGrave, sentToGrave, shuffleDeck, spellOrTrap, stays, staysSame, summon, takeControl, target, then,
  turnDown, beforeDamage, until, yours, yourTurn,
} from "../effects.ts";
import type { Act, Face, Id, Play, Program, Scope } from "../effects.ts";

const monsters = (s: Scope): Id[] => [...field(s, s.you), ...field(s, other(s.you))];
const theirMonsters = (s: Scope): Id[] => field(s, other(s.you));
const theirsUp = (s: Scope): Id[] => theirMonsters(s).filter((id) => faceUp(s, id));
/** Every spell and trap on the field but this one. */
const spells = (s: Scope): Id[] =>
  [...field(s, s.you, "spell"), ...field(s, other(s.you), "spell")].filter((id) => id !== s.self);
const hand = (s: Scope, player = s.you): readonly Id[] => s.g.zone("hand", player);
/** The other cards in your hand, even while this one is there. */
const others = (s: Scope): Id[] => hand(s).filter((id) => id !== s.self);

const isUp = monster((s, _, id) => faceUp(s, id));
const theirMonster = monster((s, _, id) => !yours(s, id));

/** Destroys all of these cards, if there are any. */
const wipe = (ids: (s: Scope) => Id[]): Program =>
  once({ if: (s) => ids(s).length > 0, ...destroysAll(ids) });

/** Destroys one of the monsters this gives, which you choose. */
const destroyOne = (ids: (s: Scope) => Id[]): Program =>
  once({ if: (s) => ids(s).length > 0, ...destroysOne(ids) });

const hits = (amount: number): Program =>
  once({ *run(c) { yield* burn(c, other(c.you), amount); } });

const hasDarkMagician = (s: Scope): boolean =>
  field(s, s.you).some((id) => faceUp(s, id) && s.g.face(id).name === "Dark Magician");

const isWarrior = (f: Face): boolean => isMonster(f) && f.race === "Warrior" && f.level !== null && f.level < 5;
const isField = (f: Face): boolean => isSpell(f) && f.kinds.includes("Field");

/** Has both players do something, starting with the one whose turn it is. */
function* both(c: Act, play: (player: 0 | 1) => Play): Play {
  yield* play(c.g.table.active);
  yield* play(other(c.g.table.active));
}

const powered = (s: Scope): number => 500 * field(s, s.you, "spell").length;
const united = (s: Scope): number => 800 * field(s, s.you).filter((id) => faceUp(s, id)).length;

export const stapleSpells = {
  "Pot of Greed": once({ if: (s) => canDraw(s, 2), takes: ["deck"], run: (c) => draw(c, 2) }),

  "Graceful Charity": once({
    takes: ["deck"],
    if: (s) => canDraw(s, 3),
    *run(c) {
      yield* draw(c, 3);
      yield* discard(c, yield* choose(c, "discard", hand(c), 2));
    },
  }),

  "Upstart Goblin": once({
    takes: ["deck"],
    if: (s) => canDraw(s, 1),
    *run(c) {
      yield* draw(c);
      yield* gainLife(c, other(c.you), 1000);
    },
  }),

  "Allure of Darkness": once({
    takes: ["deck"],
    if: (s) => canDraw(s, 2),
    *run(c) {
      yield* draw(c, 2);
      const dark = hand(c).filter((id) => c.g.face(id).attribute === "DARK");
      if (dark.length) yield* banish(c, yield* choose(c, "banish", dark));
      else yield* sendToGrave(c, hand(c));
    },
  }),

  "Card Destruction": once({
    takes: ["deck"],
    if: (s) => others(s).length + hand(s, other(s.you)).length > 0 &&
      canDraw(s, others(s).length) && canDraw(s, hand(s, other(s.you)).length, other(s.you)),
    *run(c) {
      const count = [hand(c, 0).length, hand(c, 1).length] as const;
      yield* discard(c, [...hand(c, 0), ...hand(c, 1)]);
      yield* both(c, (player) => draw(c, count[player], player));
    },
  }),

  "Hand Destruction": once({
    takes: ["deck"],
    if: (s) => others(s).length > 1 && hand(s, other(s.you)).length > 1 &&
      canDraw(s, 2) && canDraw(s, 2, other(s.you)),
    *run(c) {
      const gone: Id[] = [];
      yield* both(c, function* (player) {
        gone.push(...(yield* choose(c, "send to graveyard", hand(c, player), 2, 2, player)));
      });
      yield* sendToGrave(c, gone);
      yield* both(c, (player) => draw(c, 2, player));
    },
  }),

  "Raigeki": wipe(theirMonsters),
  "Dark Hole": wipe(monsters),
  "Heavy Storm": wipe(spells),
  "Harpie's Feather Duster": wipe((s) => field(s, other(s.you), "spell")),
  "Dark Magic Attack": once({
    if: (s) => hasDarkMagician(s) && field(s, other(s.you), "spell").length > 0,
    ...dooms((c) => field(c, other(c.you), "spell")),
    *run(c) {
      if (hasDarkMagician(c)) yield* destroy(c, field(c, other(c.you), "spell"));
    },
  }),

  "Lightning Vortex": once({
    if: (s) => theirsUp(s).length > 0,
    cost: discardOne,
    ...destroysAll(theirsUp),
  }),

  "Smashing Ground": destroyOne((s) => {
    const all = theirsUp(s).filter((id) => s.g.face(id).def !== null);
    return highest(all, (id) => s.g.face(id).def!);
  }),
  "Fissure": destroyOne((s) => highest(theirsUp(s), (id) => -(s.g.face(id).atk ?? 0))),
  "Hammer Shot": destroyOne((s) =>
    highest(monsters(s).filter((id) => faceUp(s, id) && s.g.thing(id)!.state.pos === "attack"),
      (id) => s.g.face(id).atk ?? 0)),

  "Thousand Knives": once({
    if: hasDarkMagician,
    targets: [theirMonster],
    ...dooms((c) => target(c)),
    *run(c) {
      if (hasDarkMagician(c)) yield* destroy(c, target(c));
    },
  }),

  "Nobleman of Crossout": once({
    targets: [monster((s, _, id) => !faceUp(s, id))],
    ...dooms((c) => target(c)),
    *run(c) {
      for (const id of target(c)) {
        const { name, kinds } = printed(c.g, id);
        if (!(yield* destroyed(c, [id], "banished")) || !kinds.includes("Flip")) continue;
        yield* banish(c, c.g.all("deck").filter((other) => c.g.face(other).name === name));
        yield* shuffleDeck(c);
        yield* c.g.do({ type: "shuffle", zone: "deck", player: other(c.you) });
      }
    },
  }),

  "Twin Twisters": once({
    cost: discardOne,
    targets: [{ ...spellOrTrap(), most: 2 }],
    ...destroysTargets,
  }),

  "Cosmic Cyclone": once({
    cost: payLife(() => 1000),
    targets: [spellOrTrap()],
    *run(c) { yield* banish(c, target(c)); },
  }),

  "De-Spell": once({
    targets: [spellOrTrap((s, f, id) => !faceUp(s, id) || isSpell(f))],
    // A face-down card might turn out to be a trap.
    ...dooms((c) => target(c).filter((id) => faceUp(c, id))),
    run: (c) => destroy(c, target(c).filter((id) => isSpell(printed(c.g, id)))),
  }),

  "Remove Trap": once({
    targets: [spellOrTrap((s, f, id) => faceUp(s, id) && isTrap(f))],
    ...destroysTargets,
  }),

  "Monster Reborn": once({
    targets: [inGrave((s, _, id) => canSummon(s, id))],
    summons: true,
    takes: ["grave"],
    *run(c) {
      for (const id of target(c)) yield* summon(c, id);
    },
  }),

  "Premature Burial": stays(
    {
      cost: payLife(() => 800),
      targets: [inGrave((s, _, id) => yours(s, id) && canSummon(s, id))],
      summons: true,
    takes: ["grave"],
      *run(c) {
        for (const id of target(c)) {
          const now = yield* summon(c, id, "attack");
          if (now !== undefined) yield* link(c, now);
        }
      },
    },
    { kind: "equip" },
    then("move", (s, e) => e.id === s.self && e.how === "destroy", function* (c) {
      const id = linked(c);
      // Turned face-down, it was no longer equipped when this was destroyed.
      if (id !== undefined && c.g.thing(id) && faceUp(c, id)) yield* destroy(c, [id]);
    }),
  ),

  "Change of Heart": once({
    if: monsterRoom,
    targets: [theirMonster],
    *run(c) {
      for (const id of target(c)) yield* takeControl(c, id, "end phase");
    },
  }),

  "Book of Moon": once({
    targets: [monster((s, _, id) => canHide(s, id))],
    run: (c) => turnDown(c, target(c)),
  }),

  "Book of Taiyou": once({
    if: (s) => monsters(s).some((id) => !faceUp(s, id)),
    *run(c) {
      const down = monsters(c).filter((id) => !faceUp(c, id));
      yield* changePosition(c, yield* choose(c, "turn face-up", down));
    },
  }),

  "Stop Defense": once({
    targets: [monster((s, _, id) => !yours(s, id) && s.g.thing(id)!.state.pos === "defence")],
    run: (c) => changePosition(c, target(c)),
  }),

  "Forbidden Chalice": once({
    during: ["open", "damage"],
    if: beforeDamage,
    targets: [isUp],
    *run(c) {
      for (const id of target(c)) {
        const same = staysSame(c, id);
        yield* until(c, "turn", change("adjust", (s, _, it) => same(s, it), (_, f) => plus(f, 400)));
        yield* until(c, "turn", negates((s, _, it) => same(s, it)));
      }
    },
  }),

  "Reinforcement of the Army": once({
    takes: ["deck"],
    if: (s) => inDeck(s, isWarrior),
    *run(c) { yield* search(c, isWarrior); },
  }),
  "Terraforming": once({
    takes: ["deck"],
    if: (s) => inDeck(s, isField),
    *run(c) { yield* search(c, isField); },
  }),
  "Foolish Burial": once({
    takes: ["deck"],
    if: (s) => inDeck(s, isMonster, ["grave"]),
    *run(c) { yield* search(c, isMonster, ["grave"]); },
  }),

  "Ookazi": hits(800),
  "Hinotama": hits(500),
  "Tremendous Fire": once({
    *run(c) {
      const hit = (player: 0 | 1, amount: number) => ({ type: "damage", player, amount, source: c.self }) as const;
      yield* c.g.do(hit(other(c.you), 1000), hit(c.you, 500));
    },
  }),
  "Dian Keto the Cure Master": once({ run: (c) => gainLife(c, c.you, 1000) }),

  "Mage Power": equip(isUp, boosts(powered, powered)),
  "United We Stand": equip(isUp, boosts(united, united)),
  "Black Pendant": equip(isUp, boosts(() => 500), sentToGrave({
    *run(c) { yield* burn(c, other(c.you), 500); },
  })),

  "Messenger of Peace": stays({},
    forbid("attack", (s, e) => (s.g.face(e.id).atk ?? 0) >= 1500),
    then("phase", (s, e) => e.name === "standby" && yourTurn(s), function* (c) {
      const pays = c.g.table.life[c.you] >= 100 && (yield* may(c, "pay 100 life"));
      if (pays) yield* gainLife(c, c.you, -100);
      else yield* destroy(c, [c.self]);
    }),
  ),
} satisfies Record<string, Program>;
