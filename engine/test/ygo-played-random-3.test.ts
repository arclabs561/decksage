import { CARDS, deck } from "./ygo-played-cards.ts";
import { randomDuels } from "./ygo-table.ts";

randomDuels(25, 44, CARDS, deck(2));
