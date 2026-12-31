// The words Yu-Gi-Oh! uses, and the facts and behaviour a card can have.

import type * as Core from "../core/core.ts";
import type { Id, Play, Player } from "../core/core.ts";
import type { Shown } from "./shown.ts";

export type { Id, Play, Player };
export const other = (p: Player): Player => (p === 0 ? 1 : 0);

export type Zone =
  | "deck"
  | "extra"
  | "hand"
  | "monster"
  | "spell"
  | "grave"
  | "banished"
  /** Under an Xyz Monster, which is what `linked` says. Not on the field. */
  | "material"
  /** Where tokens are made, and where they go when they leave the field. */
  | "nowhere"
  | "chain";

/** What is printed on a card, except its rules text. The database owns these. */
export interface Facts {
  readonly name: string;
  /** Every word of its kind, such as Monster, Effect, Flip, or Trap, Continuous. */
  readonly kinds: readonly string[];
  readonly attribute: string | null;
  readonly race: string | null;
  readonly level: number | null;
  readonly atk: number | null;
  readonly def: number | null;
  /** The ways a Link Monster points. It has as many links as arrows. */
  readonly arrows?: readonly string[];
  /** The number on both sides of a Pendulum Monster. */
  readonly scale?: number;
  /** The names of the cards a Fusion Monster is made from, if it names every one. */
  readonly materials?: readonly string[];
  /** Names it counts as having for cards that ask, besides its own. */
  readonly treatedAs?: readonly string[];
  /** The names in its text, for cards that ask what another one mentions. */
  readonly mentions?: readonly string[];
}

export interface Face extends Facts {
  readonly abilities: readonly Ability[];
  /** Its effects do nothing while this is so, though they can be activated. */
  readonly negated?: boolean;
  /** Who has taken control of it. The latest claim counts. */
  readonly claimed?: Player;
}

export type Position = "attack" | "defence";

export interface State {
  readonly down?: boolean;
  /** Face-up in the extra deck. */
  readonly up?: boolean;
  readonly pos?: Position;
  /** Which of its zone's places it is in. */
  readonly place?: number;
  /** Whether a spell or trap has resolved, so that its lasting text applies. */
  readonly live?: boolean;
  /** The turn it came to where it is, or was turned face-up as a spell or trap. */
  readonly arrived?: number;
  /** The turn its position last changed. */
  readonly turned?: number;
  /** What it attacked, on the last turn it did. `null` is the other player. */
  readonly attacked?: { readonly turn: number; readonly targets: readonly (Id | null)[] };
  /** What a monster counts as while it is in the spell and trap zone. */
  readonly as?: readonly string[];
  /** How it came to the monster zone, and from where. */
  readonly came?: { readonly how: How | undefined; readonly from: Zone };
  /** Who has it when nobody claims it. */
  readonly home?: Player;
  /** The monster this card is tied to. */
  readonly linked?: Id;
  /** Lost its battle, and leaves at the end of the damage step. */
  readonly doomed?: boolean;
  /** Came from the extra deck in its own way, so effects can bring it back later. */
  readonly proper?: boolean;
  /** What effects have counted on it, by the card that counts. */
  readonly marks?: Readonly<Record<Id, number>>;
  /** Counters on it, by the letter or name on them. Any card can use those of the same kind. */
  readonly counters?: Readonly<Record<string, number>>;
  /** Whether a spell or trap was Set when it was activated. */
  readonly opened?: boolean;
  /** What each player goes on having, on a card that lets them have one kind of monster. */
  readonly keeps?: readonly (string | null)[];
  /** What a token is, since no card says so. */
  readonly token?: Facts;
  readonly item?: Item;
}

/** One link of a chain. */
export interface Item {
  readonly effect: Effect;
  readonly source: Id;
  /** Whether this is a spell or trap being activated, not an effect of a card already there. */
  readonly card: boolean;
  /** Whether the card is meant to stay on the field afterwards. */
  readonly stays: boolean;
  /** Whether it was on the field once its costs were paid. Some are their own cost. */
  readonly there: boolean;
  readonly speed: Speed;
  readonly targets: readonly (readonly Id[])[];
  readonly event: Event | null;
  readonly negated: boolean;
  /** Whether its activation was negated too, and not only its effect. */
  readonly refused?: boolean;
  /** What it spent of what can be done once a turn. */
  readonly spent: string | null;
  /** The card name its player declared. */
  readonly declared: string | null;
}

