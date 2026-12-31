import { CARDS, deck } from "./ygo-played-cards.ts";
import { randomDuels } from "./ygo-table.ts";

randomDuels(13, 32, CARDS, deck(1));
