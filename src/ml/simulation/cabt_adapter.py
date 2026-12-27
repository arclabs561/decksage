"""Pokémon adapter over `cabt`, the engine shipped for the Kaggle battle challenge.

`CabtEnvironment` plays one decision at a time; `CabtSimulator` runs batches of it.

Three limits are structural, not implementation gaps:

* Decks are 60 integer card ids, so a deck expressed as card names needs an
  explicit `card_ids` mapping. Without it the adapter refuses rather than
  guessing — a wrong mapping plays a different deck.
* Only one card pool is covered (the challenge format). `coverage` says so.
* The engine shuffles from its own clock and takes no seed, so a game cannot be
  replayed. `repeatable` is False and gate A's determinism check fails.
"""

from __future__ import annotations

from collections.abc import Sequence

from .contract import (
    BatchResult,
    Capabilities,
    DeckList,
    Game,
    GameOutcome,
    Refusal,
)
from .env import Decision, Option, OrderedPlayer, Player, play_batch


def _engine():
    """Import the engine lazily; absence is a refusal, not an exception."""
    try:
        from kaggle_environments.envs.cabt import cabt as cabt_module
        from kaggle_environments.envs.cabt.cg import game as game_module
    except Exception as exc:  # pragma: no cover - depends on the host
        return None, None, f"kaggle-environments not importable: {exc}"
    return game_module, cabt_module, ""


# The engine publishes no names for its option codes. These were read off the
# fields each code carries (13 has an attackId, 9 names a target in play, ...).
# An unlisted code keeps its number, so nothing is mislabelled silently.
_OPTION_KINDS = {
    0: "number",
    1: "yes",
    2: "no",
    3: "card",
    6: "energy",
    7: "play",
    8: "attach",
    9: "evolve",
    10: "ability",
    12: "retreat",
    13: "attack",
    14: "end",
    15: "skill",
}


def winner_of(result: int) -> str:
    """The engine reports the winning player's index: 0, 1, or 2 for a draw."""
    return {0: "a", 1: "b"}.get(result, "draw")


class CabtEnvironment:
    game = Game.POKEMON
    engine = "cabt (kaggle-environments)"
    repeatable = False
    delegated: tuple[str, ...] = ()

    def __init__(self) -> None:
        self._engine, _module, why = _engine()
        if self._engine is None:
            raise Refusal(self.game, "engine unavailable", why)
        self._open = False
        self._select: dict = {}

    def reset(self, deck_a: DeckList, deck_b: DeckList, seed: int) -> Decision | GameOutcome:
        ids_a, ids_b = _deck_ids(deck_a), _deck_ids(deck_b)
        self.close()
        obs, start = self._engine.battle_start(ids_a, ids_b)
        if obs is None:
            code = getattr(start, "errorType", "unknown")
            raise Refusal(self.game, "engine rejected a deck", f"error {code}")
        self._open = True
        return self._point(obs)

    def step(self, choice: Sequence[int]) -> Decision | GameOutcome:
        return self._point(self._engine.battle_select(list(choice)))

    def close(self) -> None:
        if self._open:
            self._engine.battle_finish()
            self._open = False

    def _point(self, obs: dict) -> Decision | GameOutcome:
        table = obs["current"]
        if table["result"] != -1:
            self.close()
            return GameOutcome(winner=winner_of(table["result"]), turns=table["turn"])
        select = obs["select"]
        options = tuple(
            Option(_OPTION_KINDS.get(o["type"], f"option_{o['type']}"), data=o)
            for o in select["option"]
        )
        return Decision(
            player=table["yourIndex"],
            kind=f"{select['type']}/{select['context']}",
            options=options,
            least=select["minCount"],
            most=min(select["maxCount"], len(options)),
            view=table,
        )


def simple_player() -> Player:
    """Builds the board first and attacks last, because attacking ends the turn."""
    return OrderedPlayer(
        ["evolve", "ability", "attach", "play", "yes", "*", "attack", "end", "retreat"],
        name="build-then-attack",
    )


def _deck_ids(deck: DeckList) -> list[int]:
    if not deck.card_ids:
        raise Refusal(
            Game.POKEMON,
            "deck has no card_id mapping",
            "cabt addresses cards by integer id; pass DeckList.card_ids",
        )
    missing = [name for name in deck.cards if name not in deck.card_ids]
    if missing:
        raise Refusal(Game.POKEMON, f"no id for {len(missing)} cards", f"first: {missing[0]}")
    ids: list[int] = []
    for name, count in deck.cards.items():
        ids.extend([deck.card_ids[name]] * count)
    if len(ids) != 60:
        raise Refusal(Game.POKEMON, f"deck has {len(ids)} cards, format needs 60")
    return ids


class CabtSimulator:
    game = Game.POKEMON
    engine = "cabt (kaggle-environments)"

    def capabilities(self) -> Capabilities:
        game_module, _module, why = _engine()
        return Capabilities(
            game=self.game,
            engine=self.engine,
            available=game_module is not None,
            licensed_for_service=False,  # asset terms are uncleared; see the report
            addressable_by="card_id",
            notes=(
                why or "engine importable",
                "one card pool (challenge format)",
                "needs an explicit name->id mapping in DeckList.card_ids",
                "takes no seed: games cannot be replayed",
            ),
        )

    def batch(self, deck_a: DeckList, deck_b: DeckList, games: int, seed: int = 0) -> BatchResult:
        env = CabtEnvironment()
        try:
            result = play_batch(
                env, deck_a, deck_b, [simple_player(), simple_player()], games, seed
            )
        finally:
            env.close()
        result.coverage["card_pool"] = "challenge format only"
        return result
