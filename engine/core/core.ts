// The part of a card game that no particular game owns: things in zones, events
// that are proposed, edited and committed, choices that pause the game, seeded
// chance, and replay. It knows no card and no rule of any game. A rulebook says
// what the events do and in what order effects apply.

export type Id = number;
export type Player = 0 | 1;

export interface Option {
  readonly kind: string;
  readonly label: string;
  readonly data: Readonly<Record<string, unknown>>;
}

export interface Decision {
  readonly player: Player;
  readonly kind: string;
  readonly options: readonly Option[];
  readonly least: number;
  readonly most: number;
}

/** Code that may stop to ask a player something, and gets the chosen indexes back. */
export type Play<T = void> = Generator<Decision, T, readonly number[]>;

/** One thing in one place. It gets a new id whenever it changes zone. */
export interface Thing<State> {
  readonly id: Id;
  readonly card: string;
  readonly owner: Player;
  readonly controller: Player;
  readonly zone: string;
  /** When it got here. Later is larger. */
  readonly since: number;
  readonly state: State;
}

/** What a rulebook plugs into the core. */
export interface Types {
  event: { readonly type: string };
  /** What a thing currently is, after every continuous effect. */
  face: { readonly abilities: readonly { readonly kind: string }[] };
  /** Facts about one thing, such as whether it is turned sideways. */
  state: object;
  /** Facts about the whole game, such as whose turn it is. */
  table: object;
  /** What the rulebook needs to know about a triggered ability. */
  trigger: object;
  /** Kinds of ability only the rulebook understands. */
  own: { readonly kind: string };
}

export interface Scope<T extends Types> {
  readonly g: Game<T>;
  readonly self: Id;
  readonly you: Player;
}

/** Changes what things are for as long as it applies. */
export interface Static<T extends Types> {
  readonly kind: "static";
  readonly layer: string;
  readonly zones?: readonly string[];
  affects(s: Scope<T>, id: Id, face: T["face"]): boolean;
  change(s: Scope<T>, face: T["face"], id: Id): T["face"];
}

/** Edits an event before it happens. Returning no events stops it. */
export interface Replace<T extends Types> {
  readonly kind: "replace";
  /** Only the rulebook reads this, to put competing edits in order. */
  readonly rank?: string;
  readonly zones?: readonly string[];
  when(s: Scope<T>, e: T["event"]): boolean;
  instead(s: Scope<T>, e: T["event"]): Play<readonly T["event"][]>;
}

export interface Forbid<T extends Types> {
  readonly kind: "forbid";
  readonly zones?: readonly string[];
  when(s: Scope<T>, e: T["event"]): boolean;
}

export type Trigger<T extends Types> = {
  readonly kind: "trigger";
  readonly zones?: readonly string[];
  when(s: Scope<T>, e: T["event"]): boolean;
} & T["trigger"];

/** The four kinds of ability the core itself acts on. */
interface Kinds<T extends Types> {
  static: Static<T>;
  replace: Replace<T>;
  forbid: Forbid<T>;
  trigger: Trigger<T>;
}

export type Ability<T extends Types> = Kinds<T>[keyof Kinds<T>] | T["own"];

/** An effect that outlives whatever made it, until the rulebook ends it. */
export interface Lasting<T extends Types> {
  readonly ability: Kinds<T>[keyof Kinds<T>];
  readonly source: Id;
  readonly you: Player;
  readonly until: string;
}

export interface Found<A, T extends Types> {
  readonly key: string;
  readonly ability: A;
  readonly scope: Scope<T>;
  readonly since: number;
}

export interface Fired<T extends Types> {
  readonly ability: Trigger<T>;
  readonly source: Id;
  readonly you: Player;
  readonly event: T["event"];
}

export interface EventRule<T extends Types, E> {
  /** The smaller events this one is made of. It happened if any of them did. */
  split?(g: Game<T>, e: E): readonly T["event"][];
  /** Changes the world, and returns the event as it turned out. */
  commit?(w: Writer<T>, e: E, g: Game<T>): E | void;
}