export type Speed = 1 | 2 | 3;
/** The ways to summon a monster from the extra deck with others as material. */
export type Made = "synchro" | "xyz" | "link" | "fusion";
export type How = "normal" | "set" | "flip" | "special" | "pendulum" | Made;
export type Phase = "draw" | "standby" | "main 1" | "battle" | "main 2" | "end";

/**
 * Which sort of response is open: any, only to a summon, part of a damage step, or
 * the end of the Battle Phase, where what can be used at any time still can be.
 */
export type Moment = "open" | "summon" | "damage" | "calculation" | "battle end";

export interface Attempt {
  /** More than one only for a Pendulum Summon. */
  readonly ids: readonly Id[];
  readonly how: How;
  readonly player: Player;
  readonly negated: boolean;
}

export interface Battle {
  readonly attacker: Id;
  readonly target: Id | null;
  /** Whether the damage step has started. */
  readonly stepped?: boolean;
  /** Whether the damage has been worked out. */
  readonly fought?: boolean;
  readonly negated?: boolean;
  /** Whether the Battle Phase ends after this. */
  readonly last?: boolean;
}

export interface Table {
  readonly turn: number;
  readonly active: Player;
  readonly phase: Phase;
  readonly moment: Moment;
  readonly life: readonly [number, number];
  readonly attempt: Attempt | null;
  readonly battle: Battle | null;
  /** Whose effect is being carried out. */
  readonly cause: { readonly id: Id; readonly player: Player } | null;
  /** The last turn on which a card was banished. */
  readonly banished: number;
  /** The last turn on which each player Special Summoned. */
  readonly specials: readonly [number, number];
  /** The last turn on which each player tried to summon a monster in the main phase. */
  readonly tried: readonly [number, number];
  /** Whether nothing has been done in this phase yet. */
  readonly fresh: boolean;
  /** The card names that can be declared. Empty if no card in the duel asks for one. */
  readonly names: readonly string[];
  /** Whether it matters to any card in the duel where others are, so that players are asked. */
  readonly placed: boolean;
  readonly lost: readonly { player: Player; reason: string }[];
  /** Things that can be done once a turn, and have been. */
  readonly spent: readonly string[];
  /** How many effects each player has activated so far. */
  readonly activated: readonly [number, number];
  /** Hidden cards that both players know about, because they were seen. */
  readonly shown: readonly Shown[];
  /** What has happened that can be responded to now. */
  readonly recent: readonly Event[];
}

export interface Setup {
  readonly main: readonly string[];
  readonly extra: readonly string[];
}

