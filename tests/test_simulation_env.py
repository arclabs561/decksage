"""Step-by-step play: the loop every engine shares, and the engines when present.

The engine-backed tests skip unless the engine is installed; `docs/simulation.md`
says how. The rest needs nothing.
"""

from __future__ import annotations

import sys
from collections.abc import Sequence
from pathlib import Path

import pytest


PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT / "src"))

from ml.simulation import (
    Decision,
    DeckList,
    EnginePlayer,
    FirstPlayer,
    Game,
    GameOutcome,
    Option,
    OrderedPlayer,
    RandomPlayer,
    SimStatus,
    environment,
    for_game,
    play_batch,
    simple_player,
)
from ml.simulation.cabt_adapter import winner_of
from ml.simulation.ygopro_adapter import sum_fits


def need(game: Game) -> None:
    caps = for_game(game).capabilities()
    if not caps.available:
        pytest.skip(caps.notes[0])


A, B = DeckList(Game.MAGIC, {"A": 60}, "a"), DeckList(Game.MAGIC, {"B": 60}, "b")


class Toy:
    """Deck A wins, whoever holds it. Seat 0 is asked first, then seat 1."""

    game = Game.MAGIC
    engine = "toy"
    repeatable = True
    delegated: tuple[str, ...] = ()

    def __init__(self) -> None:
        self.starts: list[tuple[str, int]] = []
        self.engine_seats: list[list[int]] = []

    def reset(self, deck_a, deck_b, seed, engine_seats=()) -> Decision:
        self.winner = "a" if deck_a is A else "b"
        self.starts.append((deck_a.name, seed))
        self.engine_seats.append(list(engine_seats))
        self.asked = [seat for seat in (0, 1) if seat not in engine_seats]
        return self._next()

    def step(self, choice: Sequence[int]) -> Decision | GameOutcome:
        return self._next() if self.asked else GameOutcome(self.winner, 1)

    def close(self) -> None:
        pass

    def _next(self) -> Decision:
        return Decision(self.asked.pop(0), "toy", (Option("x"), Option("y")))


def test_a_choice_must_be_distinct_legal_and_the_right_length() -> None:
    point = Decision(0, "discard", tuple(Option("card") for _ in range(3)), least=1, most=2)
    assert point.check([2, 0]) == [2, 0]
    for wrong in ([], [0, 1, 2], [1, 1], [3], [-1]):
        with pytest.raises(ValueError):
            point.check(wrong)


def test_a_win_belongs_to_the_deck_in_either_seat() -> None:
    env = Toy()
    result = play_batch(env, A, B, [FirstPlayer(), FirstPlayer()], games=4, seed=9)
    assert (result.wins_a, result.wins_b) == (4, 0)
    assert env.starts == [("a", 9), ("b", 9), ("a", 10), ("b", 10)]


def test_the_engines_own_player_keeps_its_deck_when_seats_swap() -> None:
    env = Toy()
    play_batch(env, A, B, [EnginePlayer(), FirstPlayer()], games=2)
    assert env.engine_seats == [[0], [1]]


def test_a_crash_leaves_a_partial_result_that_says_where() -> None:
    class Broken(Toy):
        def step(self, choice):
            raise RuntimeError("lost the engine")

    result = play_batch(Broken(), A, B, [FirstPlayer(), FirstPlayer()], games=3)
    assert result.games == 0
    assert result.status is SimStatus.PARTIAL
    assert any("game 1" in note and "lost the engine" in note for note in result.notes)


def test_an_ordered_player_takes_the_kind_it_ranks_highest() -> None:
    player = OrderedPlayer(["attack", "*", "pass"])
    player.start(1)
    options = (Option("pass"), Option("odd"), Option("attack"), Option("pass"))
    assert player.choose(Decision(0, "act", options)) == [2]
    assert player.choose(Decision(0, "act", options[:2])) == [1]