export interface Rulebook<T extends Types> {
  /** The order in which continuous effects apply. */
  readonly layers: readonly string[];
  /** Continuous effects that come from the rules and not from a card. */
  readonly always: readonly Static<T>[];
  readonly events: {
    readonly [K in T["event"]["type"]]: EventRule<T, Extract<T["event"], { type: K }>>;
  };
  /** What a thing is before any continuous effect. */
  base(thing: Thing<T["state"]>): T["face"];
  /** Whether continuous effects can reach things in this zone. */
  reached(zone: string): boolean;
  /** Whether this ability works where its card is. */
  works(thing: Thing<T["state"]>, ability: Ability<T>): boolean;
  /** Whether the rules rule this event out, whatever the cards say. */
  impossible(g: Game<T>, e: T["event"]): boolean;
  /** Which of several edits to the same event applies next. */
  pick(
    g: Game<T>,
    e: T["event"],
    edits: readonly Found<Replace<T>, T>[],
  ): Play<Found<Replace<T>, T>>;
}

interface World<T extends Types> {
  things: Map<Id, Thing<T["state"]>>;
  zones: Map<string, readonly Id[]>;
  past: Map<Id, { thing: Thing<T["state"]>; face: T["face"] }>;
  lasting: readonly (Lasting<T> & { id: number; since: number })[];
  fired: readonly Fired<T>[];
  table: T["table"];
  clock: number;
  chance: number;
}

/** The only way to change the world. Handed to a rulebook's `commit` and to nobody else. */
export interface Writer<T extends Types> {
  create(card: string, owner: Player, zone: string, state: T["state"]): Id;
  /** Moves a thing and returns its new id. Without a controller, its owner gets it. */
  move(
    id: Id,
    zone: string,
    state: T["state"],
    how?: { controller?: Player; at?: "top" | "bottom" },
  ): Id;
  /** For things that are not cards. */
  remove(id: Id): void;
  state(id: Id, change: Partial<T["state"]>): void;
  /** Makes a thing the newest where it is, for effects that apply in order of age. */
  renew(id: Id): void;
  control(id: Id, player: Player): void;
  table(change: Partial<T["table"]>): void;
  last(effect: Lasting<T>): void;
  expire(until: string): void;
  shuffle(zone: string, owner: Player): void;
  random(below: number): number;
}

type Outcome<T extends Types> = { event: T["event"]; parts: Outcome<T>[] | null };

const numbers = new WeakMap<object, number>();
let numbered = 0;
function numberOf(ability: object): number {
  let n = numbers.get(ability);
  if (n === undefined) numbers.set(ability, (n = ++numbered));
  return n;
}

export class Game<T extends Types> {
  readonly rulebook: Rulebook<T>;
  #world: World<T>;
  #faces: Map<Id, T["face"]> | null = null;
  readonly #writer: Writer<T>;

