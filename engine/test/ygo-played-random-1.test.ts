import { CARDS, deck } from "./ygo-played-cards.ts";
import { randomDuels } from "./ygo-table.ts";

randomDuels(1, 20, CARDS, deck(0));