export type Event =
  | { type: "setup"; decks: readonly Setup[]; shuffle: boolean }
  | { type: "turn" }
  | { type: "phase"; name: Phase }
  | { type: "moment"; name: Moment }
  | { type: "forget" }
  | {
      type: "move"; id: Id; to: Zone; how?: "destroy" | "tribute" | "discard" | "material" | "rule" | "draw" | "cost";
      as?: Player; at?: "top" | "bottom"; state?: State; summon?: How; battle?: boolean;
      from?: Zone; now?: Id;
      /** Who summoned it, if that is not who has it now. */
      by?: Player;
      /** Tributed to Normal Summon or Set another monster. */
      forSummon?: boolean;
    }
  /** Makes a token, which then has to be summoned. */
  | { type: "token"; what: Facts; player: Player; id?: Id }
  | { type: "draw"; player: Player }
  | { type: "cause"; by: Table["cause"] }
  | { type: "lose"; player: Player; reason: string }
  /** Destroying cards together, so that one effect can save several of them. */
  | { type: "destroy all"; ids: readonly Id[]; battle?: boolean }
  | { type: "destroy"; id: Id; battle?: boolean; to?: Zone }
  | { type: "doom"; id: Id; saved?: boolean }
  | { type: "mark"; id: Id; by: Id; change: number }
  | { type: "counter"; id: Id; what: string; change: number }
  | { type: "keep"; id: Id; player: Player; what: string | null }
  | { type: "damage"; player: Player; amount: number; source: Id; battle?: boolean }
  | { type: "life"; player: Player; change: number }
  /** Trying to summon. Nothing has moved, and this can still be negated. */
  | { type: "attempt"; id: Id; how: How; player: Player }
  | { type: "negate summon" }
  | { type: "attempt over" }
  /** `own` is a monster's own way out of the hand. `down` is for the few that arrive face-down.
   * `by` is who summons it, if it goes to the other side.
   */
  | { type: "summon"; id: Id; how: How; as: Player; pos: Position; place?: number; own?: boolean; down?: boolean; by?: Player }
  | { type: "flip"; id: Id; pos: Position; summon?: boolean }
  | { type: "turn over"; id: Id; pos: Position; effect?: boolean }
  /** Turning a monster face-down, in defence. */
  | { type: "turn down"; id: Id }
  | { type: "open"; id: Id }
  | { type: "live"; id: Id }
  | { type: "link"; id: Id; to: Id }
  /** Moving to another place in the same zone. A spell there can also become another kind. */
  | { type: "shift"; id: Id; place: number; as?: readonly string[] }
  | { type: "control"; id: Id; player: Player; place?: number }
  /** Activating at all. Only ever asked about, to see if something forbids it. */
  | { type: "activate"; id: Id; player: Player; card: boolean }
  /** Being chosen as a target. Only ever asked about. */
  | { type: "target"; id: Id; player: Player }
  | { type: "chain"; player: Player; item: Item }
  /** Negating an activation, or only what it does if `effect`. */
  | { type: "negate"; link: Id; effect?: boolean }
  | { type: "fade"; id: Id }
  | { type: "attack"; id: Id; target: Id | null }
  | { type: "negate attack"; last?: boolean }
  /** Choosing again after the other side's monsters changed. */
  | { type: "aim"; target: Id | null }
  /** The start of the damage step, before anything is turned face-up. */
  | { type: "damage step"; id: Id; target: Id | null }
  /** The damage has been worked out, but nothing has been destroyed yet. */
  | { type: "fought" }
  | { type: "battle over" }
  | { type: "lasting"; effect: Core.Lasting<Ygo> }
  | { type: "expire"; until: string }
  | { type: "spend"; what: string }
  /** A random number from zero, which the event has once it has happened. */
  | { type: "chance"; below: number; result?: number }
  | { type: "shuffle"; zone: Zone; player: Player };

export type EventOf<K extends Event["type"]> = Extract<Event, { type: K }>;

/** Something an effect points at when it is activated. */
export interface Target {
  readonly zones: readonly Zone[];
  readonly least?: number;
  readonly most?: number;
  /** Exactly so many, for a number that depends on what was just paid. */
  readonly count?: (s: Scope) => number;
  /** Takes in every card that fits, and does not target them. */
  readonly every?: boolean;
  ok(s: Scope, id: Id): boolean;
  /** Asked only when it is chosen, for what is no longer so once the effect resolves. */
  readonly now?: (s: Scope, id: Id) => boolean;
}

/** What is known while an effect resolves. */
export interface Act extends Scope {
  readonly event: Event | null;
  /** Targets that are still there and still legal, one list for each asked for. */
  readonly targets: readonly (readonly Id[])[];
  readonly declared: string | null;
}

/** Text that uses the chain. */
export interface Effect {
  readonly speed?: Speed;
  /** When it can be used, besides what its speed says. Only "open" if left out. */
  readonly during?: readonly Moment[];
  readonly if?: (s: Scope) => boolean;
  readonly cost?: { can(s: Scope): boolean; pay(s: Scope): Play };
  readonly targets?: readonly Target[];
  /** What cannot be activated in response to this. */
  readonly silences?: (s: Scope, answer: { id: Id; player: Player; card: boolean }) => boolean;
  /**
   * Once a turn for this card, or for every card with its name. "activation" is for
   * cards that can be activated once a turn by name: one that was negated does not count.
   */
  readonly once?: "card" | "name" | "activation";
  readonly run: (c: Act) => Play;
  /** It has to be activated when it can be, before anyone chooses to respond. */
  readonly forced?: boolean;
  /** Its player declares the name of a card that can be in a hand. */
  readonly declares?: boolean;
  /**
   * What it is sure to destroy on the field: all of `from`, or so many of them. For
   * cards that answer such effects. An effect that might destroy nothing says nothing.
   */
  readonly destroys?: (c: Act) => { readonly from: readonly Id[]; readonly count?: number };
  /** Whether it includes a Special Summon, even one that might not happen. */
  readonly summons?: boolean;
  /**
   * Where it might take cards from, for cards that answer that. From a deck: to a hand, drawn
   * or not, to the field as a summon, or to a graveyard. From a graveyard: to a hand or deck,
   * to the field as a summon, or to banishment. What a cost takes does not count.
   */
  readonly takes?: readonly ("deck" | "grave")[];
  /** A summon its player makes straight after this has resolved. */
  readonly afterwards?: Made;
}

