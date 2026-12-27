// Joins the programs here to the card facts in the private database.

import { design } from "./cards/design.ts";
import { drawn } from "./cards/drawn.ts";
import { drawn2 } from "./cards/drawn-2.ts";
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
  /** Programs whose card needs a rule that is not built, and which rule. */
  readonly unfinished: Readonly<Record<string, string>>;
}

export const OURS: Programs = {
  programs: { ...design, ...drawn, ...drawn2 },
  writtenFor,
  unfinished: { "Reaper on the Nightmare": "Fusion Summon" },
};

/** FNV-1a. It only has to notice a change, not resist anyone. */
export const fingerprint = (text: string): string => {
  let hash = 0xcbf29ce484222325n;
  for (const char of text.replace(/\s+/g, " ").trim()) {
    hash = BigInt.asUintN(64, (hash ^ BigInt(char.codePointAt(0)!)) * 0x100000001b3n);
  }
  return hash.toString(16).padStart(16, "0");
};

/** Whether everything a card does is in the rules, whatever its flavour text says. */
const plain = (row: Row): boolean => row.kinds.includes("Normal") && row.kinds.includes("Monster") &&
  !row.kinds.includes("Pendulum");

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
  rows: readonly Row[], { programs, writtenFor, unfinished }: Programs = OURS,
): { library: Library; review: string[] } {
  const library = new Map<string, Entry>();
  for (const { text, ...printed } of rows) {
    const facts = { ...printed, mentions: mentions(text), treatedAs: treatedAs(text) };
    const current = writtenFor[facts.name] === fingerprint(text) && !(facts.name in unfinished);
    const program = plain({ ...facts, text }) ? [] : current ? programs[facts.name] : undefined;
    library.set(facts.name, { facts, ...(program ? { program } : {}) });
  }
  const texts = new Map(rows.map((row) => [row.name, fingerprint(row.text)]));
  const review = Object.keys(programs).filter((name) => writtenFor[name] !== texts.get(name));
  return { library, review };
}
