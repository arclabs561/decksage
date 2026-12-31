import { CARDS, deck } from "./ygo-played-cards.ts";
import { randomDuels } from "./ygo-table.ts";

randomDuels(49, 68, CARDS, deck(4));
