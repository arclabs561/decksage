// Three decks in the styles of 2010, made only of cards the engine can play. Each
// has 40 cards, at most 3 of one, and the strongest only once. They are not
// tournament lists, and no banned list of the time was checked.

import type { Setup } from "../ygo/types.ts";

const cards = (counts: Readonly<Record<string, number>>): string[] =>
  Object.entries(counts).flatMap(([name, n]) => Array<string>(n).fill(name));

const STAPLES = {
  "Dark Hole": 1, "Monster Reborn": 1, "Book of Moon": 1, "Mystical Space Typhoon": 2,
  "Mirror Force": 1, "Torrential Tribute": 1, "Solemn Judgment": 1, "Bottomless Trap Hole": 2,
  "Dimensional Prison": 2,
};
const SYNCHROS = {
  "Goyo Guardian": 2, "Brionac, Dragon of the Ice Barrier": 1, "Black Rose Dragon": 2,
  "Ally of Justice Catastor": 2, "Colossal Fighter": 1,
};

export const DECKS: Readonly<Record<string, Setup>> = {
  sabers: {
    main: cards({
      ...STAPLES,
      "XX-Saber Faultroll": 3, "XX-Saber Darksoul": 3, "X-Saber Airbellum": 3, "XX-Saber Fulhelmknight": 2,
      "XX-Saber Boggart Knight": 3, "XX-Saber Emmersblade": 3, "X-Saber Pashuul": 1, "Rescue Cat": 1,
      "Gottoms' Emergency Call": 2, "Saber Slash": 2, "Pot of Duality": 2, "Smashing Ground": 2,
      "Reinforcement of the Army": 1,
    }),
    extra: cards({ ...SYNCHROS, "XX-Saber Hyunlei": 3, "XX-Saber Gottoms": 3 }),
  },
  blackwings: {
    main: cards({
      ...STAPLES,
      "Blackwing - Gale the Whirlwind": 1, "Blackwing - Shura the Blue Flame": 3,
      "Blackwing - Sirocco the Dawn": 3, "Blackwing - Blizzard the Far North": 2,
      "Blackwing - Bora the Spear": 3, "Blackwing - Kalut the Moon Shadow": 3,
      "Blackwing - Vayu the Emblem of Honor": 2, "Black Whirlwind": 2, "Icarus Attack": 2,
      "Smashing Ground": 3, "Sakuretsu Armor": 2, "Compulsory Evacuation Device": 1,
      "Mind Control": 1,
    }),
    extra: cards({ ...SYNCHROS }),
  },
  lightsworn: {
    main: cards({
      ...STAPLES,
      "Ryko, Lightsworn Hunter": 2, "Lyla, Lightsworn Sorceress": 3, "Lumina, Lightsworn Summoner": 3,
      "Judgment Dragon": 2, "Wulf, Lightsworn Beast": 3, "Celestia, Lightsworn Angel": 2,
      "Garoth, Lightsworn Warrior": 3, "Jain, Lightsworn Paladin": 2, "Honest": 1,
      "Necro Gardna": 1, "Card Trooper": 2, "Solar Recharge": 3, "Charge of the Light Brigade": 1,
    }),
    extra: cards({ ...SYNCHROS }),
  },
};
