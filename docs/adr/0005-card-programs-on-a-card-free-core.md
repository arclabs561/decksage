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

## Consequences

This adds TypeScript to a Python and Go repository. It does not replace the
Python players or change the `Environment` interface, and it licenses no win-rate
claim: ADR-0004's Gate A still applies.
