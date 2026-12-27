"""Per-game simulators behind one contract.

Each game needs its own engine, and each engine is at a different stage of
readiness. That is the reality this package encodes: a shared type system
(`contract`), one adapter per game, and a registry that refuses loudly instead
of returning a number nobody should trust.

    from ml.simulation import for_game, DeckList, Game

    sim = for_game(Game.POKEMON)
    result = sim.batch(deck_a, deck_b, games=40, seed=7)
    result.win_rate_a, result.status, result.coverage

To play a game one decision at a time, or with your own player, use
`environment(game)` with `simple_player(game)`, `RandomPlayer` or anything with
the same three members; `env.py` shows the loop.

`docs/simulation.md` says what each engine needs and what it leaves out.
"""

from __future__ import annotations

from collections.abc import Callable

from . import cabt_adapter, force_of_will, forge_adapter, ygopro_adapter
from .contract import (
    BatchResult,
    Capabilities,
    DeckList,
    Game,
    GameOutcome,
    Refusal,
    SimStatus,
    Simulator,
)
from .env import (
    Decision,
    EnginePlayer,
    Environment,
    FirstPlayer,
    Option,
    OrderedPlayer,
    Player,
    RandomPlayer,
    play,
    play_batch,
)


_ADAPTERS: dict[Game, type] = {
    Game.POKEMON: cabt_adapter.CabtSimulator,
    Game.MAGIC: forge_adapter.ForgeSimulator,
    Game.YUGIOH: ygopro_adapter.YgoProSimulator,
    Game.FORCE_OF_WILL: force_of_will.ForceOfWillSimulator,
}

_ENVIRONMENTS: dict[Game, type] = {
    Game.POKEMON: cabt_adapter.CabtEnvironment,
    Game.MAGIC: forge_adapter.ForgeEnvironment,
    Game.YUGIOH: ygopro_adapter.YgoProEnvironment,
    Game.FORCE_OF_WILL: force_of_will.ForceOfWillEnvironment,
}

_PLAYERS: dict[Game, Callable[[], Player]] = {
    Game.POKEMON: cabt_adapter.simple_player,
    Game.MAGIC: forge_adapter.simple_player,
    Game.YUGIOH: ygopro_adapter.simple_player,
    Game.FORCE_OF_WILL: force_of_will.simple_player,
}


def for_game(game: Game | str) -> Simulator:
    """Resolve the adapter for a game. Always returns one; it may refuse later."""
    return _ADAPTERS[Game(game)]()


def environment(game: Game | str) -> Environment:
    """A game to play one decision at a time. Raises `Refusal` if its engine is missing."""
    return _ENVIRONMENTS[Game(game)]()


def simple_player(game: Game | str) -> Player:
    """A fixed-priority player for one game: better than random, far from good."""
    return _PLAYERS[Game(game)]()


def capabilities() -> list[Capabilities]:
    return [cls().capabilities() for cls in _ADAPTERS.values()]


__all__ = [
    "BatchResult",
    "Capabilities",
    "Decision",
    "DeckList",
    "EnginePlayer",
    "Environment",
    "FirstPlayer",
    "Game",
    "GameOutcome",
    "Option",
    "OrderedPlayer",
    "Player",
    "RandomPlayer",
    "Refusal",
    "SimStatus",
    "Simulator",
    "capabilities",
    "environment",
    "for_game",
    "play",
    "play_batch",
    "simple_player",
]
