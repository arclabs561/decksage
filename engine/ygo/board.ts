// Where cards are on the board: numbered places, which are free, and what Link Monsters point at.

import type { Face, Game, Id, Player } from "./types.ts";

/** Places 0 to 4 are a player's own, from their left. Monsters can also be in 5 and 6, above 1 and 3. */
const OWN = [0, 1, 2, 3, 4];
const SHARED = [5, 6];
/** The place of a Field Spell, apart from the other spells and traps. */
export const FIELD = 5;

/** The Pendulum Zones are the outer places for spells and traps. */
const SCALES = [0, 4];

/** Column and row as the first player sees them. The players share the middle row. */
const spot = (player: Player, place: number): string => {
  const column = place < 5 ? place : place === 5 ? 1 : 3;
  const row = place < 5 ? 0 : 1;
  return player === 0 ? `${column},${row}` : `${4 - column},${2 - row}`;
};

/** The column of a spell or trap, as the first player sees it. A Field Spell is in none. */
export const column = (g: Game, id: Id): number | undefined => {
  const thing = g.thing(id);
  if (thing?.zone !== "spell" || thing.state.place === undefined || thing.state.place === FIELD) return undefined;
  return thing.controller === 0 ? thing.state.place : 4 - thing.state.place;
};

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  "Top-Left": [-1, 1], Top: [0, 1], "Top-Right": [1, 1],
  Left: [-1, 0], Right: [1, 0],
  "Bottom-Left": [-1, -1], Bottom: [0, -1], "Bottom-Right": [1, -1],
};

export const isLink = (f: Face): boolean => f.kinds.includes("Link");

const isField = (g: Game, id: Id): boolean =>
  g.rulebook.base({ ...g.known(id), state: {} }).kinds.includes("Field");

/** The spots a monster points at. */
function pointed(g: Game, id: Id): string[] {
  const { controller, state } = g.thing(id)!;
  const [column, row] = spot(controller, state.place!).split(",").map(Number) as [number, number];
  const way = controller === 0 ? 1 : -1;
  return (g.face(id).arrows ?? []).map((arrow) => {
    const [across, up] = ARROWS[arrow]!;
    return `${column + way * across},${row + way * up}`;
  });
}

/** This player's own places that this monster points at. */
export const pointsAt = (g: Game, id: Id, player: Player): number[] => {
  const there = pointed(g, id);
  return OWN.filter((place) => there.includes(spot(player, place)));
};

/** Whether nothing is in this place. */
export const isFree = (g: Game, player: Player, zone: "monster" | "spell", place: number): boolean =>
  !g.all(zone).some((id) => {
    const { controller, state } = g.thing(id)!;
    return zone === "monster"
      ? spot(controller, state.place!) === spot(player, place)
      : controller === player && state.place === place;
  });

/** The places next to this card that are free. */
export const beside = (g: Game, id: Id): number[] => {
  const { zone, controller, state } = g.thing(id)!;
  return OWN.filter((place) => Math.abs(place - state.place!) === 1 && state.place! < 5 &&
    isFree(g, controller, zone as "monster" | "spell", place));
};

export const freeScales = (g: Game, player: Player): number[] =>
  SCALES.filter((place) => isFree(g, player, "spell", place));

/** Where a card could go now, or could once the cards in `gone` have left. */
export function places(
  g: Game, player: Player, zone: "monster" | "spell", id?: Id, gone: readonly Id[] = [],
): number[] {
  const there = g.all(zone).filter((i) => !gone.includes(i)).map((i) => g.thing(i)!);
  if (zone === "spell") {
    // A new Field Spell takes the place of the old one.
    if (id !== undefined && isField(g, id)) return [FIELD];
    return OWN.filter((place) => !there.some((t) => t.controller === player && t.state.place === place));
  }
  const taken = new Set(there.map((t) => spot(t.controller, t.state.place!)));
  const free = (place: number) => !taken.has(spot(player, place));
  const own = OWN.filter(free);
  if (id === undefined || g.thing(id)?.zone !== "extra") return own;
  const hasShared = there.some((t) => t.controller === player && t.state.place! > 4);
  const shared = hasShared ? [] : SHARED.filter(free);
  // A face-up card here is a Pendulum Monster that has been on the field before.
  if (!isLink(g.face(id)) && !g.thing(id)!.state.up) return [...own, ...shared];
  const open = new Set(there.flatMap((t) => pointed(g, t.id)));
  return [...own.filter((place) => open.has(spot(player, place))), ...shared];
}
