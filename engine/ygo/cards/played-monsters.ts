// Monsters named most often in Konami's reports of tournament games in 2009 and 2010.

import {
  banish, banishFromGrave, banishThis, beats, beaten, bringFromDeck, burn, canSummon, canSummonFromDeck, cannotAttack,
  cardInGrave, cardOnField, change, changePosition, choose, chosenBelow, destroy, destroysAll,
  destroysTargets, discard, discardA, discardAtRandom, discardOne,
  discardThisToGrave, dooms, doomsLink, draw, faceUp, field, flip, forbid, gain, giveUp, grave, inDeck, inDeckToSummon, inGrave, instead, isMonster,
  levelOf, mainPhase, mark, marks, may, mill, monster, monsterActivated, named, negateAndDestroy, negateAttack, negateSummon, noSpecials, on, onField,
  other, payDeck, payLife, pickNumber, plus, printed, robs, search, sendThis, sentToGrave, silence, specialSummoned, spellOrTrap, staysSame,
  summon, summonFromDeck, summonedBy, synchro, target, targeted, then, toHand, tribute, tributeSummoned, tryingSpecial, until, whose, yourEnd,
  yours, yourTurn,
} from "../effects.ts";
import type { Ability, Effect, Face, Id, Program, Scope } from "../effects.ts";

const kin = (word: string) => (f: Face): boolean => isMonster(f) && named(f, word);
const isSaber = kin("X-Saber");
const isWing = kin("Blackwing");
const isSworn = kin("Lightsworn");
const upTo = (level: number, test: (f: Face) => boolean) => (f: Face): boolean =>
  test(f) && f.level !== null && f.level <= level;
const smallSaber = upTo(4, isSaber);
const isDark = (f: Face): boolean => isMonster(f) && f.attribute === "DARK";
const isLight = (f: Face): boolean => isMonster(f) && f.attribute === "LIGHT";
const isBeast = (f: Face): boolean => isMonster(f) && f.race === "Beast";
const isZombie = (f: Face): boolean => isMonster(f) && f.race === "Zombie";
const isPlant = (f: Face): boolean => isMonster(f) && f.race === "Plant";

const everyone = (s: Scope): Id[] => [...field(s, s.you), ...field(s, other(s.you))];
const everything = (s: Scope): Id[] => [...everyone(s), ...field(s, s.you, "spell"), ...field(s, other(s.you), "spell")];
/** How many such face-up monsters you control. */
const count = (s: Scope, test: (f: Face) => boolean): number =>
  field(s, s.you).filter((id) => faceUp(s, id) && test(s.g.face(id))).length;

const theirCard = cardOnField((s, _, id) => !yours(s, id));
const fromYourGrave = (test: (f: Face) => boolean) =>
  inGrave((s, f, id) => yours(s, id) && id !== s.self && test(f) && canSummon(s, id));

const only = (by: "normal" | "effect" | "procedure" | "procedure first"): Ability => ({ kind: "only", by });

/** For targets in a graveyard. */
const summonsTarget = (pos?: "attack" | "defence"): Pick<Effect, "run" | "summons" | "takes"> => ({
  summons: true,
  takes: ["grave"],
  *run(c) { for (const id of target(c)) yield* summon(c, id, pos); },
});
const mills = (many: number): Ability => yourEnd({ takes: ["deck"], *run(c) { yield* mill(c, many); } });

