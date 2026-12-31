// Ten more cards drawn at random, in the order they were drawn.

import {
  beforeDamage, byEffect, called, canSummon, change, choose, defending, equipThis, faceUp, field,
  forbid, grave, inDeck, inGrave, instead, isMonster, linkWith, may, monster, named, nextTo, on, once, onceKey,
  other, outsideDamage, pendulum, pointedPlaces, printed, sameColumn, search, shift, shuffleDeck,
  specialSummoned, spellRoom, stays, summon, summoned, summoner, target, theirDoing, toHand, until, wasField, whileEquipped, whose, yours,
} from "../effects.ts";
import type { Effect, Face, Id, Program, Scope } from "../effects.ts";

const isTemple = (f: Face): boolean => f.name === "Temple of the Kings";
const hasTemple = (s: Scope): boolean =>
  field(s, s.you, "spell").some((id) => faceUp(s, id) && isTemple(s.g.face(id)));
const forTemple = (f: Face): boolean =>
  isTemple(f) || (!isMonster(f) && !!f.mentions?.includes("Temple of the Kings"));

/** Your "Harpie" monsters among cards that are about to be destroyed. */
const harpies = (s: Scope, { ids, battle }: { ids: readonly Id[]; battle?: boolean }): Id[] =>
  ids.filter((id) => yours(s, id) && isMonster(s.g.face(id)) && named(s.g.face(id), "Harpie") &&
    s.g.allows({ type: "destroy", id, ...(battle ? { battle } : {}) }));
/** Your spells and traps that can be destroyed to save them. */
const spare = (s: Scope, ids: readonly Id[]): Id[] =>
  field(s, s.you, "spell").filter((id) => !ids.includes(id) && s.g.allows({ type: "destroy", id }));

const isDark = (f: Face): boolean => f.attribute === "DARK";

const isEarthWarrior = (f: Face): boolean => f.attribute === "EARTH" && f.race === "Warrior";
const isWeakDark = (f: Face): boolean => isMonster(f) && isDark(f) && f.def !== null && f.def <= 1500;
/** The Level 7 ones you could summon from your hand or graveyard. */
const knights = (s: Scope): Id[] => [...s.g.zone("hand", s.you), ...grave(s, s.you)]
  .filter((id) => isEarthWarrior(s.g.face(id)) && s.g.face(id).level === 7 && canSummon(s, id));

const isVaylantz = (f: Face): boolean => isMonster(f) && named(f, "Vaylantz");
/** What the Baron does when it has moved, by its own effect, another's, or a change of control. */
const unhinge: Effect = {
  once: "name",
  targets: [pendulum((s, _, id) => nextTo(s, id).length > 0)],
  *run(c) {
    for (const id of target(c)) yield* shift(c, id, ["Spell", "Continuous"]);
  },
};

const isOtherSalamangreat = (f: Face): boolean =>
  named(f, "Salamangreat") && f.name !== "Salamangreat Gazelle";

const isToken = (f: Face): boolean => f.kinds.includes("Token");
const isEvilEye = (f: Face): boolean => isMonster(f) && named(f, "Evil Eye");
const hasSelene = (s: Scope): boolean =>
  field(s, s.you, "spell").some((id) => faceUp(s, id) && s.g.face(id).name === "Evil Eye of Selene");

/** One of each monster your deck has three of. */
const threes = (s: Scope): Id[] => {
  const all = s.g.zone("deck", s.you).filter((id) => isMonster(s.g.face(id)));
  const same = (id: Id) => all.filter((other) => s.g.face(other).name === s.g.face(id).name);
  return all.filter((id) => same(id).length > 2 && same(id)[0] === id);
};

