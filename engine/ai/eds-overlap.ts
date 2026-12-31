// Lists the cards that both our Yu-Gi-Oh! engine and Eternal Duelist Soul have.
// Usage: node engine/ai/eds-overlap.ts path/to/eds.gba
// The ROM is the reader's own copy; neither it nor anything read from it is committed.
// Name table: 821 entries of 0x40 bytes at ROM offset 0x22C720
// (data-local/eds-decomp/wiki/data/card-name-table.md).
import { readFileSync } from "node:fs";
import { writtenFor } from "../ygo/written-for.ts";

const rom = process.argv[2];
if (!rom) throw new Error("usage: eds-overlap.ts path/to/eds.gba");
const bytes = readFileSync(rom);
const eds = new Set(
  Array.from({ length: 821 }, (_, i) =>
    bytes.subarray(0x22c720 + i * 0x40, 0x22c720 + (i + 1) * 0x40).toString("latin1").split("\0")[0]!.toLowerCase()),
);
const ours = Object.keys(writtenFor);
const both = ours.filter((name) => eds.has(name.toLowerCase())).sort();
console.log(both.join("\n"));
console.error(`ours ${ours.length}, game ${eds.size}, both ${both.length}`);
