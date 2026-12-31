---
governs:
  - engine/**
why: rules belong to the card or the rulebook that owns them, so adding a card should not mean editing the engine
rejected:
  - one shared engine that knows every game's mechanics
  - generating card behaviour from rules text
  - stating printed facts inside card programs
---

# ADR-0005: each card is a small program on a core that knows no card

**Status**: proposed (trial)
**Date**: 2026-12-26

## Context

The owner wants as few mechanics as possible in the engine: ideally a vessel
that calls small per-card programs in the right order. The Python Force of Will
player in `src/ml/simulation/force_of_will.py` plays only cards without effects.
Adding effects there would grow one file with every card.

## Decision

Four layers, each importing only from those before it:

| Layer | Owns |
| --- | --- |
| `engine/core` | proposing, editing and committing events; pausing for a choice; seeded chance; replay |
| `engine/<game>` rulebook (`types`, `rules`, `play`, `game`) | turns, costs, battle, which effect applies first |
| `engine/<game>/effects.ts` | what many cards share: keywords, targets, verbs |
| `engine/<game>/cards` | one short program per card, importing only `effects.ts` |

The games are `fow` (Force of Will) and `ygo` (Yu-Gi-Oh!). The trial moved to
Yu-Gi-Oh! because the owner knows its rules best and can judge the result.

- A card never changes the board. It proposes events, other cards may edit them,
  and only the rulebook commits them.
- When several effects compete, the rulebook orders them. Load order never does.
- A game is its seed and the answers given so far. Replaying them is the save.
- The private card database owns printed facts. Programs never state them, and
  card text and images stay out of this repository.
- A card that has text but no program is refused, as ADR-0004 requires.
- `ygo/written-for.ts` holds a fingerprint of the text each program was written for.
  If the database text changes, the card is refused until someone rereads it.

## Rejected

- One shared engine for all games. The games disagree on what a turn, a cost and
  a battle are. Only the core is shared.
- Generating behaviour from rules text. A wrong guess would look like a card that
  works.
- Stating costs and sizes in the programs. Reprints change them, and two copies
  drift apart.

## What would reverse this

The core was frozen after ten chosen Yu-Gi-Oh! cards (`8d1f159`). Ten more were
then drawn at random from unseen awkward ones and added one commit at a time. If
cards keep forcing edits to `engine/core`, the split is wrong. Edits to the
rulebook are expected while whole parts of the rules are missing, and should
become rarer.

## Trial result (2026-12-26)

- The ten drawn cards changed `engine/core` zero times. One generic core change,
  `Writer.renew`, was made for Yu-Gi-Oh! before the freeze.
- Eight of the ten changed the rulebook. The largest added about 117 lines. Ten
  cards are too few to show whether that is becoming rarer.
- 102 set-up situations were played in this engine and in ygopro-core, run
  locally as a separate program. All 102 now end the same. In 25 of them the
  agreement is that both refuse a move. The comparison found three mistakes
  here, fixed in `3374b55`, `af04641` and `8796011`. None touched the core.
- One drawn card, a Fusion Monster, is still refused in real decks because the
  rulebook has no Fusion Summons.

### Second round

Ten more random Yu-Gi-Oh! cards, then ten random Force of Will cards, on the same
frozen core.

| | Yu-Gi-Oh! | Force of Will |
| --- | --- | --- |
| Cards that changed `engine/core` | 0 of 10 | 0 of 10 |
| Cards that changed the rulebook | 8 of 10 | 8 of 10 |
| Most lines one card added to the rulebook | 151 | 77 |

- The core half of the design held for 30 random cards in two games. The rulebook
  half did not improve: eight of ten changed it in every round, so these rounds
  do not show it becoming rarer.
- Yu-Gi-Oh! was compared with ygopro-core again: 265 of 266 situations end the
  same. The one that differs is a stolen Dharc destroyed by the thief's effect.
  ygopro lets the owner use its last effect; the printed text seems not to. No
  official ruling was checked. The comparison also found that a main phase ended
  too early when somebody responded, fixed in `182af3e`.
- `7c8e953` says ygopro does not allow Sari in the damage step. That was wrong
  and is fixed in `838fff7`.
- 716 of 14,522 Yu-Gi-Oh! cards can now be played, most of them because they have
  no effect text.
- Force of Will was checked against its rulebook only. Nothing else was
  compared with it, so its mistakes are less likely to have been caught.

Not built for Yu-Gi-Oh!: "missing the timing" inside an effect.

Not built for Force of Will: showing the other player what a search found, and
ordering cards, so Revolution text never switches on. Will is paid automatically.
Two readings are unconfirmed: how many counters a token copy of Tindalos has, and
what doubling ATK and DEF means.

### Fusion and Pendulum Summons (2026-12-27)

- Both were added without changing `engine/core`. The rulebook grew by about 130
  lines.
- A Fusion Monster's materials are read from its text only when every one is a
  quoted name. That is a printed fact, like the names a card mentions. Any other
  wording still needs a program.
- 775 of 14,522 Yu-Gi-Oh! cards can now be played, most of them still without
  effects. "Reaper on the Nightmare" is no longer refused.
- 306 of 307 situations end the same as in ygopro-core. The other is still Dharc.
- The comparison found that a Link Monster whose data gives a level of 0 could not
  be summoned. That is fixed.
- Not built: monsters that can stand in for a Fusion material, and Ritual Summons.

### Force of Will card data (2026-12-27)

- The Force of Will programs are now tied to the card list by a fingerprint of the
  text, as the Yu-Gi-Oh! ones are. A card with several printings goes by the last
  one in the list. All 20 programs were reread against that printing.
- Resonators with only keywords and stones that only produce will need no program,
  so real decks can be built. Compared card by card with the Python player, the two
  agree on every fact of the cards that both can play.
- Rulers with only [Tag] and resonators with [Barrier] are still played only by the
  Python player.

### Well-known Yu-Gi-Oh! cards (2026-12-30)

- 87 cards chosen because most players know them, not at random, so they say nothing
  about how often a new card changes the rulebook. `engine/core` did not change.
- They needed eight additions to the rulebook: turning a monster face-down, negating
  an attack, ending the Battle Phase early, piercing damage, a Special Summon that is
  not an effect, control until the End Phase, targets in several zones, and tests that
  apply only when a target is chosen.
- 865 of 14,522 Yu-Gi-Oh! cards can now be played, 120 of them with a program.
- 508 of 509 situations end the same as in ygopro-core. The other is still Dharc.
- "Tribute Summoned" is read from the monster's level. That stops being right once
  a card lowers how many tributes a monster needs.
- Left out because the engine cannot yet play them exactly: cards that lower ATK or DEF
  (nothing stops those at zero), cards that ask what an effect will do (Ash Blossom,
  Stardust Dragon, Solemn Warning), tokens (Scapegoat), and dice (Snipe Hunter).

### Both games read against their official rules (2026-12-30)

Each engine was read against its publisher's rules by a reviewer who had to prove every
difference with a run. `engine/core` did not change.

Force of Will, Comprehensive Rules 13.2, six differences fixed:

- A magic stone could be called after judgment (710.2).
- The second player started without a will coin (1119). It pays for one will of no
  colour. In Origin and Wanderer it should have a ruler's colour, which is not built.
- Any draw from an empty deck lost the game, not only one in the draw phase (1202.2).
- A ruler lost its counters, and stood up, as it went to the field or back (302.3).
- "Becomes 400/400" was applied before older bonuses, not over them (909.3g). A test
  here had expected the wrong answer. The example in 1129.4 settles it.
- A regalia had to wait a turn to be rested for its ability (905.3).

The Python player shares only the will coin, and has it now. A battle can by rule be
started with nothing to attack with (704.1). That has no use, so it is not offered.

Yu-Gi-Oh!, rulebook 10 and ygopro-core, six differences fixed:

- An answer from the other player at the end of the Battle Step now goes back to it.
- "Cannot attack" stops an attack already declared. "Cannot declare an attack" does not.
- A negated activation does not count for "You can only activate 1 per turn".
- The hand is cut to six again if a discard brings a card back.
- Players can respond after a replay has a new target.
- "Once per turn" starts again for a monster turned face-down and back up.

519 of 520 situations now end the same as in ygopro-core.

Open: whether a Counter Trap can answer a card activated during damage calculation.
ygopro allows it, and Konami's Damage Step page does not say. Extra Links are refused.

### The cards tournaments used in 2009 and 2010 (2026-12-30)

- 63 cards, the ones Konami's match reports of 2009 and 2010 name most often among
  those that could not be played. Of the different cards in a report, the engine can
  now play 72% on average in 2009 and 60% in 2010. It was 24% and 23%.
- `engine/core` did not change. The rulebook gained nine things: monsters that can come
  only one way, limits a material puts on the Synchro Monster, a Summon without
  tributes, a cost for a monster's own Summon, a trigger that answers a group once,
  targets that take in all that fit, a target count read from the cost, summoning
  face-down, and the turn each player last Special Summoned.
- One rule came out of a judge's ruling in a report (2010-02-27): a cost of sending a
  card to the graveyard cannot be paid if the card would be banished instead.
- 928 of 14,522 Yu-Gi-Oh! cards can now be played, 183 of them with a program.
- 715 of 716 situations end the same as in ygopro-core. The other is still Dharc.
- Left out until the engine can tell what an effect is about to do: Stardust Dragon,
  Starlight Road, Royal Oppression, Solemn Warning. Tokens are still missing (Gorz,
  Dandylion).

### A tournament final replayed (2026-12-30)

- Five more cards of 2010, among them Doomcaliber Knight, Fossil Dyna Pachycephalo and
  Mind Crush. The rulebook gained two things: effects that have to be activated, and
  declaring a card name. A name has to be one the engine can play.
- With them, the first duel of a championship final (2010-08-08) can be replayed as
  Konami reported it, eight turns long. It ends 8000 to 1700, as in the report. The
  replay uses real card facts, so it is kept with the private comparison.
- 933 cards can now be played, 188 with a program. 734 of 735 situations end the same as
  in ygopro-core.
- When two Doomcaliber Knights answer one effect, only the first one's negation counts.
  A ruling page kept by players says so, and ygopro-core agrees.

### Cards that answer what an effect is about to do (2026-12-31)

- An effect can now say what it is sure to destroy (`destroys`) and whether it includes a
  Special Summon (`summons`). Cards such as Stardust Dragon and Solemn Warning read that
  while the effect waits on the chain. Most effects get it from the word that does the
  destroying (`destroysTargets`, `destroysAll`), so there is nothing to keep in step.
- Rejected: working it out by running the effect in a copy of the duel. It would ask the
  players questions, and "sure to" is about the text, not about one outcome.
- An effect that says nothing would be missed without a sound. So every test duel watches
  for effects that destroy or summon without having said so, and fails.
- Tokens are made as a thing with its own facts and then summoned like any other monster,
  so whatever stops a Special Summon stops them too. One that leaves the field is gone.
- Negating an activation is now told apart from negating only the effect. After Scapegoat,
  a player may summon again in the first case and not in the second.
- Three rules were wrong and are fixed. A summon can be answered by one chain only. Nobody
  can act in a turn once what lasted for that turn has ended. A card whose effect in the
  hand is negated goes to the graveyard.
- With these nine cards came 21 others that tournaments used from 2011 on, such as
  Maxx "C", Droll & Lock Bird, Fiendish Chain and Forbidden Lance. 963 cards can now be
  played, 218 with a program. 951 of 953 situations end the same as in ygopro-core. Of the
  different cards in a match report, the engine can play 78% on average in 2009, 68% in
  2010 and 44% in 2011.
- Then the rulebook gained four things for six more cards: saying where an effect may take
  cards from (Ash Blossom, Ghost Belle), a limit that keeps being checked (Gozen Match,
  Rivalry of Warlords), the end of the Battle Phase (Evenly Matched), and columns
  (Infinite Impermanence). A spell or trap that stays now does so if only its effect was
  negated. A Summon that is forbidden once its materials have left no longer stops the
  duel with an error.
- 969 cards can now be played, 224 with a program. 990 of 993 situations end the same. The
  three others are Dharc, Anti-Spell Fragrance on a spell set the same turn, where we
  follow the text, and Jinzo used as material under Vanity's Emptiness. There ygopro-core
  finishes the Summon and we drop it, though the material is gone. No ruling was found.
- Still missing: "missing the timing", Super Polymerization, and declaring a kind of card.

### Third draw of ten random cards (2026-12-31)

- Ten more Yu-Gi-Oh! cards at random, after about 200 chosen ones, with the counting rule
  written first (experiment 0093). Four changed the rulebook, against 16 of 20 before, by 14
  lines at most, against 151. `engine/core` did not change.
- So the rulebook is settling, as the design hoped, though ten cards are few. The work has
  moved to the shared words in `effects.ts`: six of the ten added to them, 78 lines in all.
- The four rules: counters that any card can use, needing no tributes for a summon but not
  for a set, who summoned a monster that goes to the other side, and not being a target.
- 979 cards can now be played, 234 with a program. 1068 of 1073 situations end the same as in
  ygopro-core. The two new differences are choices: we do not let a card be activated to draw
  nothing, and a Union Monster destroyed together with its monster does not save it, as
  rulings for the English game say. In Japan it does.

## Consequences

This adds TypeScript to a Python and Go repository. It does not replace the
Python players or change the `Environment` interface, and it licenses no win-rate
claim: ADR-0004's Gate A still applies.
