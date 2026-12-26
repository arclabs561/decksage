// The words Force of Will uses, and the facts and behaviour a card can have.
// Numbers in square brackets are sections of the comprehensive rules.

import type * as Core from "../core/core.ts";
import type { Id, Play, Player } from "../core/core.ts";

export type { Id, Play, Player };

/** Something an effect can point at: a card, or a player. */
export type Ref = Id | "p0" | "p1";
export const playerRef = (p: Player): Ref => (p === 0 ? "p0" : "p1");
export const playerOf = (ref: Ref): Player | null =>
  ref === "p0" ? 0 : ref === "p1" ? 1 : null;
export const other = (p: Player): Player => (p === 0 ? 1 : 0);

export type Zone =
  | "deck"
  | "stone deck"
  | "hand"
  | "ruler"
  | "field"
  | "stones"
  | "chase"
  | "graveyard"
  | "removed"
  /** Will coins and the like [313]. */
  | "items"
  /** Cards you brought but did not put in your deck. Not a zone in the rules [322]. */
  | "outside"
  /** Where a token is made, before it is put anywhere [1303.1]. */
  | "nowhere";

export interface Cost {
  /** One letter per coloured symbol. */
  readonly colours: readonly string[];
  readonly generic: number;
  /** How many {X} symbols. */
  readonly x: number;
}

/** What is printed on one side of a card, except its rules text. */
export interface Side {
  readonly name: string;
  readonly types: readonly string[];
  readonly races: readonly string[];
  readonly attributes: readonly string[];
  readonly cost: Cost | null;
  readonly atk: number | null;
  readonly def: number | null;
}

/** A card's printed facts. The database owns these; card programs never state them. */
export interface Facts {
  readonly front: Side;
  readonly back?: Side;
}

export interface Face extends Side {
  readonly abilities: readonly Ability[];
}

/** Facts about one thing in play. */
export interface State {
  readonly rested?: boolean;
  readonly damage?: number;
  readonly counters?: Readonly<Record<string, number>>;
  /** 1 for the J-ruler side. */
  readonly side?: 0 | 1;
  readonly astral?: boolean;
  /** Who has controlled it and what for, once an effect has taken it: the last one counts. */
  readonly claims?: readonly { readonly player: Player; readonly by: Id | null }[];
  /** The turn its controller got it. */
  readonly arrived?: number;
  /** Whether its [Awakening] cost was paid. */
  readonly awakened?: boolean;
  /** What was chosen for {X} when it was played. */
  readonly x?: number;
  readonly token?: boolean;
  /** Nothing can order a card yet, so only tests set this [1149]. */
  readonly ordered?: boolean;
  /** Put outside the game face up, for good [1047]. */
  readonly expelled?: boolean;
  /** What a token is, if it is not a copy of a card. */
  readonly made?: Face;
  /** The coloured symbols that were paid to play it. */
  readonly paid?: readonly string[];
  readonly item?: Item;
}

/** Something waiting on the chase to resolve [600]. */
export interface Item {
  readonly what: "spell" | "ability" | "judgment";
  readonly script: Script | null;
  /** The card whose effect this is. */
  readonly source: Id;
  readonly targets: readonly (readonly Ref[])[];
  readonly mode: number;
  readonly x: number;
  readonly awakened: boolean;
  readonly paid?: readonly string[];
  readonly from: Zone | null;
  readonly event: Event | null;
}

export interface Battle {
  readonly attacker: Id;
  readonly target: Ref;
  readonly blocker: Id | null;
  /** Whether the attacker has dealt its damage. */
  readonly struck: boolean;
}

export type Phase = "setup" | "draw" | "recovery" | "main" | "end";

export interface Table {
  readonly turn: number;
  readonly active: Player;
  readonly phase: Phase;
  readonly life: readonly [number, number];
  readonly battle: Battle | null;
  readonly lost: readonly { player: Player; reason: string }[];
  /** Things that can be done once a turn, and have been. */
  readonly spent: readonly string[];
  /** Things that can happen once a game, and have. */
  readonly used: readonly string[];
  /** Rulers that can no longer do judgment, by name [1024.4]. */
  readonly astral: readonly [readonly string[], readonly string[]];
  /** Whether the player being attacked has played anything this battle [803.3]. */
  readonly answered: boolean;
}

interface Setup {
  readonly rulers: readonly string[];
  readonly main: readonly string[];
  readonly stones: readonly string[];
  readonly outside?: readonly string[];
}

