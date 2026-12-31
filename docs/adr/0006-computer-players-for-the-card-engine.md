---
governs:
  - engine/ai/**
why: a player that picks moves in one game must not be mistaken for evidence about which deck is better
rejected:
  - giving a player the full game state
  - searching decks, or reporting a simulated win rate as a deck's strength
  - look-ahead or learning before a short rule player
---

# ADR-0006: computer players for the card engine

**Status**: proposed (trial)
**Date**: 2026-12-31

## Context

The engine of [ADR-0005](0005-card-programs-on-a-card-free-core.md) plays whole
games: every choice is a list of legal options, a seed fixes the shuffles, and
the answers replay the game. The owner asked for computer players that play it
well, Yu-Gi-Oh! first.

## Decision

The goal is a player that makes good moves with a given deck. That is not the
"optimiser" of [ADR-0004](0004-simulation-based-deck-optimisation.md), which
changes decks. ADR-0004 allows no search over decks, no optimisation claim and no
user-facing win rate until its Gate A passes, and this record changes none of
that. A better player is at most a better pilot `P` for a later measurement.

- A player sees what `observe` returns for its seat and the options it is
  offered. It never sees the game, the seed or the other player's cards.
- Look-ahead works on copies of the game in which everything the player cannot
  see is dealt again: the other player's hand, deck and face-down cards, and the
  order of both decks. What is dealt does not depend on where those cards really
  are, and a test checks that.
- The other player's deck list is assumed known, which is a simplification. Their
  hidden cards that both players have seen, such as one searched for or a monster
  turned face-down, are remembered (experiment 0092). `engine/ygo/shown.ts` works
  that out from public moves only: when a card with that name turns up, it is taken
  to be the one that was seen, since nobody at the table could tell.
- Players are built in order: random, a short list of priorities, look-ahead.
  Each is measured against the one below it.
- A comparison plays every seed twice with the players swapped and the decks and
  seats unchanged. Settings are tuned on one range of seeds and the result is
  measured on another. Every result carries a 95% interval over pairs.

## What a result licenses

"Player A won `W` of `N` games against player B with these decks, at this commit
and card snapshot." Nothing about which deck is better, how either player would
do against a person, or how good a card is. The decks here are made from the
cards the engine can play; no card database row or card text is committed.

## Rejected

- Letting a player read the game directly. It would be stronger for the wrong
  reason, and every comparison with it would be void.
- One memory shared by both seats. Each seat of each game gets its own.
- Changing the engine to make re-dealing easy. The adapter gives every copy in a
  deck its own name and translates names, which needs nothing from the core.

## Consequences

- A copy costs a replay of the whole game so far, about 0.2 ms per past choice,
  so look-ahead is hundreds of times slower than the rule player. Copying a
  position instead is not a small change: the turn being played is held in a
  suspended generator, which cannot be copied.
- The rule player names particular cards. A new deck needs its cards looked at.
- The adapter depends on the core reading a card's stored name only through the
  rulebook. A test fails if a copy stops showing the player what the original did.
