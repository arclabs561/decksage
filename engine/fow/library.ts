// Joins the programs here to the card facts in a private card list, in the shape
// of the fan-made TCG Arena one (`fow.clusters[].sets[].cards[]`).

import { design } from "./cards/design.ts";
import { drawn } from "./cards/drawn.ts";
import {
  card, firstStrike, flying, pierce, precision, quickcast, swiftness, will,
} from "./effects.ts";
import { side } from "./facts.ts";
import type { Entry, Library } from "./rules.ts";
import type { Ability, Program, Side } from "./types.ts";
import { writtenFor } from "./written-for.ts";

/** One side of one printing, as the list has it. */
export interface Row {
  readonly id: string;
  readonly name: string;
  readonly type: readonly string[];
  readonly race: readonly string[];
  readonly colour: readonly string[];
  readonly cost: string;
  readonly ATK: string;
  readonly DEF: string;
  readonly abilities: readonly string[];
}

export interface Programs {
  readonly programs: Readonly<Record<string, Program>>;
  /** A fingerprint of the text each program was written for. */
  readonly writtenFor: Readonly<Record<string, string>>;
}

export const OURS: Programs = { programs: { ...design, ...drawn }, writtenFor };

const lines = (row: Row): string[] => row.abilities.map((a) => a.trim()).filter(Boolean);

/** FNV-1a. It only has to notice a change, not resist anyone. */
export const fingerprint = (...sides: readonly Row[]): string => {
  let hash = 0xcbf29ce484222325n;
  const text = sides.map((row) => lines(row).join("\n")).join("\n/\n").replace(/[ \t]+/g, " ");
  for (const char of text) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0)!)) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
};

/** Keywords that are played in full and take no value. */
const KEYWORDS: Readonly<Record<string, Ability>> = {
  Flying: flying, Swiftness: swiftness, "First Strike": firstStrike, Pierce: pierce,
  Precision: precision, Quickcast: quickcast,
  // The old name of Precision [1415].
  "Target Attack": precision,
};

/** Some printings of these say nothing, or the wrong symbol, but the name settles it. */
const BASIC: Readonly<Record<string, string>> = {
  "Light Magic Stone": "W", "Fire Magic Stone": "R", "Water Magic Stone": "U",
  "Wind Magic Stone": "G", "Darkness Magic Stone": "B",
};

/** What a stone does, if all it says is its type and which colours it can produce. */
function stone(row: Row): Program | undefined {
  const basic = BASIC[row.name];
  if (basic) return card(will(basic));
  const [produces, ...rest] = lines(row).filter((line) =>
    !/^(\[Continuous\]: )?(This card has the \w+ magic stone type( and the \w+ magic stone type)?|Treat this card as (an? )?\w+ magic stone and (an? )?\w+ magic stone)\.$/.test(line));
  const found = /^(?:\[Activate\] )?\{Rest\}: Produce \{([WRUGB])\}(?: or \{([WRUGB])\})?\.$/.exec(produces ?? "");
  return found && !rest.length ? card(will(...found.slice(1).filter(Boolean))) : undefined;
}

/** What a resonator does, if it has no text besides keywords and what they mean. */
function keywordsOnly(row: Row): Program | undefined {
  const words = lines(row).flatMap((line) => {
    const bare = line.replace(/\s*\([^()]*\.\)$/, "");
    return /^(\[[^\]]+\][\s,]*)+$/.test(bare) ? [...bare.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]!) : [""];
  });
  return words.every((word) => word in KEYWORDS) ? card(...words.map((word) => KEYWORDS[word]!)) : undefined;
}

const isStone = (row: Row): boolean => row.type.some((type) => type.endsWith("Magic Stone"));

function plain(row: Row): Program | undefined {
  if (isStone(row)) return stone(row);
  // A resonator with no cost here is a gap in the list, not a free card.
  return row.type.join() === "Resonator" && row.cost ? keywordsOnly(row) : undefined;
}

function factsOf(row: Row): Side {
  const size = (text: string) => (/^\d+$/.test(text) ? Number(text) : null);
  return side({
    name: row.name, types: row.type, races: row.race, attributes: row.colour,
    ...(row.cost ? { cost: row.cost } : {}), atk: size(row.ATK), def: size(row.DEF),
  });
}

/** The key of a card: its name, the name on its back if it has one, and whether it is a Paradoxical reprint. */
const keyOf = (front: Row, back?: Row): string =>
  front.name + (back ? ` / ${back.name}` : "") + (front.type.includes("Paradoxical") ? " (Paradoxical)" : "");

/**
 * Every card, with its program if it can be played exactly. A card with several
 * printings goes by the last one in the list. `review` names the programs left
 * out because the card's text has changed since, or is not there.
 */
export function join(
  rows: readonly Row[], { programs, writtenFor }: Programs = OURS,
): { library: Library; review: string[] } {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const latest = new Map<string, readonly [Row, Row | undefined]>();
  for (const front of rows) {
    if (front.type.some((type) => type.endsWith("J-Ruler"))) continue;
    const back = byId.get(`${front.id}J`);
    latest.set(keyOf(front, back), [front, back]);
  }
  const library = new Map<string, Entry>();
  const current = new Set<string>();
  for (const [key, [front, back]] of latest) {
    if (writtenFor[key] === fingerprint(front, ...(back ? [back] : []))) current.add(key);
    try {
      const facts = { front: factsOf(front), ...(back ? { back: factsOf(back) } : {}) };
      const program = current.has(key) ? programs[key] : back ? undefined : plain(front);
      library.set(key, { facts, ...(program ? { program } : {}) });
    } catch {
      // Its cost has a symbol the rules here do not know, so it cannot be in the library at all.
    }
  }
  return { library, review: Object.keys(programs).filter((name) => !current.has(name)) };
}

/** Every row of a card list file. */
export const rowsOf = (list: {
  readonly fow: { readonly clusters: readonly { readonly sets: readonly { readonly cards: readonly Row[] }[] }[] };
}): Row[] => list.fow.clusters.flatMap((cluster) => cluster.sets.flatMap((set) => set.cards));
