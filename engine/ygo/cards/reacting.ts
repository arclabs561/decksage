// Cards that answer what an effect is about to do, and cards that make tokens.

import {
  activated, answered, burn, canMakeTokens, canSummon, choose, doomsLink, field, forbid, isMonster, makeTokens, mark, marks,
  may, negateAndDestroy, negateEffect, negateSummon, on, once, other, payLife, printed, stays, summon, summoner, synchro, then,
  token, tribute, tryingSpecial, tryingToSummon, until, whose, wouldDestroy, wouldSummon, yours,
} from "../effects.ts";
import type { Effect, Id, Play, Program, Scope } from "../effects.ts";

const isMonsterThere = (s: Scope) => (id: Id): boolean => s.g.thing(id)?.zone === "monster";

/** The link this card answers, if it Special Summons and is a card being activated or a monster's effect. */
const summoningCard = (s: Scope): Id | undefined => {
  const below = wouldSummon(s);
  return below !== undefined && below === activated(s) ? below : undefined;
};

/** Whether Stardust Dragon used its first effect this turn, and has been in the graveyard since. */
const canReturn = (s: Scope): boolean =>
  marks(s, s.self) > 0 && s.g.thing(s.self)?.state.arrived === s.g.table.turn;

const oppress: Effect = {
  speed: 2,
  during: ["open", "summon"],
  if: (s) => tryingSpecial(s) || wouldSummon(s) !== undefined,
  cost: payLife(() => 800),
  ...doomsLink(wouldSummon, true),
  *run(c) {
    const below = wouldSummon(c);
    if (below !== undefined) yield* negateEffect(c, below);
    else yield* negateSummon(c);
  },
};

const FLUFF = token("Fluff Token", "WIND", "Plant", 1);
const SHEEP = token("Sheep Token", "EARTH", "Beast", 1);

/** Has these tokens not count as tributes for a Tribute Summon or Set. */
function* notForTribute(s: Scope, ids: readonly Id[], end: "turn" | "game"): Play {
  yield* until(s, end, forbid("move", (_, e) => e.forSummon === true && ids.includes(e.id)));
}

/**
 * Keeps you from summoning anything else this turn, from when this is activated. That
 * is lifted if the activation is negated, but not if only the effect is.
 */
function* onlyThese(s: Scope): Play {
  const lifted = `${s.self} was negated`;
  const applies = (now: Scope) => !now.g.table.spent.includes(lifted) && now.g.table.cause?.id !== now.self;
  yield* until(s, "turn", then("negate", (now, e) => !e.effect && now.g.known(e.link).state.item!.source === now.self,
    function* (c) { yield* c.g.do({ type: "spend", what: lifted }); }));
  yield* until(s, "turn", forbid("attempt", (now, e) => e.player === now.you && e.how !== "set" && applies(now)));
  yield* until(s, "turn", forbid("summon", (now, e) => summoner(e) === now.you && e.how !== "set" && applies(now)));
}

const isBare = (s: Scope): boolean => !field(s, s.you).length && !field(s, s.you, "spell").length;