export const drawn2 = {
  "The Man with the Mark": [
    summoned({
      once: "name",
      takes: ["deck"],
      if: (s) => inDeck(s, forTemple, ["hand", "grave"]),
      *run(c) {
        yield* search(c, forTemple, ["hand", "grave"]);
      },
    }),
    forbid("destroy", (s, e) => (e.battle || byEffect(s, e)) && hasTemple(s) &&
      (e.id === s.self || (yours(s, e.id) && isMonster(s.g.face(e.id)) && named(s.g.face(e.id), "Apophis")))),
    forbid("destroy", (s, e) => byEffect(s, e) && yours(s, e.id) && isTemple(s.g.face(e.id))),
  ],

  "Sari of the Silverwing Axe": [
    {
      kind: "use",
      zones: ["hand", "monster"],
      effect: {
        once: "name",
        speed: 2,
        during: ["open", "damage"],
        if: (s) => spellRoom(s) && beforeDamage(s),
        targets: [monster((s, _, id) => faceUp(s, id) && id !== s.self)],
        *run(c) { yield* equipThis(c, target(c)[0]); },
      },
    },
    ...whileEquipped((_, f) => ({ atk: (f.atk ?? 0) + 100, def: (f.def ?? 0) + 100 })),
  ],

  "Harpie Conductor": [
    linkWith(2, (_, f) => f.attribute === "WIND"),
    called("Harpie Lady"),
    instead("destroy all",
      (s, e) => (e.battle || byEffect(s, e)) && harpies(s, e).length > 0 && spare(s, e.ids).length > 0 &&
        !s.g.table.spent.includes(onceKey(s, "save")),
      function* (s, e) {
        if (!(yield* may(s, "save your Harpie monsters"))) return [e];
        const saved = harpies(s, e);
        const [id] = yield* choose(s, "destroy", spare(s, e.ids));
        return [
          { type: "spend", what: onceKey(s, "save") },
          { type: "destroy", id: id! },
          { ...e, ids: e.ids.filter((i) => !saved.includes(i)) },
        ];
      }),
    on("move",
      (s, e) => e.id !== s.self && s.g.thing(s.self) !== undefined && e.from === "monster" && e.to === "hand" &&
        whose(s, e.id) === s.you && s.g.known(e.id).owner === s.you && named(s.g.face(e.id), "Harpie"),
      {
        once: "name",
        if: outsideDamage,
        targets: [monster((s, _, id) => !yours(s, id) && specialSummoned(s, id))],
        run: (c) => toHand(c, target(c)),
      },
      { optional: true }),
  ],

  "Puppet Queen": [
    on("move",
      (s, e) => e.from === "deck" && e.to === "hand" && e.how !== "draw" && whose(s, e.now!) !== s.you &&
        isMonster(printed(s.g, e.now!)),
      {
        if: (s) => outsideDamage(s) && canSummon(s, s.self),
        summons: true,
        *run(c) {
          yield* summon(c, c.self);
        },
      },
      { optional: true, zones: ["hand"] }),
    summoned({
      once: "name",
      if: (s) => knights(s).length > 0,
      takes: ["grave"],
      summons: true,
      *run(c) {
        const [id] = yield* choose(c, "summon", knights(c));
        const now = id === undefined ? undefined : yield* summon(c, id);
        if (now === undefined || c.g.face(now).name !== "Puppet King") return;
        const all = field(c, c.you).filter((m) => isEarthWarrior(c.g.face(m)));
        yield* until(c, "next turn",
          change("adjust", (_, __, m) => all.includes(m), (_, f) => ({ atk: (f.atk ?? 0) + 1000 })));
      },
    }),
  ],

  "Dharc the Dark Charmer, Gloomy": [
    linkWith(2, undefined, (s, set) => set.some((id) => isDark(s.g.face(id)))),
    {
      kind: "use",
      effect: {
        once: "name",
        if: (s) => pointedPlaces(s).length > 0,
        targets: [inGrave((s, f, id) => isDark(f) && !yours(s, id) && canSummon(s, id))],
        summons: true,
        takes: ["grave"],
        *run(c) {
          const free = c.g.thing(c.self) ? pointedPlaces(c) : [];
          if (!free.length) return;
          for (const id of target(c)) yield* summon(c, id, undefined, c.you, "special", free);
        },
      },
    },
    on("move",
      (s, e) => e.now === s.self && e.how === "destroy" && e.from === "monster" &&
        s.g.known(e.id).state.came?.how === "link" &&
        (e.battle === true || (theirDoing(s, e) && whose(s, e.id) === s.g.known(e.id).owner)),
      {
        once: "name",
        if: (s) => inDeck(s, isWeakDark),
        takes: ["deck"],
        *run(c) {
          yield* search(c, isWeakDark);
        },
      },
      { optional: true, zones: ["grave", "banished"] }),
  ],

  "Evil Eye Domain - Pareidolia": stays(
    {
      once: "activation",
      takes: ["deck"],
      *run(c) {
        if (inDeck(c, isEvilEye) && (yield* may(c, "add a monster"))) yield* search(c, isEvilEye);
      },
    },
    on("moment", (s, e) => defending(s, e, (_, f) => isEvilEye(f)) && hasSelene(s), {
      once: "card",
      run: (c) => until(c, "battle", instead("damage", (s, e) => !!e.battle && e.player === s.you,
        function* (s, e) {
          return [e, { ...e, player: other(s.you) }];
        })),
    }, { optional: true }),
    on("move", (s, e) => e.now === s.self && e.how === "destroy" && wasField(s, e) && byEffect(s, e), {
      targets: [inGrave((s, f, id) => yours(s, id) && isEvilEye(f))],
      takes: ["grave"],
      run: (c) => toHand(c, target(c)),
    }, { optional: true, zones: ["grave", "banished"] }),
  ),

  "Subsurface Stage Divers": once({
    once: "activation",
    takes: ["deck"],
    if: (s) => {
      const mine = field(s, s.you);
      const names = new Set(mine.map((id) => s.g.face(id).name));
      return mine.length === 3 && names.size === 1 && mine.every((id) => faceUp(s, id) && !isToken(s.g.face(id))) &&
        threes(s).length > 0;
    },
    *run(c) {
      const [one] = yield* choose(c, "add to hand", threes(c));
      if (one === undefined) return;
      const { name } = c.g.face(one);
      const same = (s: Scope, id: Id) => s.g.face(id).name === name;
      yield* toHand(c, c.g.zone("deck", c.you).filter((id) => same(c, id)).slice(0, 3));
      yield* shuffleDeck(c);
      yield* until(c, "turn", forbid("attempt", (s, e) => e.player === s.you && e.how !== "flip" && same(s, e.id)));
      yield* until(c, "turn", forbid("summon", (s, e) => summoner(e) === s.you && same(s, e.id)));
      yield* until(c, "turn", forbid("activate", (s, e) =>
        e.player === s.you && !e.card && isMonster(s.g.face(e.id)) && same(s, e.id)));
    },
  }),

  "Vaylantz Buster Baron": [
    {
      kind: "use", zones: ["scale"],
      effect: {
        once: "name",
        if: (s) => sameColumn(s).length > 0 && canSummon(s, s.self),
        summons: true,
        *run(c) {
          if (sameColumn(c).length) yield* summon(c, c.self, undefined, c.you, "special", sameColumn(c));
          yield* until(c, "turn", forbid("summon", (s, e) =>
            summoner(e) === s.you && !["normal", "set"].includes(e.how) &&
            s.g.thing(e.id)?.zone !== "extra" && !isVaylantz(printed(s.g, e.id))));
        },
      },
    },
    {
      kind: "use",
      effect: {
        once: "name",
        if: (s) => specialSummoned(s, s.self),
        targets: [monster((s, f, id) =>
          id !== s.self && yours(s, id) && isVaylantz(f) && nextTo(s, id).length > 0)],
        *run(c) {
          for (const id of target(c)) yield* shift(c, id);
        },
      },
    },
    on("shift", (s, e) => e.id === s.self, unhinge, { optional: true }),
    on("control", (s, e) => e.id === s.self, unhinge, { optional: true }),
  ],

  "Salamangreat Gazelle": [
    on("move", (s, e) => e.to === "grave" && s.g.known(e.now!).owner === s.you &&
      isMonster(printed(s.g, e.now!)) && isOtherSalamangreat(s.g.face(e.now!)), {
      once: "name",
      if: (s) => outsideDamage(s) && canSummon(s, s.self),
      summons: true,
      *run(c) {
        yield* summon(c, c.self);
      },
    }, { optional: true, zones: ["hand"] }),
    summoned({
      once: "name",
      if: (s) => inDeck(s, isOtherSalamangreat, ["grave"]),
      takes: ["deck"],
      *run(c) {
        yield* search(c, isOtherSalamangreat, ["grave"]);
      },
    }),
  ],

  "Cannonball Spear Shellfish": [{
    kind: "unaffected",
    by: (s, { kinds }) => kinds.includes("Spell") &&
      s.g.all("spell").some((id) => !s.g.thing(id)!.state.down && printed(s.g, id).name === "Umi"),
  }],
} satisfies Record<string, Program>;
