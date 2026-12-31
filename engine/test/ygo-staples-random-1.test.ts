import { CARDS, deck } from "./ygo-staples-cards.ts";
import { randomDuels } from "./ygo-table.ts";

randomDuels(1, 20, CARDS, deck(0));
