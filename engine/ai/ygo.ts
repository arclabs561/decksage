// Yu-Gi-Oh! for computer players: dealing a duel, and what in it is hidden.

import { readFileSync } from "node:fs";
import { newGame, observe, playGame } from "../ygo/game.ts";
import type { Outcome } from "../ygo/game.ts";
import { join } from "../ygo/library.ts";
import type { Row } from "../ygo/library.ts";
import { isMonster, printed } from "../ygo/rules.ts";
import type { Library } from "../ygo/rules.ts";
import type { Game, Id, Player, Setup } from "../ygo/types.ts";
import { other } from "../ygo/types.ts";
import { dealt, labeller, withCopies } from "./copies.ts";
import type { Dealt, Hidden } from "./copies.ts";

export function loadLibrary(path = process.env["DECKSAGE_YGO_FACTS"]): Library {
  if (!path) throw new Error("set DECKSAGE_YGO_FACTS to the card database's yugioh_facts.json");
  return join(JSON.parse(readFileSync(path, "utf8")) as Row[]).library;
}

export type Duel = Dealt<Game, Outcome>;

/** With `forgetful`, players do not remember the hidden cards they have seen, for measuring what that is worth. */
export function deal(library: Library, decks: readonly [Setup, Setup], seed: number, forgetful = false): Duel {
  const label = labeller();
  const match = {
    library: withCopies(library), seed,
    decks: decks.map((d) => ({ main: label(d.main), extra: label(d.extra) })) as unknown as [Setup, Setup],
  };
  return dealt({
    newGame: () => newGame(match),
    play: (g) => playGame(g, match),
    view: observe,
    hidden: (g, viewer) => hidden(library, g, viewer, forgetful),
  });
}

/**
 * What `viewer` cannot see: the other player's hand, deck and face-down cards,
 * and the order of their own deck. The other deck list is taken to be known.
 * Cards of theirs that were seen before they were hidden are remembered.
 */
function hidden(library: Library, g: Game, viewer: Player, forgetful: boolean): Hidden[] {
  const foe = other(viewer);
  const down = (zone: "monster" | "spell") =>
    g.all(zone).filter((id) => g.thing(id)!.state.down && g.thing(id)!.owner === foe);
  const monsters = down("monster"), spells = down("spell");
  // A face-down card stays the sort of card that could be there.
  const sorts = new Map<Id, boolean>([...monsters, ...spells].map((id) => [id, isMonster(printed(g, id))]));
  const known = forgetful ? [] : g.table.shown.filter((s) => s.player === foe).map(({ name, id, at }) => ({
    name,
    among: id !== undefined ? [id]
      : [...g.zone("hand", foe), ...[...monsters, ...spells].filter((d) => g.thing(d)!.since > at)],
  })).sort((a, b) => a.among.length - b.among.length);
  return [
    {
      known,
      places: [...monsters, ...spells, ...g.zone("hand", foe), ...g.zone("deck", foe)],
      fits: (id, name) => !sorts.has(id) || isMonster(library.get(name)!.facts) === sorts.get(id),
    },
    { places: [...g.zone("deck", viewer)] },
  ];
}