export type Event =
  | { type: "setup"; decks: readonly Setup[]; shuffle: boolean }
  | { type: "phase"; name: Phase }
  | { type: "turn" }
  | { type: "move"; id: Id; to: Zone; at?: "top" | "bottom"; as?: Player; state?: State; now?: Id }
  | { type: "draw"; player: Player }
  | { type: "lose"; player: Player; reason: string }
  | { type: "destroy"; id: Id }
  | { type: "banish"; id: Id }
  | { type: "discard"; id: Id }
  | { type: "cancel"; id: Id }
  | { type: "damage"; source: Id; target: Ref; amount: number; battle?: boolean; leaves?: number }
  | { type: "life"; player: Player; change: number }
  | { type: "counters"; id: Id; name: string; change: number }
  | { type: "rest"; id: Id }
  | { type: "recover"; id: Id }
  /** Lasts for good, or while the card `by` stays in the field. */
  | { type: "control"; id: Id; player: Player; by?: Id }
  | { type: "lasting"; effect: Core.Lasting<Fow> }
  | { type: "expire"; until: string }
  | { type: "clean" }
  | { type: "shuffle"; zone: Zone; player: Player }
  | { type: "stone"; player: Player; ruler: Id }
  | { type: "spend"; what: string; game?: true }
  /** Playing a card at all. Only ever asked about, to see if something forbids it. */
  | { type: "play"; id: Id; player: Player }
  /** Aiming at something, and answering what is on the chase. Only asked about too. */
  | { type: "target"; id: Ref; source: Id; player: Player }
  | { type: "answer"; player: Player }
  | { type: "token"; card: string; player: Player; state: State; to?: "items"; now?: Id }
  /** Something is now on the chase. `source` is the card itself if it is a spell. */
  | { type: "chase"; source: Id; player: Player; item: Item }
  | { type: "fade"; id: Id }
  | { type: "resolve"; id: Id }
  | { type: "attack"; id: Id; target: Ref }
  | { type: "block"; id: Id }
  | { type: "strike" }
  | { type: "battle"; begins: boolean };

export type EventOf<K extends Event["type"]> = Extract<Event, { type: K }>;

/** What a target can be, asked when it is chosen and again when it matters. */
export interface Target {
  readonly zone: Zone | "player";
  readonly least?: number;
  readonly most?: number;
  ok(c: Aim, ref: Ref): boolean;
}

/** What is known while targets are chosen. */
export interface Aim {
  readonly g: Game;
  readonly self: Id;
  readonly you: Player;
  readonly x: number;
}

/** What is known while an effect resolves. */
export interface Act extends Aim {
  readonly event: Event | null;
  readonly awakened: boolean;
  /** Targets that are still legal, one list for each the script asks for [903.3a]. */
  readonly targets: readonly (readonly Ref[])[];
}

/** Text that does something once: a chant, or an ability that uses the chase. */
export interface Script {
  readonly targets?: readonly Target[];
  /** "Choose one": each has its own targets. */
  readonly modes?: readonly { label: string; script: Script }[];
  readonly run?: (c: Act) => Play;
}

/** Something an ability costs besides will and resting. */
export interface Price {
  can(c: Aim): boolean;
  pay(c: Aim): Play<boolean>;
}

export type Own =
  | { readonly kind: "keyword"; readonly name: string }
  | { readonly kind: "chant"; readonly script: Script }
  | { readonly kind: "judgment"; readonly cost: string }
  | { readonly kind: "awakening"; readonly cost: string }
  /** What a card enters the field with [702.3c]. */
  | { readonly kind: "enters"; readonly change: (state: State) => State }
  /** Costs this much less of a colour, but never less of anything else [903.2k]. */
  | { readonly kind: "cheaper"; readonly colour: string; readonly by: (c: Aim) => number }
  /** Up to X of the {1}s can be paid with this much life each instead. */
  | { readonly kind: "life for X"; readonly each: number; readonly most: number }
  | { readonly kind: "will"; readonly colours: readonly string[] }
  | {
      readonly kind: "activate";
      readonly label: string;
      readonly will?: string;
      readonly rest?: boolean;
      readonly price?: Price;
      readonly when?: (c: Aim) => boolean;
      /** Once a turn: for this card, or for everything of yours with this name. */
      readonly once?: true | string;
      readonly script: Script;
    };

export type Fow = {
  event: Event;
  face: Face;
  state: State;
  table: Table;
  trigger: { readonly script: Script };
  own: Own;
};

export type Game = Core.Game<Fow>;
export type Scope = Core.Scope<Fow>;
export type Ability = Core.Ability<Fow>;
export type Static = Core.Static<Fow>;
export type Replace = Core.Replace<Fow>;
export type Forbid = Core.Forbid<Fow>;
export type Trigger = Core.Trigger<Fow>;
export type Thing = Core.Thing<State>;
export type Fired = Core.Fired<Fow>;
export type Rulebook = Core.Rulebook<Fow>;

/** What a card does. Its facts live in the database. */
export interface Program {
  readonly front: readonly Ability[];
  readonly back: readonly Ability[];
}