  constructor(rulebook: Rulebook<T>, table: T["table"], seed: number) {
    this.rulebook = rulebook;
    this.#world = {
      things: new Map(),
      zones: new Map(),
      past: new Map(),
      lasting: [],
      fired: [],
      table,
      clock: 0,
      chance: seed >>> 0,
    };
    this.#writer = this.#makeWriter();
  }

  // Reading ------------------------------------------------------------------

  get table(): T["table"] {
    return this.#world.table;
  }

  /** The thing with this id, or undefined once it has gone somewhere else. */
  thing(id: Id): Thing<T["state"]> | undefined {
    return this.#world.things.get(id);
  }

  /** The thing, or what it was just before it left. */
  known(id: Id): Thing<T["state"]> {
    const thing = this.#world.things.get(id) ?? this.#world.past.get(id)?.thing;
    if (!thing) throw new Error(`nothing ever had id ${id}`);
    return thing;
  }

  /** What the thing is now, or what it was just before it left. */
  face(id: Id): T["face"] {
    const thing = this.#world.things.get(id);
    if (!thing) {
      const past = this.#world.past.get(id);
      if (!past) throw new Error(`nothing ever had id ${id}`);
      return past.face;
    }
    if (!this.rulebook.reached(thing.zone)) return this.rulebook.base(thing);
    return this.#allFaces().get(id)!;
  }

  /** One player's cards in a zone. The last one is the top. */
  zone(zone: string, owner: Player): readonly Id[] {
    return this.#world.zones.get(`${zone}:${owner}`) ?? [];
  }

  /** Everything in a zone, whoever owns it, oldest first. */
  all(zone: string): readonly Id[] {
    const ids = [...this.zone(zone, 0), ...this.zone(zone, 1)];
    return ids.sort((a, b) => this.known(a).since - this.known(b).since);
  }

  // Events -------------------------------------------------------------------

  /** Proposes events that happen together, and returns the ones that did happen. */
  *do(...proposed: readonly T["event"][]): Play<readonly T["event"][]> {
    const outcomes: Outcome<T>[] = [];
    for (const event of proposed) outcomes.push(...(yield* this.#settle(event, new Set())));

    const leaves: Outcome<T>[] = [];
    const gather = (o: Outcome<T>): void => {
      if (o.parts) o.parts.forEach(gather);
      else leaves.push(o);
    };
    outcomes.forEach(gather);

    const before = this.#found("trigger", this.#allFaces());
    for (const leaf of leaves) {
      const after = this.#rule(leaf.event).commit?.(this.#writer, leaf.event, this);
      if (after) leaf.event = after;
    }
    const happened: T["event"][] = [];
    const collect = (o: Outcome<T>): void => {
      if (o.parts?.length === 0) return;
      happened.push(o.event);
      o.parts?.forEach(collect);
    };
    outcomes.forEach(collect);

    // A card sees the events it left in, so it is asked as it was before them.
    const gone = before.filter((f) => !f.key.startsWith("lasting") && !this.thing(f.scope.self));
    const watching = [...gone, ...this.#found("trigger", this.#allFaces())];
    const fired: Fired<T>[] = [];
    for (const event of happened) {
      for (const { ability, scope } of watching) {
        if (ability.when(scope, event)) {
          fired.push({ ability, source: scope.self, you: scope.you, event });
        }
      }
    }
    if (fired.length) this.#world.fired = [...this.#world.fired, ...fired];
    return happened;
  }

  /** Whether an event could be proposed now, before any edits. */
  allows(event: T["event"]): boolean {
    if (this.rulebook.impossible(this, event)) return false;
    return !this.#found("forbid", this.#allFaces()).some((f) => f.ability.when(f.scope, event));
  }

  *#settle(event: T["event"], used: ReadonlySet<string>): Play<Outcome<T>[]> {
    if (!this.allows(event)) return [];
    const edits = this.#found("replace", this.#allFaces()).filter(
      (f) => !used.has(f.key) && f.ability.when(f.scope, event),
    );
    if (edits.length) {
      const edit = edits.length === 1 ? edits[0]! : yield* this.rulebook.pick(this, event, edits);
      // Each edit gets one chance at an event, however the others change it.
      const spent = new Set(used).add(edit.key);
      const outcomes: Outcome<T>[] = [];
      for (const next of yield* edit.ability.instead(edit.scope, event)) {
        outcomes.push(...(yield* this.#settle(next, spent)));
      }
      return outcomes;
    }
    const split = this.#rule(event).split;
    if (!split) return [{ event, parts: null }];
    const parts: Outcome<T>[] = [];
    for (const part of split(this, event)) parts.push(...(yield* this.#settle(part, new Set())));
    return [{ event, parts }];
  }

  #rule(event: T["event"]): EventRule<T, T["event"]> {
    const rule = (this.rulebook.events as Record<string, EventRule<T, T["event"]>>)[event.type];
    if (!rule) throw new Error(`the rulebook has no event called ${event.type}`);
    return rule;
  }

  /** Triggered abilities that have not been dealt with yet. Taking them empties the list. */
  takeFired(): readonly Fired<T>[] {
    const fired = this.#world.fired;
    this.#world.fired = [];
    return fired;
  }

  get anyFired(): boolean {
    return this.#world.fired.length > 0;
  }

  /** Runs `play`, and puts everything back as it was if it returns false. */
  *attempt(play: () => Play<boolean>): Play<boolean> {
    const w = this.#world;
    const saved: World<T> = {
      ...w,
      things: new Map(w.things),
      zones: new Map(w.zones),
      past: new Map(w.past),
    };
    if (yield* play()) return true;
    this.#world = saved;
    this.#faces = null;
    return false;
  }

  // Continuous effects -------------------------------------------------------

  #allFaces(): Map<Id, T["face"]> {
    if (this.#faces) return this.#faces;
    const faces = new Map<Id, T["face"]>();
    // Set first, so an effect that asks about other things sees the layers so far.
    this.#faces = faces;
    for (const thing of this.#world.things.values()) {
      if (this.rulebook.reached(thing.zone)) faces.set(thing.id, this.rulebook.base(thing));
    }
    for (const layer of this.rulebook.layers) {
      const done = new Set<string>();
      for (;;) {
        const open = this.#statics(layer, faces).filter((f) => !done.has(f.key));
        if (!open.length) break;
        const next = open.find(
          (a) =>
            !open.some((b) => a !== b && this.#waits(a, b, faces) && !this.#waits(b, a, faces)),
        );
        const now = next ?? open[0]!;
        done.add(now.key);
        this.#apply(now, faces);
      }
    }
    return faces;
  }

  #statics(layer: string, faces: Map<Id, T["face"]>): Found<Static<T>, T>[] {
    const rules = this.rulebook.always.map((ability) => ({
      key: `rule#${numberOf(ability)}`,
      ability,
      scope: { g: this, self: 0, you: 0 as Player },
      since: 0,
    }));
    return [...rules, ...this.#found("static", faces)].filter((f) => f.ability.layer === layer);
  }

  #reach(f: Found<Static<T>, T>, faces: Map<Id, T["face"]>): Id[] {
    return [...faces].filter(([id, face]) => f.ability.affects(f.scope, id, face)).map(([id]) => id);
  }

  #apply(f: Found<Static<T>, T>, faces: Map<Id, T["face"]>): void {
    // Decide what is affected before changing anything.
    const changed = this.#reach(f, faces).map(
      (id) => [id, f.ability.change(f.scope, faces.get(id)!, id)] as const,
    );
    for (const [id, face] of changed) faces.set(id, face);
  }

  /** Whether applying `b` first would change if `a` exists or what it affects. */
  #waits(a: Found<Static<T>, T>, b: Found<Static<T>, T>, faces: Map<Id, T["face"]>): boolean {
    const now = this.#reach(a, faces);
    const trial = new Map(faces);
    this.#faces = trial;
    this.#apply(b, trial);
    const still = this.#statics(a.ability.layer, trial).some((f) => f.key === a.key);
    const then = still ? this.#reach(a, trial) : [];
    this.#faces = faces;
    return !still || now.length !== then.length || now.some((id, i) => id !== then[i]);
  }

  /** Every working ability of one kind, oldest source first. */
  #found<K extends keyof Kinds<T>>(
    kind: K,
    faces: Map<Id, T["face"]>,
  ): Found<Kinds<T>[K], T>[] {
    const found: Found<Kinds<T>[K], T>[] = [];
    for (const [id, face] of faces) {
      for (const ability of face.abilities as readonly Ability<T>[]) {
        if (ability.kind !== kind) continue;
        const thing = this.#world.things.get(id)!;
        if (!this.rulebook.works(thing, ability)) continue;
        found.push({
          key: `${id}#${numberOf(ability)}`,
          ability: ability as Kinds<T>[K],
          scope: { g: this, self: id, you: thing.controller },
          since: thing.since,
        });
      }
    }
    for (const effect of this.#world.lasting) {
      if (effect.ability.kind !== kind) continue;
      found.push({
        key: `lasting#${effect.id}`,
        ability: effect.ability as Kinds<T>[K],
        scope: { g: this, self: effect.source, you: effect.you },
        since: effect.since,
      });
    }
    return found.sort((a, b) => a.since - b.since);
  }

  // Writing ------------------------------------------------------------------

  #makeWriter(): Writer<T> {
    const world = () => {
      this.#faces = null;
      return this.#world;
    };
    const list = (zone: string, owner: Player, ids: readonly Id[]) =>
      this.#world.zones.set(`${zone}:${owner}`, ids);
    const leave = (thing: Thing<T["state"]>) => {
      this.#world.past.set(thing.id, { thing, face: this.face(thing.id) });
      list(thing.zone, thing.owner, this.zone(thing.zone, thing.owner).filter((i) => i !== thing.id));
    };
    const must = (id: Id) => {
      const thing = this.#world.things.get(id);
      if (!thing) throw new Error(`thing ${id} has already gone`);
      return thing;
    };
    const writer: Writer<T> = {
      create: (card, owner, zone, state) => {
        const w = world();
        const id = ++w.clock;
        w.things.set(id, { id, card, owner, controller: owner, zone, since: id, state });
        list(zone, owner, [...this.zone(zone, owner), id]);
        return id;
      },
      move: (from, zone, state, how = {}) => {
        const thing = must(from);
        leave(thing);
        const w = world();
        w.things.delete(from);
        const id = ++w.clock;
        const controller = how.controller ?? thing.owner;
        w.things.set(id, { ...thing, id, zone, state, controller, since: id });
        const there = this.zone(zone, thing.owner);
        list(zone, thing.owner, how.at === "bottom" ? [id, ...there] : [...there, id]);
        return id;
      },
      remove: (id) => {
        leave(must(id));
        world().things.delete(id);
      },
      state: (id, change) => {
        const thing = must(id);
        world().things.set(id, { ...thing, state: { ...thing.state, ...change } });
      },
      renew: (id) => {
        const thing = must(id);
        const w = world();
        w.things.set(id, { ...thing, since: ++w.clock });
      },
      control: (id, controller) => {
        const thing = must(id);
        world().things.set(id, { ...thing, controller });
      },
      table: (change) => {
        const w = world();
        w.table = { ...w.table, ...change };
      },
      last: (effect) => {
        const w = world();
        const id = ++w.clock;
        w.lasting = [...w.lasting, { ...effect, id, since: id }];
      },
      expire: (until) => {
        const w = world();
        w.lasting = w.lasting.filter((effect) => effect.until !== until);
      },
      shuffle: (zone, owner) => {
        const ids = [...this.zone(zone, owner)];
        for (let i = ids.length - 1; i > 0; i--) {
          const j = writer.random(i + 1);
          [ids[i], ids[j]] = [ids[j]!, ids[i]!];
        }
        world();
        list(zone, owner, ids);
      },
      random: (below) => {
        // mulberry32: one 32-bit word of state, so it is saved with the world.
        const w = this.#world;
        w.chance = (w.chance + 0x6d2b79f5) >>> 0;
        let t = w.chance;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * below);
      },
    };
    return writer;
  }
}

/** One game being played. The answers so far are all it takes to get back here. */
export class Session<Result> {
  readonly answers: (readonly number[])[] = [];
  decision: Decision | null = null;
  result: Result | null = null;
  readonly #play: Play<Result>;

  constructor(play: Play<Result>, answers: readonly (readonly number[])[] = []) {
    this.#play = play;
    this.#advance([]);
    for (const answer of answers) this.answer(answer);
  }

  answer(chosen: readonly number[]): void {
    const d = this.decision;
    if (!d) throw new Error("the game is over");
    const fits = chosen.every((i) => Number.isInteger(i) && i >= 0 && i < d.options.length);
    if (!fits || new Set(chosen).size !== chosen.length) {
      throw new Error(`${JSON.stringify(chosen)} is not a choice from ${d.options.length} options`);
    }
    if (chosen.length < d.least || chosen.length > d.most) {
      throw new Error(`choose ${d.least} to ${d.most} options, not ${chosen.length}`);
    }
    this.answers.push([...chosen]);
    this.#advance(chosen);
  }

  #advance(chosen: readonly number[]): void {
    const next = this.#play.next(chosen);
    this.decision = next.done ? null : next.value;
    this.result = next.done ? next.value : null;
  }
}
