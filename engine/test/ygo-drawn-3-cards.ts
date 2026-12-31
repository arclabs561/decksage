// The third drawn cards with made-up numbers, and made-up cards to use them on.

import { drawn3 } from "../ygo/cards/drawn-3.ts";
import {
  cannotAttack, destroysAll, destroysTargets, field, forbid, linkWith, monster as monsterTarget, noSpecials, once, other,
  spellOrTrap, stays, synchro,
} from "../ygo/effects.ts";
import type { Entry } from "../ygo/rules.ts";
import type { Facts, Program, Setup } from "../ygo/types.ts";
import { CARDS as OLDER } from "./ygo-hands-cards.ts";
import { monster, spell, trap } from "./ygo-table.ts";

const of = (attribute: string, race: string, facts: Facts): Facts => ({ ...facts, attribute, race });

const FACTS: Readonly<Record<keyof typeof drawn3, Facts>> = {
  "Code A Ancient Ruins": spell("Code A Ancient Ruins", "Continuous"),
  "Magical Explosion": trap("Magical Explosion"),
  "Parsec, the Interstellar Dragon": monster("Parsec, the Interstellar Dragon", 8, 800, 800, "Effect"),
  "Backup Team": trap("Backup Team"),
  "Unauthorized Bootup Device":
    of("DARK", "Machine", monster("Unauthorized Bootup Device", 1, 500, 0, "Effect", "Union")),
  "Prime Material Falcon": of("WIND", "Winged Beast", monster("Prime Material Falcon", 5, 2200, 800, "Effect")),
  "Remote Rebirth": trap("Remote Rebirth"),
  "Dark Diviner": monster("Dark Diviner", 4, 2000, 1000, "Synchro", "Effect"),
  "Lightning, Dragon Ruler of Drafts":
    of("WIND", "Dragon", monster("Lightning, Dragon Ruler of Drafts", 3, 500, 1800, "Effect")),
  "Aurkus, Lightsworn Druid":
    of("LIGHT", "Beast-Warrior", monster("Aurkus, Lightsworn Druid", 3, 1200, 1800, "Effect")),
};

const card = (facts: Facts, program: Program = []): [string, Entry] => [facts.name, { facts, program }];

const OWN = new Map<string, Entry>([
  ...Object.entries<Program>(drawn3).map(([name, program]) => card(FACTS[name as keyof typeof drawn3], program)),
  card(monster("Alien Scout", 4, 1100, 1000, "Normal")),
  card(monster("Alien Giant", 4, 1900, 1000, "Normal")),
  card(monster("Alien Wall", 4, 1000, 1000, "Effect"), [forbid("destroy", (s, e) => e.id === s.self)]),
  card(spell("Vow", "Continuous"), stays({}, ...noSpecials((s, player) => player === s.you))),
  card(of("DARK", "Insect", monster("Beetle", 3, 900, 900, "Normal"))),
  card(of("LIGHT", "Insect", monster("Moth", 1, 300, 300, "Normal"))),
  card(monster("Dark Tuner", 1, 100, 100, "Normal", "Tuner")),
  card(of("LIGHT", "Fairy", monster("Light Tuner", 1, 100, 100, "Normal", "Tuner"))),
  card(of("LIGHT", "Dragon", monster("Star Eight", 8, 1500, 1500, "Normal"))),
  card(of("WIND", "Fairy", monster("Breeze", 4, 1300, 1000, "Normal"))),
  card(of("FIRE", "Dragon", monster("Ember", 4, 1300, 1000, "Normal"))),
  card(of("WIND", "Dragon", monster("Tempest, Dragon Ruler of Storms", 7, 2400, 2200, "Effect"))),
  card(of("LIGHT", "Warrior", monster("Lightsworn Page", 4, 1400, 1000, "Normal"))),
  // Destroys a spell or trap, or a monster, from the field.
  card(monster("Sweeper", 4, 1000, 1000, "Effect"),
    [{ kind: "use", effect: { targets: [spellOrTrap()], ...destroysTargets } }]),
  card(monster("Slayer", 4, 1000, 1000, "Effect"),
    [{ kind: "use", effect: { targets: [monsterTarget((s, _, id) => id !== s.self)], ...destroysTargets } }]),
  card(spell("Broom"), once({ targets: [spellOrTrap()], ...destroysTargets })),
  card(spell("Storm of Both"), once(destroysAll((c) =>
    [c.you, other(c.you)].flatMap((p) => [...field(c, p), ...field(c, p, "spell")]).filter((id) => id !== c.self)))),
  // One that points at a place of the other player's from the place both share.
  card({ ...monster("Pointer", 1, 1000, 0, "Link"), level: null, def: null, arrows: ["Top"] }, [linkWith(1)]),
  card(spell("Peace", "Continuous"), stays({}, ...cannotAttack(() => true))),
  card(monster("Mixed Synchro", 4, 1000, 1000, "Synchro"), [synchro()]),
  card(trap("Dud")),
  card(trap("Snipe"), once({ targets: [monsterTarget()], ...destroysTargets })),
]);
export const CARDS = new Map<string, Entry>([...OLDER, ...OWN]);

/** The new cards, with others that give them something to do in random duels. */
export const deck: Setup = {
  main: [
    ...Object.keys(drawn3).filter((name) => name !== "Dark Diviner").flatMap((name) => [name, name, name]),
    "Alien Scout", "Alien Giant", "Alien Giant", "Beetle", "Beetle", "Dark Tuner", "Dark Tuner", "Star Eight", "Breeze",
    "Tempest, Dragon Ruler of Storms", "Lightsworn Page", "Sweeper", "Slayer", "Broom", "Storm of Both",
    "Monster Reborn", "Pot of Greed", "Small", "Small",
  ],
  extra: ["Pointer", "Pointer", ...("Dark Diviner" in drawn3 ? ["Dark Diviner", "Dark Diviner"] : [])],
};
