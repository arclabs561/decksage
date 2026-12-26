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
| `engine/fow` rulebook (`types`, `rules`, `play`) | turns, costs, battle, which effect applies first |
| `engine/fow/effects.ts` | what many cards share: keywords, targets, verbs |
| `engine/fow/cards` | one short program per card, importing only `effects.ts` |

- A card never changes the board. It proposes events, other cards may edit them,
  and only the rulebook commits them.
- When several effects compete, the rulebook orders them. Load order never does.
- A game is its seed and the answers given so far. Replaying them is the save.
- The private card database owns printed facts. Programs never state them, and
  card text and images stay out of this repository.
- A card that has text but no program is refused, as ADR-0004 requires.

## Rejected

- One shared engine for all games. The games disagree on what a turn, a cost and
  a battle are. Only the core is shared.
- Generating behaviour from rules text. A wrong guess would look like a card that
  works.
- Stating costs and sizes in the programs. Reprints change them, and two copies
  drift apart.

## What would reverse this

The core was frozen after ten chosen cards. Ten more are then drawn at random
from unseen awkward ones and added one commit at a time. If those keep forcing
edits to `engine/core`, the split is wrong. Edits to the rulebook are expected
while whole parts of the rules are missing, and should become rarer.

## Consequences

This adds TypeScript to a Python and Go repository. It does not replace the
Python players or change the `Environment` interface, and it licenses no win-rate
claim: ADR-0004's Gate A still applies.