export const reacting = {
  "Stardust Dragon": [
    synchro(),
    {
      kind: "use",
      effect: {
        speed: 2,
        during: ["open", "damage", "calculation"],
        if: (s) => wouldDestroy(s) > 0,
        cost: {
          can: tribute((s, _, id) => id === s.self).can,
          // The mark says which card in the graveyard paid for this.
          *pay(s) {
            const gone = yield* s.g.do({ type: "move", id: s.self, to: "grave", how: "tribute" });
            for (const e of gone) if (e.type === "move" && e.now !== undefined) yield* mark(s, e.now);
          },
        },
        ...doomsLink(answered),
        *run(c) {
          yield* negateAndDestroy(c, answered(c)!);
          for (const self of c.g.all("grave").filter((id) => marks(c, id) > 0)) yield* mark({ ...c, self }, self);
        },
      },
    },
    {
      ...on("phase", () => true, {
        summons: true,
        takes: ["grave"],
        if: (s) => canSummon(s, s.self),
        *run(c) { if (c.g.thing(c.self) && canSummon(c, c.self)) yield* summon(c, c.self); },
      }, { optional: true, zones: ["grave"] }),
      // It can also have been tributed during the End Phase itself.
      when: (s, e) => canReturn(s) && (e.type === "phase" ? e.name === "end"
        : e.type === "mark" && e.id === s.self && e.by === s.self && s.g.table.phase === "end"),
    },
  ],

  "Starlight Road": once({
    if: (s) => wouldDestroy(s, (id) => yours(s, id)) > 1,
    summons: true,
    ...doomsLink(answered, true),
    *run(c) {
      if (!(yield* negateEffect(c, answered(c)!))) return;
      const ready = c.g.zone("extra", c.you).filter((id) => c.g.face(id).name === "Stardust Dragon" && canSummon(c, id));
      if (!ready.length || !(yield* may(c, "summon Stardust Dragon"))) return;
      for (const id of yield* choose(c, "summon", ready)) yield* summon(c, id);
    },
  }),

  "My Body as a Shield": once({
    during: ["open", "damage", "calculation"],
    if: (s) => {
      const link = activated(s);
      return link !== undefined && s.g.thing(link)!.controller !== s.you && wouldDestroy(s, isMonsterThere(s)) > 0;
    },
    cost: payLife(() => 1500),
    ...doomsLink(activated),
    run: (c) => negateAndDestroy(c, activated(c)!),
  }),

  "Solemn Warning": once({
    during: ["open", "summon", "calculation"],
    if: (s) => tryingToSummon(s) || summoningCard(s) !== undefined,
    cost: payLife(() => 2000),
    ...doomsLink(summoningCard),
    *run(c) {
      const below = summoningCard(c);
      if (below !== undefined) yield* negateAndDestroy(c, below);
      else yield* negateSummon(c);
    },
  }),

  // It can be turned face-up to negate a summon at once, but otherwise has to be there already.
  "Royal Oppression": stays(
    {
      during: ["open", "summon"],
      if: (s) => !tryingToSummon(s) || tryingSpecial(s),
      cost: {
        can: (s) => !tryingSpecial(s) || oppress.cost!.can(s),
        *pay(s) { if (tryingSpecial(s)) yield* oppress.cost!.pay(s); },
      },
      *run(c) {
        // Paid for only if it was the first answer to the summon.
        const first = c.g.known(c.g.all("chain")[0]!).state.item!.source === c.self;
        if (first && c.g.table.attempt) yield* negateSummon(c);
      },
    },
    { kind: "use", either: true, effect: oppress },
  ),

  "Gorz the Emissary of Darkness": [
    on("damage", (s, e) => e.player === s.you && whose(s, e.source) !== s.you && isBare(s), {
      summons: true,
      if: (s) => isBare(s) && canSummon(s, s.self),
      *run(c) {
        if (!c.g.thing(c.self) || !isBare(c) || c.event?.type !== "damage") return;
        const now = yield* summon(c, c.self);
        // The mark tells its next effect how much damage there was, below zero for an effect's.
        if (now !== undefined) yield* mark({ ...c, self: now }, now, c.event.battle ? c.event.amount : -c.event.amount);
      },
    }, { optional: true, zones: ["hand"] }),
    on("mark", (s, e) => e.id === s.self && e.by === s.self && e.change > 0, {
      summons: true,
      *run(c) {
        const amount = c.event?.type === "mark" ? c.event.change : 0;
        yield* makeTokens(c, token("Emissary of Darkness Token", "LIGHT", "Fairy", 7, amount, amount), 1);
      },
    }),
    on("mark", (s, e) => e.id === s.self && e.by === s.self && e.change < 0, {
      *run(c) { yield* burn(c, other(c.you), c.event?.type === "mark" ? -c.event.change : 0); },
    }),
  ],

  "Dandylion": [
    on("move", (s, e) => e.now === s.self && e.to === "grave", {
      summons: true,
      *run(c) { yield* notForTribute(c, yield* makeTokens(c, FLUFF, 2, "defence"), "turn"); },
    }, { zones: ["grave"] }),
  ],

  "Scapegoat": once({
    if: (s) => canMakeTokens(s, 4) && ![s.g.table.tried[s.you], s.g.table.specials[s.you]].includes(s.g.table.turn),
    cost: { can: () => true, pay: onlyThese },
    summons: true,
    *run(c) { yield* notForTribute(c, yield* makeTokens(c, SHEEP, 4, "defence"), "game"); },
  }),

  "Cold Wave": once({
    if: (s) => s.g.table.phase === "main 1" && s.g.table.fresh,
    *run(c) {
      yield* until(c, "next turn", forbid("activate", (s, e) => e.card || !isMonster(printed(s.g, e.id))));
      yield* until(c, "next turn", forbid("move", (_, e) => e.to === "spell" && e.state?.down === true));
    },
  }),
} satisfies Record<string, Program>;