export type Own =
  /** What a spell or trap does when it is activated. `stays` keeps it on the field. */
  | { readonly kind: "card"; readonly effect: Effect; readonly stays: boolean;
      /** When it can be activated from the hand, if the rules would not let it. */
      readonly fromHand?: (s: Scope) => boolean }
  /** An effect its controller chooses to use. */
  | { readonly kind: "use"; readonly effect: Effect; readonly zones?: readonly string[];
      /** Whether the other player can use it as well. */
      readonly either?: boolean }
  /** Has to keep pointing at a face-up monster, and one that fits, or it is destroyed. */
  | { readonly kind: "equip"; readonly to?: Target; readonly zones?: readonly string[] }
  /** Nothing a card like this does changes it. It can still be chosen, equipped, or used as a cost. */
  | { readonly kind: "unaffected"; by(s: Scope, source: { kinds: readonly string[] }): boolean }
  /** Can attack the other player past their monsters. */
  | { readonly kind: "direct" }
  /** Can attack each of the other player's monsters once. */
  | { readonly kind: "attacks all" }
  /** Deals battle damage to the player when it beats a monster in defence. */
  | { readonly kind: "pierces" }
  /** Can be Special Summoned from the hand without an effect, at such times. */
  | { readonly kind: "procedure"; readonly if: (s: Scope) => boolean; readonly cost?: Effect["cost"] }
  /**
   * The only ways it can be summoned: normally, by an effect, by its own procedure, or
   * by an effect once its own procedure has been used.
   */
  | { readonly kind: "only"; readonly by: "normal" | "effect" | "procedure" | "procedure first" }
  /** Needs no tributes to be Normal Summoned at such times, nor to be set if its text says so. */
  | { readonly kind: "no tributes"; readonly if: (s: Scope) => boolean; readonly sets?: boolean }
  /** Limits what it can be used to Synchro Summon, and with what. */
  | { readonly kind: "synchro limit"; ok(s: Scope, made: Id, set: readonly Id[]): boolean }
  /** Can be summoned from the extra deck, with any one of these sets of monsters. */
  | { readonly kind: "made"; readonly how: Made; sets(s: Scope): readonly (readonly Id[])[] }
  /** Each player can have face-up monsters of one kind only, going by what this names. */
  | { readonly kind: "one of"; by(face: Facts): string | null }
  /** Its text goes by columns, so in a duel with it players pick the places of their cards. */
  | { readonly kind: "columns" }
  /** Can count as this many monsters when it is tributed for a summon. */
  | { readonly kind: "tribute"; readonly worth: number };

export type Ygo = {
  event: Event;
  face: Face;
  state: State;
  table: Table;
  /** `quiet` happens at once and does not use the chain. */
  trigger: {
    readonly effect: Effect; readonly optional?: boolean; readonly quiet?: boolean;
    /** Goes off once for all the cards that move together. Optional ones always do. */
    readonly together?: boolean;
  };
  own: Own;
};

export type Game = Core.Game<Ygo>;
export type Scope = Core.Scope<Ygo>;
export type Ability = Core.Ability<Ygo>;
export type Static = Core.Static<Ygo>;
export type Replace = Core.Replace<Ygo>;
export type Forbid = Core.Forbid<Ygo>;
export type Trigger = Core.Trigger<Ygo>;
export type Lasting = Core.Lasting<Ygo>;
export type Fired = Core.Fired<Ygo>;
export type Rulebook = Core.Rulebook<Ygo>;

/** What a card does. Its facts live in the database. */
export type Program = readonly Ability[];