/** Your fighting monster and the one it fights, before the damage is worked out. */
const fighters = (s: Scope, test: (f: Face) => boolean): { mine: Id; theirs: Id | null } | undefined => {
  const { battle } = s.g.table;
  if (!battle || battle.fought) return undefined;
  const { attacker, target: against } = battle;
  const [mine, theirs] = yours(s, attacker) ? [attacker, against] : [against, attacker];
  if (mine === null || !yours(s, mine) || !faceUp(s, mine) || !test(s.g.face(mine))) return undefined;
  if (theirs !== null && !s.g.thing(theirs)) return undefined;
  return { mine, theirs };
};
/** Sent from the hand in the damage step to give a fighting monster ATK. */
const helps = (
  test: (f: Face) => boolean, amount: (s: Scope, theirs: Id | null) => number, needsFoe: boolean,
): Ability => ({
  kind: "use",
  zones: ["hand"],
  effect: {
    speed: 2,
    during: ["damage"],
    if: (s) => {
      const pair = fighters(s, test);
      return pair !== undefined && (!needsFoe || (pair.theirs !== null && faceUp(s, pair.theirs)));
    },
    cost: sendThis,
    *run(c) {
      const pair = fighters(c, () => true);
      if (pair && (!needsFoe || pair.theirs !== null)) yield* gain(c, pair.mine, amount(c, pair.theirs));
    },
  },
});

/** How many cards were discarded to pay for what is being activated. */
const paid = (s: Scope): number =>
  s.g.table.recent.filter((e) => e.type === "move" && e.how === "discard" && whose(s, e.id) === s.you).length;

const isSwornSource = (s: Scope): boolean => {
  const { cause } = s.g.table;
  if (!cause || cause.player !== s.you) return false;
  const face = printed(s.g, cause.id);
  return isSworn(face) && face.name !== "Garoth, Lightsworn Warrior" && s.g.known(cause.id).zone === "monster";
};

