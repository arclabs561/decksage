// What a player who pays attention knows about the other one's hidden cards: those that were seen on their way to
// the hand, and monsters that were face-up before they were turned face-down. It is worked out only from what both
// players saw. So where a card with the same name turns up, it is taken to be the one that was seen, since nobody
// at the table could tell.

import type { Game, Id, Player, Table, Zone } from "./types.ts";

export interface Shown {
  /** Who has it. */
  readonly player: Player;
  readonly name: string;
  /** Which face-down card it is. Without this it is in the hand, or was set after `at`. */
  readonly id?: Id;
  readonly at: number;
}

interface Before {
  readonly id: Id;
  readonly name: string;
  readonly zone: Zone;
  readonly player: Player;
  readonly since: number;
  readonly hidden: boolean;
}

const field = (zone: string): boolean => zone === "monster" || zone === "spell";

/** A card as it is now, for when it has changed. */
export function before(g: Game, id: Id, name: string): Before {
  const { zone, state, controller, since } = g.thing(id)!;
  return {
    id, name, zone: zone as Zone, player: controller, since,
    hidden: zone === "hand" || (field(zone) && !!state.down),
  };
}

/** What is still known once a card has gone somewhere, been turned over, or changed hands. */
export function after(g: Game, was: Before, now: Id | undefined, drawn: boolean): Table["shown"] {
  const { shown } = g.table;
  const thing = now === undefined ? undefined : g.thing(now);
  const hidden = !!thing && (thing.zone === "hand" || (field(thing.zone) && !!thing.state.down));
  const exact = shown.find((s) => s.id === was.id);
  if (!was.hidden) {
    // Seen, and now not. From the deck, only if it was looked for and not drawn.
    if (!hidden || drawn || (was.zone === "deck" && thing!.zone !== "hand")) return shown;
    return [...shown, { player: thing!.controller, name: was.name, at: thing!.since, ...(thing!.zone === "hand" ? {} : { id: thing!.id }) }];
  }
  if (exact) {
    const rest = shown.filter((s) => s !== exact);
    if (!hidden) return rest;
    return [...rest, { player: thing!.controller, name: was.name, at: thing!.since, ...(thing!.zone === "hand" ? {} : { id: thing!.id }) }];
  }
  /** Whether this could have been the card that was seen, for all the other player knows. */
  const could = (s: Shown) => s.player === was.player && s.id === undefined && (was.zone === "hand" || was.since > s.at);
  if (hidden && thing!.controller === was.player) return shown;
  // Gone unseen to the deck or the other player: it might have been any of them.
  if (hidden || thing?.zone === "deck") return shown.filter((s) => !could(s));
  const found = shown.find((s) => could(s) && s.name === was.name);
  return found ? shown.filter((s) => s !== found) : shown;
}
