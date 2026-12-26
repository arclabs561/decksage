// Turning printed facts into the shape the rules use.

import type { Cost, Side } from "./types.ts";

export function parseCost(text: string): Cost {
  const symbols = [...text.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]!);
  if (symbols.map((s) => `{${s}}`).join("") !== text.replace(/\s/g, "")) {
    throw new Error(`cost not understood: ${JSON.stringify(text)}`);
  }
  const bad = symbols.find((s) => !/^([WRUGBMTV]|\d+|X)$/.test(s));
  if (bad !== undefined) throw new Error(`cost symbol not supported: {${bad}}`);
  return {
    colours: symbols.filter((s) => /^[WRUGBMTV]$/.test(s)).sort(),
    generic: symbols.filter((s) => /^\d+$/.test(s)).reduce((n, s) => n + Number(s), 0),
    x: symbols.filter((s) => s === "X").length,
  };
}

/** One side of a card, with everything that was left out empty. */
export const side = (
  s: Omit<Partial<Side>, "cost"> & { name: string; types: readonly string[]; cost?: string },
): Side => ({
  races: [], attributes: [], atk: null, def: null, ...s,
  cost: s.cost === undefined ? null : parseCost(s.cost),
});
