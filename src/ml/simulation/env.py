"""Step-by-step play: one decision at a time, for every game.

`contract.Simulator` answers "who won N games". This module is the layer below:
an `Environment` stops at each decision, names whose it is and what is legal,
and waits for a choice.

    env = environment(Game.POKEMON)
    players = [RandomPlayer(), RandomPlayer()]
    point = env.reset(deck_a, deck_b, seed=7)
    while isinstance(point, Decision):
        point = env.step(players[point.player].choose(point))
    point.winner

Three things an environment has to be honest about:

* `repeatable`: whether the same decks, seed and choices replay the same game.
  An engine that shuffles from its own clock cannot promise that, and nothing
  paired by seed may be computed from it.
* `delegated`: decisions the engine takes itself instead of asking. A player
  that is never asked about blocking is not playing the whole game.
* `Decision.view` holds what the deciding player may see, never the whole table.
"""

from __future__ import annotations

import random
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Any, Protocol, runtime_checkable

from .contract import BatchResult, DeckList, Game, GameOutcome, Refusal, SimStatus, Timer


MAX_DECISIONS = 20_000


@dataclass(frozen=True)
class Option:
    kind: str
    """What sort of act this is, in the engine's own vocabulary: "attack", "pass"."""
    label: str = ""
    data: Mapping[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class Decision:
    """A point where the game waits for one player.

    A choice is a list of distinct option indexes, between `least` and `most` long.
    """

    player: int  # 0 plays deck_a, 1 plays deck_b
    kind: str
    options: tuple[Option, ...]
    least: int = 1
    most: int = 1
    view: Mapping[str, Any] = field(default_factory=dict)

    def check(self, choice: Sequence[int]) -> list[int]:
        picked = list(choice)
        if len(set(picked)) != len(picked):
            raise ValueError(f"option chosen twice: {picked}")
        if not self.least <= len(picked) <= self.most:
            raise ValueError(f"{len(picked)} chosen, need {self.least} to {self.most}")
        if any(not 0 <= i < len(self.options) for i in picked):
            raise ValueError(f"no such option in {picked}; there are {len(self.options)}")
        return picked


@runtime_checkable
class Environment(Protocol):
    game: Game
    engine: str
    repeatable: bool
    delegated: tuple[str, ...]

    def reset(self, deck_a: DeckList, deck_b: DeckList, seed: int) -> Decision | GameOutcome: ...

    def step(self, choice: Sequence[int]) -> Decision | GameOutcome: ...

    def close(self) -> None: ...


@runtime_checkable
class Player(Protocol):
    name: str

    def start(self, seed: int) -> None: ...

    def choose(self, decision: Decision) -> list[int]: ...


class FirstPlayer:
    """Always takes the first legal options. A floor, and a smoke test."""

    name = "first"

    def start(self, seed: int) -> None:
        pass

    def choose(self, decision: Decision) -> list[int]:
        return list(range(max(decision.least, min(1, decision.most))))


class RandomPlayer:
    """Uniform over how many to choose, then over which."""

    name = "random"

    def __init__(self) -> None:
        self._rng = random.Random(0)

    def start(self, seed: int) -> None:
        self._rng = random.Random(seed)

    def choose(self, decision: Decision) -> list[int]:
        count = self._rng.randint(decision.least, decision.most)
        return self._rng.sample(range(len(decision.options)), count)


class EnginePlayer:
    """Stands for the engine's own player. The engine is told its seat and never asks it.

    Only for an environment whose `reset` takes `engine_seats`.
    """

    name = "engine"

    def start(self, seed: int) -> None:
        pass

    def choose(self, decision: Decision) -> list[int]:
        raise RuntimeError(f"the engine asked its own player about {decision.kind!r}")


class OrderedPlayer(RandomPlayer):
    """Takes the kind of act it ranks highest, and breaks ties at random.

    `order` lists option kinds from most to least wanted. `"*"` holds the place of
    every kind not listed; without it, those come last.
    """

    def __init__(self, order: Sequence[str], name: str = "ordered") -> None:
        super().__init__()
        self.name = name
        self._rank = {kind: i for i, kind in enumerate(order)}
        self._other = self._rank.get("*", len(self._rank))

    def choose(self, decision: Decision) -> list[int]:
        ranks = [self._rank.get(o.kind, self._other) for o in decision.options]
        if len(set(ranks)) <= 1:
            return super().choose(decision)
        shuffled = self._rng.sample(range(len(ranks)), len(ranks))
        count = max(decision.least, min(1, decision.most))
        return sorted(shuffled, key=lambda i: ranks[i])[:count]


def play(
    env: Environment, decks: Sequence[DeckList], players: Sequence[Player], seed: int
) -> GameOutcome:
    """One game. `players[0]` holds `decks[0]`."""
    for seat, player in enumerate(players):
        player.start(seed * 2 + seat)
    engine_seats = [i for i, player in enumerate(players) if isinstance(player, EnginePlayer)]
    if engine_seats:
        point = env.reset(decks[0], decks[1], seed, engine_seats=engine_seats)  # type: ignore[call-arg]
    else:
        point = env.reset(decks[0], decks[1], seed)
    for _ in range(MAX_DECISIONS):
        if isinstance(point, GameOutcome):
            return point
        point = env.step(point.check(players[point.player].choose(point)))
    if isinstance(point, GameOutcome):
        return point
    return GameOutcome(winner="draw", reason=f"stopped after {MAX_DECISIONS} decisions")


_FLIP = {"a": "b", "b": "a", "draw": "draw"}


def play_batch(
    env: Environment,
    deck_a: DeckList,
    deck_b: DeckList,
    players: Sequence[Player],
    games: int,
    seed: int = 0,
) -> BatchResult:
    """`games` games, swapping seats every game so that going first cancels out.

    Player and deck stay together: `players[0]` always holds `deck_a`.
    """
    timer = Timer()
    outcomes: list[GameOutcome] = []
    notes = [f"players: {players[0].name} (a) against {players[1].name} (b)"]
    for number in range(games):
        swapped = number % 2 == 1
        decks, seats = (deck_a, deck_b), tuple(players)
        if swapped:
            decks, seats = decks[::-1], seats[::-1]
        try:
            # Consecutive games share a seed, so each pair differs by seat alone.
            result = play(env, decks, seats, seed + number // 2)
        except Refusal:
            raise
        except Exception as exc:
            notes.append(f"stopped at game {number + 1}: {type(exc).__name__}: {str(exc)[:160]}")
            break
        if swapped:
            result = GameOutcome(_FLIP[result.winner], result.turns, result.reason)
        outcomes.append(result)
    winners = [o.winner for o in outcomes]
    unfinished = sum((o.reason or "").startswith("stopped after") for o in outcomes)
    if unfinished:
        notes.append(f"{unfinished} games hit the decision limit and count as draws")
    if not env.repeatable:
        notes.append("the engine shuffles for itself: the seed fixes the players, not the game")
    if env.delegated:
        notes.append("the engine decides: " + ", ".join(env.delegated))
    whole = len(outcomes) == games and not unfinished
    return BatchResult(
        game=env.game,
        deck_a=deck_a,
        deck_b=deck_b,
        games=len(outcomes),
        wins_a=winners.count("a"),
        wins_b=winners.count("b"),
        draws=winners.count("draw"),
        outcomes=outcomes,
        status=SimStatus.OK if whole else SimStatus.PARTIAL,
        engine=env.engine,
        seed=seed,
        wall_ms=timer.ms(),
        notes=notes,
        coverage={"policy": f"{players[0].name} / {players[1].name}"},
    )
