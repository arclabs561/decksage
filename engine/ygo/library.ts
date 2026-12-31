// Joins the programs here to the card facts in the private database.

import { design } from "./cards/design.ts";
import { drawn } from "./cards/drawn.ts";
import { drawn2 } from "./cards/drawn-2.ts";
import { drawn3 } from "./cards/drawn-3.ts";
import { fusion } from "./cards/fusion.ts";
import { handTraps } from "./cards/hand-traps.ts";
import { laterSpells } from "./cards/later-spells.ts";
import { playedMonsters } from "./cards/played-monsters.ts";
import { playedSpells } from "./cards/played-spells.ts";
import { reacting } from "./cards/reacting.ts";
import { stapleMonsters } from "./cards/staples-monsters.ts";
import { stapleSpells } from "./cards/staples-spells.ts";
import { stapleTraps } from "./cards/staples-traps.ts";
import { writtenFor } from "./written-for.ts";
import type { Entry, Library } from "./rules.ts";
import type { Facts, Program } from "./types.ts";

/** A card as the database has it. */
export interface Row extends Facts {
  readonly text: string;
}

export interface Programs {
  readonly programs: Readonly<Record<string, Program>>;
  /** A fingerprint of the text each program was written for. */
  readonly writtenFor: Readonly<Record<string, string>>;
}

export const OURS: Programs = {
  programs: {
    ...design, ...drawn, ...drawn2, ...drawn3, ...fusion, ...stapleSpells, ...stapleTraps, ...stapleMonsters,
    ...playedSpells, ...playedMonsters, ...reacting, ...laterSpells, ...handTraps,
  },
  writtenFor,
};

/** FNV-1a. It only has to notice a change, not resist anyone. */
export const fingerprint = (text: string): string => {
  let hash = 0xcbf29ce484222325n;
  for (const char of text.replace(/\s+/g, " ").trim()) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0)!)) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
};

/** The materials of a Fusion Monster, if its first line is only their names. */
const materials = (row: Row): string[] | undefined => {
  const line = row.kinds.includes("Fusion") ? /^"[^"]+"(?: \+ "[^"]+")+(?=\s*(?:\n|$))/.exec(row.text) : null;
  return line ? mentions(line[0]) : undefined;
};

/** Whether everything a card does is in the rules, whatever its flavour text says. */
const plain = (row: Row, known: ReadonlySet<string>): boolean => {
  if (!row.kinds.includes("Monster") || row.kinds.includes("Effect")) return false;
  if (row.kinds.includes("Normal")) return !row.text.includes("[ Pendulum Effect ]");
  const text = row.text.replace(/\(This card is always treated as [^)]*\)/, "").trim();
  return !!materials(row)?.every((name) => known.has(name)) && !text.includes("\n");
};

/** Everything a card's text puts in quotes, which is how it names other cards. */
const mentions = (text: string): string[] => [...text.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);

/** The groups a card says it always belongs to. Normal Monsters can say so as well. */
const treatedAs = (text: string): string[] =>
  mentions(/always treated as an? ((?:"[^"]+"(?:, and |, | and )?)+) card/.exec(text)?.[1] ?? "");

/**
 * Every card, with its program if it can be played exactly. `review` names the
 * programs left out because the card's text has changed since, or is not there.
 */
export function join(
  rows: readonly Row[], { programs, writtenFor }: Programs = OURS,
): { library: Library; review: string[] } {
  const library = new Map<string, Entry>();
  const known = new Set(rows.map((row) => row.name));
  for (const row of rows) {
    const { text, ...printed } = row;
    const made = materials(row);
    const facts = {
      ...printed, mentions: mentions(text), treatedAs: treatedAs(text), ...(made ? { materials: made } : {}),
    };
    const current = writtenFor[facts.name] === fingerprint(text);
    const program = plain(row, known) ? [] : current ? programs[facts.name] : undefined;
    library.set(facts.name, { facts, ...(program ? { program } : {}) });
  }
  const texts = new Map(rows.map((row) => [row.name, fingerprint(row.text)]));
  const review = Object.keys(programs).filter((name) => writtenFor[name] !== texts.get(name));
  return { library, review };
}