def test_pokemon_result_is_the_index_of_the_winner() -> None:
    # The old adapter read 1 as "first player won", which credited every game to
    # the loser and called every win by player 0 a draw.
    assert [winner_of(n) for n in (0, 1, 2)] == ["a", "b", "draw"]


@pytest.mark.parametrize(
    ("levels", "target", "exact", "fits"),
    [
        ([4, 4], 8, True, True),
        ([4, 3], 8, True, False),
        ([4 | 2 << 16, 6], 8, True, True),  # a tuner that may count as 2
        ([5, 4], 8, False, True),
        ([5, 2], 8, False, False),
        ([8, 1], 8, False, False),  # one card more than the cost needs
    ],
)
def test_yugioh_level_sums(levels: list[int], target: int, exact: bool, fits: bool) -> None:
    assert sum_fits(levels, target, exact) is fits


def test_simple_player_beats_random_at_pokemon() -> None:
    need(Game.POKEMON)
    from kaggle_environments.envs.cabt import cabt

    ids = list(cabt.deck)
    deck = DeckList(
        Game.POKEMON,
        {str(i): ids.count(i) for i in ids},
        card_ids={str(i): i for i in ids},
    )
    env = environment(Game.POKEMON)
    result = play_batch(env, deck, deck, [simple_player(Game.POKEMON), RandomPlayer()], games=40)
    env.close()
    assert result.status is SimStatus.OK
    assert result.wins_a > result.wins_b


BEATDOWN = dict.fromkeys(
    (
        "Summoned Skull",
        "La Jinn the Mystical Genie of the Lamp",
        "Vorse Raider",
        "Gemini Elf",
        "Giant Rat",
        "Mystic Tomato",
        "Sangan",
        "Man-Eater Bug",
        "Fissure",
        "Smashing Ground",
        "Mystical Space Typhoon",
        "Mirror Force",
        "Pot of Greed",
        "Hane-Hane",
    ),
    3,
)


def test_yugioh_replays_a_seed_and_rewards_play() -> None:
    need(Game.YUGIOH)
    deck = DeckList(Game.YUGIOH, BEATDOWN)
    env = environment(Game.YUGIOH)
    players = [simple_player(Game.YUGIOH), RandomPlayer()]
    first = play_batch(env, deck, deck, players, games=10)
    again = play_batch(env, deck, deck, players, games=10)
    env.close()
    assert first.status is SimStatus.OK
    assert first.outcomes == again.outcomes
    assert first.wins_a > first.wins_b


@pytest.mark.slow
def test_magic_spells_can_target_what_the_card_allows() -> None:
    need(Game.MAGIC)
    seen = []

    class Watch(RandomPlayer):
        def choose(self, decision: Decision) -> list[int]:
            choice = super().choose(decision)
            seen.append((decision, choice))
            return choice

    # Abrade: 3 damage to a creature, or destroy an artifact.
    red = DeckList(Game.MAGIC, {"Mountain": 24, "Abrade": 20, "Ornithopter": 16})
    bare = DeckList(Game.MAGIC, {"Mountain": 40, "Abrade": 20})
    env = environment(Game.MAGIC)
    try:
        nothing = play_batch(env, bare, bare, [Watch(), Watch()], games=2)
        assert nothing.status is SimStatus.OK
        labels = [o.label for d, _ in seen for o in d.options]
        assert not any("Abrade" in label for label in labels if "discard" not in label.lower())
        seen.clear()
        play_batch(env, red, red, [Watch(), Watch()], games=2)
        modes = [d for d, _ in seen if d.kind == "mode"]
        assert modes and all(len(d.options) == 2 for d in modes)
        aimed = {o.kind for d, _ in seen if d.kind == "target" for o in d.options}
        assert {"mine", "theirs"} <= aimed
        seen.clear()
        blue = DeckList(Game.MAGIC, {"Island": 24, "Counterspell": 20, "Ornithopter": 16})
        play_batch(env, blue, blue, [Watch(), Watch()], games=2)
        countered = [o.label for d, _ in seen if d.kind == "target" for o in d.options]
        assert "Ornithopter" in countered
    finally:
        env.close()