export const playedMonsters = {
  // X-Saber
  "XX-Saber Faultroll": [
    only("procedure"),
    { kind: "procedure", if: (s) => count(s, isSaber) > 1 },
    { kind: "use", effect: { once: "card", targets: [fromYourGrave(smallSaber)], ...summonsTarget() } },
  ],
  "XX-Saber Darksoul": [{
    ...on("move", (s, e) => e.now === s.self && e.to === "grave" && onField(e.from) && whose(s, e.id) === s.you, {
      *run(c) {
        yield* until(c, "turn", on("phase",
          (s, e) => e.name === "end" && s.g.thing(s.self)?.zone === "grave" && inDeck(s, isSaber),
          { takes: ["deck"], *run(d) { yield* search(d, isSaber); } }, { optional: true }));
      },
    }, { zones: ["grave"] }),
    quiet: true,
  }],
  "X-Saber Airbellum": [robs],
  "XX-Saber Fulhelmknight": [
    on("attack", (s, e) => !yours(s, e.id), {
      cost: { can: (s) => !marks(s, s.self), *pay(s) { yield* mark(s, s.self); } },
      targets: [monster((s, _, id) => s.g.table.battle?.attacker === id)],
      *run(c) { if (target(c).length) yield* negateAttack(c); },
    }, { optional: true }),
    beats({ targets: [fromYourGrave(smallSaber)], ...summonsTarget() },
      (s, id) => s.g.known(id).state.pos === "defence"),
  ],
  "XX-Saber Boggart Knight": [
    summonedBy("normal", {
      if: (s) => s.g.zone("hand", s.you).some((id) => smallSaber(s.g.face(id)) && canSummon(s, id)),
      summons: true,
      *run(c) {
        const ready = c.g.zone("hand", c.you).filter((id) => smallSaber(c.g.face(id)) && canSummon(c, id));
        for (const id of yield* choose(c, "summon", ready)) yield* summon(c, id);
      },
    }),
    { kind: "synchro limit", ok: (s, made) => isSaber(printed(s.g, made)) },
  ],
  "XX-Saber Emmersblade": [
    beaten({ if: (s) => canSummonFromDeck(s, smallSaber), summons: true, takes: ["deck"], run: (c) => summonFromDeck(c, smallSaber) }),
  ],
  "X-Saber Pashuul": [
    forbid("destroy", (s, e) => e.id === s.self && e.battle === true),
    on("phase", (s, e) => e.name === "standby" && !yourTurn(s) && s.g.thing(s.self)!.state.pos === "defence", {
      *run(c) {
        const thing = c.g.thing(c.self);
        if (thing?.zone === "monster" && !thing.state.down && thing.state.pos === "defence") yield* burn(c, c.you, 1000);
      },
    }),
  ],
  "XX-Saber Hyunlei": [
    synchro(undefined, (_, f) => isSaber(f)),
    summonedBy("synchro", { targets: [{ ...spellOrTrap(), most: 3 }], ...destroysTargets }),
  ],
  "XX-Saber Gottoms": [
    synchro(undefined, (_, f) => f.attribute === "EARTH"),
    {
      kind: "use",
      effect: {
        if: (s) => s.g.zone("hand", other(s.you)).length > 0,
        cost: tribute((_, f) => isSaber(f)),
        *run(c) { yield* discardAtRandom(c, other(c.you)); },
      },
    },
  ],

  // Blackwing
  "Blackwing - Gale the Whirlwind": [
    { kind: "procedure", if: (s) => count(s, (f) => isWing(f) && f.name !== "Blackwing - Gale the Whirlwind") > 0 },
    {
      kind: "use",
      effect: {
        once: "card",
        targets: [monster((s, _, id) => !yours(s, id) && faceUp(s, id))],
        *run(c) {
          for (const id of target(c)) {
            // A value, not a loss: what raised its ATK earlier no longer matters when it ends.
            const { atk, def } = c.g.face(id);
            const half = { atk: Math.floor((atk ?? 0) / 2), def: Math.floor((def ?? 0) / 2) };
            const same = staysSame(c, id);
            yield* until(c, "game", change("adjust", (s, _, it) => same(s, it), () => half));
          }
        },
      },
    },
  ],
  "Blackwing - Shura the Blue Flame": [
    beats({
      if: (s) => canSummonFromDeck(s, (f) => isWing(f) && f.atk !== null && f.atk <= 1500),
      summons: true,
      takes: ["deck"],
      *run(c) {
        const weak = (f: Face) => isWing(f) && f.atk !== null && f.atk <= 1500;
        for (const id of yield* bringFromDeck(c, weak)) yield* silence(c, id);
      },
    }),
  ],
  "Blackwing - Sirocco the Dawn": [
    { kind: "no tributes", sets: true, if: (s) => !field(s, s.you).length && field(s, other(s.you)).length > 0 },
    {
      kind: "use",
      effect: {
        once: "card",
        if: (s) => s.g.table.phase === "main 1",
        targets: [monster((s, f, id) => yours(s, id) && faceUp(s, id) && isWing(f))],
        *run(c) {
          for (const id of target(c)) {
            const others = everyone(c).filter((o) => o !== id && faceUp(c, o) && isWing(c.g.face(o)));
            yield* gain(c, id, others.reduce((sum, o) => sum + (c.g.face(o).atk ?? 0), 0));
            for (const rule of cannotAttack((s, o) => yours(s, o) && o !== id)) yield* until(c, "turn", rule);
          }
        },
      },
    },
  ],
  "Blackwing - Blizzard the Far North": [
    only("normal"),
    summonedBy("normal", { targets: [fromYourGrave(upTo(4, isWing))], ...summonsTarget("defence") }),
  ],
  "Blackwing - Bora the Spear": [
    { kind: "procedure", if: (s) => count(s, (f) => isWing(f) && f.name !== "Blackwing - Bora the Spear") > 0 },
    { kind: "pierces" },
  ],
  "Blackwing - Kalut the Moon Shadow": [helps(isWing, () => 1400, false)],
  "Blackwing - Vayu the Emblem of Honor": [
    { kind: "synchro limit", ok: () => false },
    {
      kind: "use",
      zones: ["grave"],
      effect: {
        targets: [inGrave((s, f, id) => yours(s, id) && id !== s.self && isWing(f) && !f.kinds.includes("Tuner") &&
          wingsOfLevel(s, (levelOf(s, id) ?? -99) + 1).length > 0)],
        summons: true,
        takes: ["grave"],
        *run(c) {
          const [id] = target(c);
          if (id === undefined || !c.g.thing(c.self)) return;
          const level = (levelOf(c, id) ?? -99) + 1;
          if ((yield* banish(c, [c.self, id])).length < 2) return;
          for (const big of yield* choose(c, "summon", wingsOfLevel(c, level))) {
            const now = yield* summon(c, big);
            if (now !== undefined) yield* silence(c, now);
          }
        },
      },
    },
  ],

  // Lightsworn
  "Ryko, Lightsworn Hunter": [
    flip({
      takes: ["deck"],
      *run(c) {
        const there = everything(c);
        if (there.length && (yield* may(c, "destroy a card"))) yield* destroy(c, yield* choose(c, "destroy", there));
        yield* mill(c, 3);
      },
    }),
  ],
  "Lyla, Lightsworn Sorceress": [
    {
      kind: "use",
      effect: {
        if: (s) => s.g.thing(s.self)!.state.pos === "attack",
        targets: [spellOrTrap((s, _, id) => !yours(s, id))],
        ...dooms((c) => target(c)),
        *run(c) {
          const thing = c.g.thing(c.self);
          if (thing?.zone !== "monster" || thing.state.down || thing.state.pos !== "attack") return;
          yield* changePosition(c, [c.self]);
          yield* destroy(c, target(c));
          const same = staysSame(c, c.self);
          yield* until(c, "your next turn", forbid("turn over", (s, e) => same(s, e.id)));
        },
      },
    },
    mills(3),
  ],
  "Lumina, Lightsworn Summoner": [
    {
      kind: "use",
      effect: { once: "card", cost: discardOne, targets: [fromYourGrave(upTo(4, isSworn))], ...summonsTarget() },
    },
    mills(3),
  ],
  "Judgment Dragon": [
    only("procedure"),
    {
      kind: "procedure",
      if: (s) => new Set(grave(s, s.you).map((id) => s.g.face(id)).filter(isSworn).map((f) => f.name)).size > 3,
    },
    {
      kind: "use",
      effect: {
        if: (s) => everything(s).length > 1,
        cost: payLife(() => 1000),
        ...destroysAll((c) => everything(c).filter((id) => id !== c.self)),
      },
    },
    mills(4),
  ],
  "Wulf, Lightsworn Beast": [
    only("effect"),
    on("move", (s, e) => e.now === s.self && e.from === "deck" && e.to === "grave", {
      summons: true,
      takes: ["grave"],
      *run(c) { if (c.g.thing(c.self) && canSummon(c, c.self)) yield* summon(c, c.self); },
    }, { zones: ["grave"] }),
  ],
  "Celestia, Lightsworn Angel": [
    {
      ...tributeSummoned({ cost: payDeck(4), targets: [{ ...theirCard, most: 2 }], ...destroysTargets }, true),
      when: (s, e) => e.type === "move" && e.now === s.self && e.summon === "normal" &&
        s.g.table.recent.some((r) => r.type === "move" && r.how === "tribute" && isSworn(printed(s.g, r.id))),
    },
  ],
  "Garoth, Lightsworn Warrior": [{
    ...on("move", (s, e) => e.from === "deck" && e.to === "grave" && isSwornSource(s), {
      takes: ["deck"],
      *run(c) {
        if (c.g.thing(c.self)?.zone !== "monster" || !faceUp(c, c.self)) return;
        const gone = yield* mill(c, 2);
        yield* draw(c, gone.filter((id) => isSworn(printed(c.g, id))).length);
      },
    }),
    together: true,
  }],
  "Jain, Lightsworn Paladin": [
    then("damage step", (s, e) => e.id === s.self && e.target !== null, function* (c) {
      yield* until(c, "battle", change("adjust", (s, _, id) => id === s.self, (_, f) => plus(f, 300)));
    }),
    mills(2),
  ],

  // Others
  "Thunder King Rai-Oh": [
    forbid("move", (s, e) => e.to === "hand" && e.how !== "draw" && s.g.thing(e.id)?.zone === "deck"),
    {
      kind: "use",
      effect: {
        speed: 2,
        during: ["summon"],
        if: (s) => {
          const { attempt } = s.g.table;
          return tryingSpecial(s) && attempt!.player !== s.you && attempt!.ids.length === 1;
        },
        cost: giveUp,
        run: (c) => negateSummon(c),
      },
    },
  ],
  "Doomcaliber Knight": [
    only("normal"),
    {
      kind: "use",
      effect: {
        speed: 2,
        during: ["open", "damage", "calculation"],
        forced: true,
        if: (s) => monsterActivated(s) !== undefined,
        cost: tribute((s, _, id) => id === s.self),
        ...doomsLink((s) => (chosenBelow(s, monsterActivated(s)) ? monsterActivated(s) : undefined)),
        // Of two that answer one effect, only the one right after it negates anything.
        *run(c) {
          const below = monsterActivated(c);
          if (chosenBelow(c, below)) yield* negateAndDestroy(c, below);
        },
      },
    },
  ],
  "Fossil Dyna Pachycephalo": [
    ...noSpecials(() => true),
    flip(destroysAll((c) => everyone(c).filter((id) => specialSummoned(c, id)))),
  ],
  "Plaguespreader Zombie": [{
    kind: "use",
    zones: ["grave"],
    effect: {
      if: (s) => canSummon(s, s.self),
      cost: {
        can: (s) => s.g.zone("hand", s.you).length > 0,
        *pay(s) {
          for (const id of yield* choose(s, "to deck", s.g.zone("hand", s.you))) {
            yield* s.g.do({ type: "move", id, to: "deck", at: "top" });
          }
        },
      },
      summons: true,
      takes: ["grave"],
      *run(c) {
        const now = c.g.thing(c.self) ? yield* summon(c, c.self) : undefined;
        if (now === undefined) return;
        const same = staysSame(c, now);
        yield* until(c, "game", instead("move",
          (s, e) => same(s, e.id) && !onField(e.to) && !["banished", "material"].includes(e.to),
          function* (_, e) { return [{ ...e, to: "banished" }]; }));
      },
    },
  }],
  "Goyo Guardian": [
    synchro((_, f) => f.attribute === "EARTH"),
    beats({
      summons: true,
      takes: ["grave"],
      *run(c) {
        const id = c.event?.type === "move" ? c.event.now! : -1;
        if (c.g.thing(id) && canSummon(c, id, "defence")) yield* summon(c, id, "defence");
      },
    }, (s, _, now) => canSummon(s, now, "defence")),
  ],
  "Brionac, Dragon of the Ice Barrier": [
    synchro(),
    {
      kind: "use",
      effect: {
        once: "name",
        cost: {
          can: (s) => s.g.zone("hand", s.you).length > 0,
          *pay(s) {
            const theirs = field(s, other(s.you)).length + field(s, other(s.you), "spell").length;
            const hand = s.g.zone("hand", s.you);
            yield* discard(s, yield* choose(s, "discard", hand, 1, Math.min(hand.length, theirs)));
          },
        },
        targets: [{ ...theirCard, count: (s) => Math.max(1, paid(s)) }],
        run: (c) => toHand(c, target(c)),
      },
    },
  ],
  "Black Rose Dragon": [
    synchro(),
    summonedBy("synchro", destroysAll(everything)),
    {
      kind: "use",
      effect: {
        once: "card",
        cost: banishFromGrave(isPlant),
        targets: [monster((s, _, id) => !yours(s, id) && s.g.thing(id)!.state.pos === "defence")],
        *run(c) {
          for (const id of target(c)) {
            yield* changePosition(c, [id]);
            const { pos, down } = c.g.thing(id)?.state ?? {};
            if (pos !== "attack" || down) continue;
            const same = staysSame(c, id);
            yield* until(c, "turn", change("adjust", (s, _, it) => same(s, it), () => ({ atk: 0 })));
          }
        },
      },
    },
  ],
  "Ally of Justice Catastor": [
    synchro(),
    on("damage step", (s, e) => catastorsFoe(s, e.id, e.target) !== undefined, {
      ...dooms((c) => {
        const { attacker, target: against } = c.g.table.battle!;
        const foe = attacker === c.self ? against : attacker;
        return foe === null ? [] : [foe];
      }),
      *run(c) {
        const { attacker, target: against } = c.g.table.battle!;
        const foe = attacker === c.self ? against : attacker;
        if (foe !== null && c.g.thing(foe)) yield* destroy(c, [foe]);
      },
    }),
  ],
  "Colossal Fighter": [
    synchro(),
    change("adjust", (s, _, id) => id === s.self, (s, f) =>
      plus(f, 100 * [...grave(s, 0), ...grave(s, 1)].filter((id) => isWarrior(s.g.face(id))).length)),
    beaten({ targets: [inGrave((s, f, id) => isWarrior(f) && canSummon(s, id))], ...summonsTarget() }),
  ],
  "D.D. Crow": [{
    kind: "use",
    zones: ["hand"],
    effect: {
      speed: 2,
      cost: discardThisToGrave,
      takes: ["grave"],
      targets: [cardInGrave((s, _, id) => !yours(s, id))],
      *run(c) { yield* banish(c, target(c)); },
    },
  }],
  "Honest": [
    {
      kind: "use",
      effect: { if: mainPhase, run: (c) => toHand(c, [c.self].filter((id) => c.g.thing(id))) },
    },
    helps(isLight, (s, theirs) => (theirs === null ? 0 : s.g.face(theirs).atk ?? 0), true),
  ],
  "Dark Armed Dragon": [
    only("procedure"),
    { kind: "procedure", if: (s) => grave(s, s.you).filter((id) => isDark(s.g.face(id))).length === 3 },
    { kind: "use", effect: { cost: banishFromGrave(isDark), targets: [cardOnField()], ...destroysTargets } },
  ],
  "Chaos Sorcerer": [
    only("procedure first"),
    { kind: "procedure", if: () => true, cost: banishFromGrave(isLight, isDark) },
    {
      kind: "use",
      effect: {
        once: "card",
        cost: {
          can: (s) => s.g.thing(s.self)!.state.attacked?.turn !== s.g.table.turn,
          *pay(s) {
            const same = staysSame(s, s.self);
            for (const rule of cannotAttack((now, id) => same(now, id))) yield* until(s, "turn", rule);
          },
        },
        targets: [monster((s, _, id) => faceUp(s, id))],
        *run(c) { yield* banish(c, target(c)); },
      },
    },
  ],
  "Necro Gardna": [{
    kind: "use",
    zones: ["grave"],
    effect: {
      speed: 2,
      if: (s) => !yourTurn(s) && !["main 2", "end"].includes(s.g.table.phase),
      cost: banishThis,
      *run(c) {
        if (c.g.table.battle) return void (yield* negateAttack(c));
        const used = `${c.self} negated an attack`;
        yield* until(c, "turn", then("attack", (s, e) => !yours(s, e.id) && !s.g.table.spent.includes(used), function* (d) {
          yield* d.g.do({ type: "spend", what: used });
          yield* negateAttack(d);
        }));
      },
    },
  }],
  "Rescue Cat": [{
    kind: "use",
    effect: {
      once: "name",
      if: (s) => field(s, s.you).length < 5 && inDeckToSummon(s, upTo(3, isBeast)) > 1,
      cost: giveUp,
      summons: true,
      takes: ["deck"],
      *run(c) {
        if (field(c, c.you).length > 3 || inDeckToSummon(c, upTo(3, isBeast)) < 2) return;
        const two = yield* bringFromDeck(c, upTo(3, isBeast), 2);
        for (const id of two) yield* silence(c, id);
        const same = two.map((id) => ({ id, is: staysSame(c, id) }));
        yield* until(c, "turn", then("phase", (_, e) => e.name === "end",
          (d) => destroy(d, same.filter(({ id, is }) => is(d, id)).map(({ id }) => id))));
      },
    },
  }],
  "Dark Grepher": [
    { kind: "procedure", if: () => true, cost: discardA((f) => isDark(f) && f.level !== null && f.level > 4) },
    {
      kind: "use",
      effect: {
        once: "card",
        if: (s) => inDeck(s, isDark, ["grave"]),
        cost: discardA(isDark),
        takes: ["deck"],
        *run(c) { yield* search(c, isDark, ["grave"]); },
      },
    },
  ],
  "Super-Nimble Mega Hamster": [
    flip({
      if: (s) => canSummonFromDeck(s, upTo(3, isBeast)),
      summons: true,
      takes: ["deck"],
      *run(c) { yield* bringFromDeck(c, upTo(3, isBeast), 1, "defence", true); },
    }, true),
  ],
  "Goblin Zombie": [
    on("damage", (s, e) => e.source === s.self && e.battle === true && e.player !== s.you, {
      takes: ["deck"],
      *run(c) { yield* mill(c, 1, other(c.you)); },
    }),
    sentToGrave({ takes: ["deck"], *run(c) { yield* search(c, (f) => isZombie(f) && f.def !== null && f.def <= 1200); } }),
  ],
  "Mezuki": [{
    kind: "use",
    zones: ["grave"],
    effect: { cost: banishThis, targets: [fromYourGrave(isZombie)], ...summonsTarget() },
  }],
  "Card Trooper": [
    {
      kind: "use",
      effect: {
        once: "card",
        cost: {
          can: payDeck(1).can,
          *pay(s) {
            const most = Math.min(3, s.g.zone("deck", s.you).length);
            const many = yield* pickNumber(s, most);
            yield* mill(s, many);
            yield* mark(s, s.self, many - marks(s, s.self));
          },
        },
        *run(c) {
          if (c.g.thing(c.self) && faceUp(c, c.self)) yield* gain(c, c.self, 500 * marks(c, c.self));
        },
      },
    },
    on("move", (s, e) => e.now === s.self && e.how === "destroy" && e.to === "grave" && onField(e.from) &&
      whose(s, e.id) === s.you, { takes: ["deck"], run: (c) => draw(c) }, { zones: ["grave"] }),
  ],
  "Debris Dragon": [
    summonedBy("normal", {
      targets: [fromYourGrave((f) => f.atk !== null && f.atk <= 500)],
      summons: true,
      takes: ["grave"],
      *run(c) {
        for (const id of target(c)) {
          const now = yield* summon(c, id, "attack");
          if (now !== undefined) yield* silence(c, now);
        }
      },
    }),
    {
      kind: "synchro limit",
      ok: (s, made, set) => printed(s.g, made).race === "Dragon" && set.every((id) => id === s.self || levelOf(s, id) !== 4),
    },
  ],
  "Lonefire Blossom": [{
    kind: "use",
    effect: {
      once: "card",
      if: (s) => inDeck(s, isPlant, ["grave"]),
      cost: tribute((s, f, id) => faceUp(s, id) && isPlant(f)),
      summons: true,
      takes: ["deck"],
      run: (c) => summonFromDeck(c, isPlant),
    },
  }],
  "Tytannial, Princess of Camellias": [{
    kind: "use",
    effect: {
      speed: 2,
      during: ["open", "damage", "calculation"],
      if: (s) => targeted(s, (id) => onField(s.g.thing(id)?.zone)) !== undefined,
      cost: tribute((s, f, id) => faceUp(s, id) && isPlant(f)),
      ...doomsLink(targeted),
      run: (c) => negateAndDestroy(c, targeted(c)!),
    },
  }],
} satisfies Record<string, Program>;

/** The Blackwing Synchro Monsters of this level that you could summon by an effect. */
function wingsOfLevel(s: Scope, level: number): Id[] {
  return s.g.zone("extra", s.you).filter((id) => {
    const face = s.g.face(id);
    return isWing(face) && face.kinds.includes("Synchro") && face.level === level && canSummon(s, id);
  });
}

function isWarrior(f: Face): boolean {
  return isMonster(f) && f.race === "Warrior";
}

/** The face-up monster Ally of Justice Catastor is fighting, if it is not DARK. */
function catastorsFoe(s: Scope, attacker: Id, against: Id | null): Id | undefined {
  const foe = attacker === s.self ? against : against === s.self ? attacker : null;
  return foe !== null && s.g.thing(foe) && faceUp(s, foe) && s.g.face(foe).attribute !== "DARK" ? foe : undefined;
}
