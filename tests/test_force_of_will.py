"""Force of Will rules, on made-up cards. Section numbers are Comprehensive Rules 13.2."""

from __future__ import annotations

import sys
from collections.abc import Callable
from pathlib import Path

import pytest


PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT / "src"))

from ml.simulation import (
    Decision,
    DeckList,
    Game,
    GameOutcome,
    RandomPlayer,
    Refusal,
    play_batch,
)
from ml.simulation.force_of_will import (
    Card,
    CardFacts,
    ForceOfWillEnvironment,
    Piece,
    Side,
    payment,
    read_card,
)


def resonator(name: str, cost: str, attack: int, defense: int, *text: str) -> dict:
    return {
        "name": name,
        "type": ["Resonator"],
        "cost": cost,
        "ATK": str(attack),
        "DEF": str(defense),
        "abilities": list(text),
    }


def other(name: str, kind: str, *text: str) -> dict:
    return {
        "name": name,
        "type": [kind],
        "cost": "",
        "ATK": "",
        "DEF": "",
        "abilities": list(text),
    }


RECORDS = [
    resonator("Runner", "{W}", 500, 100, "[Swiftness] (This card can attack at once.)"),
    resonator("Wall", "{W}", 200, 600),
    resonator("Fencer", "{W}", 600, 100, "[Swiftness], [First Strike]"),
    resonator("Lancer", "{W}", 1000, 100, "[Swiftness]", "[Pierce]"),
    resonator("Bird", "{W}", 300, 100, "[Flying]", "[Swiftness]"),
    resonator("Hunter", "{W}", 700, 700, "[Swiftness]", "[Target Attack]"),
    resonator("Ambusher", "{W}", 300, 300, "[Quickcast]"),
    resonator("Slow", "{W}", 400, 400),
    resonator("Talker", "{W}", 100, 100, "[Enter] >>> Draw a card."),
    resonator("Changed", "{W}", 100, 100),
    resonator("Changed", "{W}", 200, 100),
    other("Light Magic Stone", "Basic Magic Stone"),
    other("Fire Magic Stone", "Basic Magic Stone", "{Rest}: Produce {U}."),
    other(
        "Twin Stone",
        "Special Magic Stone",
        "This card has the light magic stone type and the fire magic stone type.",
        "{Rest}: Produce {W} or {R}.",
    ),
    other("One", "Ruler", "[Tag] (Pair)"),
    other("Two", "Ruler", "[Tag] (Pair)"),
    other("Three", "Ruler", "[Tag] (Else)"),
    other("One", "J-Ruler", "[Enter] >>> Win."),
    other("Loud", "Ruler", "[Judgment] {W}"),
]
FACTS = CardFacts(RECORDS)
CARDS = FACTS.playable()
SIDE = {"Light Magic Stone": 12, "One": 1, "Two": 1}


def deck(**cards: int) -> DeckList:
    return DeckList(Game.FORCE_OF_WILL, cards | SIDE, "test")


def whole(name: str) -> DeckList:
    """Forty copies of one card, which only a test may build."""
    return DeckList(Game.FORCE_OF_WILL, {name: 40} | SIDE, name)


class Loose(CardFacts):
    """Card facts without the limit of four."""

    def deck(self, deck):
        sizes = {"resonator": [], "stone": [], "ruler": []}
        for name, count in deck.cards.items():
            sizes[self._cards[name].kind] += [self._cards[name]] * count
        return sizes["resonator"], sizes["stone"], sizes["ruler"]


Script = Callable[[Decision], str]


def pick(point: Decision, wanted: str) -> list[int]:
    kinds = [o.kind for o in point.options]
    if point.kind in ("mulligan", "discard"):
        return list(range(point.least))
    return [kinds.index(wanted)] if wanted in kinds else [0]


def run(a: str, b: str, script: Script, seed: int = 0, first: int = 0):
    """Plays one-card decks by `script`; yields every decision and the outcome."""
    env = ForceOfWillEnvironment(Loose(RECORDS))
    point = env.reset(whole(a), whole(b), seed)
    while isinstance(point, Decision) and point.player != first:
        seed += 1  # the first question goes to whoever plays first
        point = env.reset(whole(a), whole(b), seed)
    while isinstance(point, Decision):
        yield point
        point = env.step(pick(point, script(point)))
    yield point


def test_supported_cards_are_read_and_the_rest_say_why() -> None:
    assert CARDS["Hunter"].keywords == {"Swiftness", "Precision"}
    assert CARDS["Fencer"].keywords == {"Swiftness", "First Strike"}
    assert CARDS["Fire Magic Stone"].produces == {"R"}  # the name, not the misprint
    assert CARDS["Twin Stone"].produces == {"W", "R"}
    assert not {"Talker", "Changed", "Loud"} & set(CARDS)
    with pytest.raises(Refusal) as refused:
        FACTS.deck(deck(Talker=4, Changed=4, Nobody=4))
    hint = refused.value.hint
    assert "Talker: text not supported" in hint
    assert "Changed: its printings disagree" in hint
    assert "Nobody: no such card" in hint


@pytest.mark.parametrize(
    "text",
    ["[Flying] as long as you control a Fairy.", "[Drain]", "{W}: [Flying]", "Draw a card."],
)
def test_a_keyword_inside_other_text_is_not_a_keyword(text: str) -> None:
    assert isinstance(read_card(resonator("X", "{W}", 1, 1, text)), str)


def test_deck_building_limits() -> None:  # [402]
    legal = {"Runner": 4, "Wall": 4, "Fencer": 4, "Lancer": 4, "Bird": 4}
    with pytest.raises(Refusal, match="20 cards"):
        FACTS.deck(deck(**legal))
    with pytest.raises(Refusal, match="5 copies"):
        FACTS.deck(deck(Runner=5))
    more = [resonator(f"Extra {i}", "{W}", 100, 100) for i in range(5)]
    facts = CardFacts(RECORDS + more)
    cards = legal | {f"Extra {i}": 4 for i in range(5)}
    main, stones, rulers = facts.deck(deck(**cards))
    assert (len(main), len(stones), len(rulers)) == (40, 12, 2)
    for pair in ({"One": 1}, {"One": 1, "Three": 1}):  # [1145.2c]
        with pytest.raises(Refusal, match="two different rulers"):
            facts.deck(DeckList(Game.FORCE_OF_WILL, cards | {"Light Magic Stone": 12} | pair))


def test_paying_keeps_the_flexible_stone() -> None:
    light, fire, twin = (CARDS[n] for n in ("Light Magic Stone", "Fire Magic Stone", "Twin Stone"))
    white = Card("x", "resonator", cost=("W",))
    assert payment(white, [twin, light]) == [1]
    both = Card("x", "resonator", cost=("R", "W"))
    assert payment(both, [twin, light]) == [0, 1]
    assert payment(both, [light, light]) is None
    assert payment(Card("x", "resonator", cost=("W",), generic=2), [light, fire]) is None
    assert payment(Card("x", "resonator", cost=("W",), generic=1), [twin, light, fire]) == [1, 2]


def test_the_opening_turns() -> None:  # [405, 502.1, 503.1, 710]
    points = [p for p in run("Slow", "Slow", lambda p: "stone") if isinstance(p, Decision)]
    assert [p.kind for p in points[:2]] == ["mulligan", "mulligan"]
    assert [p.player for p in points[:2]] == [0, 1]
    first = points[2]
    assert first.view["turn"] == 1 and first.view["me"]["hand_size"] == 5  # no draw
    second = next(p for p in points if p.view["turn"] == 2)
    assert second.player == 1 and second.view["me"]["hand_size"] == 6
    called = [p for p in points if p.view["turn"] == 1 and p.view["me"]["stones"]]
    assert called and all(o.kind != "stone" for p in called for o in p.options)
    third = [p for p in points if p.view["turn"] == 3 and p.view["phase"] == "main"]
    assert all(not r["rested"] for r in third[0].view["me"]["rulers"])


def test_the_second_player_has_a_will_coin_that_pays_once() -> None:  # [1119]
    points = [p for p in run("Slow", "Slow", lambda p: "stone") if isinstance(p, Decision)]
    assert [points[2].view[who]["will_coin"] for who in ("me", "opponent")] == [False, True]

    slow, colourless = CARDS["Slow"], Card("Any", "resonator", generic=1)
    side = Side([], [], [], coin=True)
    assert not side.pay(slow, really=True) and side.coin  # it has no colour
    side.stones = [Piece(CARDS["Light Magic Stone"], 0)]
    assert side.pay(slow, really=True) and side.coin  # stones go first
    assert side.stones[0].rested
    assert side.pay(colourless, really=True) and not side.coin
    assert not side.pay(colourless)


def aggressive(point: Decision) -> str:
    """Player 0 plays and attacks the player; player 1 only builds and blocks."""
    kinds = {o.kind for o in point.options}
    if point.kind == "block":
        return "block"
    if point.kind == "attack":
        return "attack player"
    order = ["stone", "resonator"] + (["battle"] if point.player == 0 else [])
    return next((k for k in order if k in kinds), "pass")


def lives(points) -> list[int]:
    """Life of player 1 as it changes."""
    seen = [4000]
    for p in points:
        if isinstance(p, Decision):
            life = p.view["opponent" if p.player == 0 else "me"]["life"]
            if life != seen[-1]:
                seen.append(life)
    return seen


def test_swiftness_attacks_on_the_turn_it_arrives() -> None:  # [803.3]
    def turn_of_first_battle(card: str) -> int:
        return next(
            p.view["turn"]
            for p in run(card, "Slow", aggressive)
            if isinstance(p, Decision) and any(o.kind == "battle" for o in p.options)
        )

    assert turn_of_first_battle("Runner") == 1
    assert turn_of_first_battle("Slow") == 3


def test_an_unblocked_attack_costs_life_and_ends_the_game() -> None:
    points = list(run("Bird", "Slow", aggressive))  # nothing on the ground blocks [Flying]
    assert not any(isinstance(p, Decision) and p.kind == "block" for p in points)
    assert lives(points)[1] == 3700
    assert points[-1] == GameOutcome("a", points[-1].turns, "no life left")


def after_first_block(card: str, wall: str):
    """Both boards and the defender's life, at the first decision after the first block."""
    env = ForceOfWillEnvironment(Loose(RECORDS))
    seed = 0
    while env.reset(whole(card), whole(wall), seed).player != 1:  # the defender goes first
        seed += 1
    point = env.reset(whole(card), whole(wall), seed)
    blocked = False
    while isinstance(point, Decision):
        if blocked and point.view["battle"] is None:
            me, foe = point.view["me"], point.view["opponent"]
            return (me, foe) if point.player == 0 else (foe, me)
        choice = pick(point, aggressive(point))
        blocked = blocked or (point.kind == "block" and point.options[choice[0]].kind == "block")
        point = env.step(choice)
    raise AssertionError("no block happened")


@pytest.mark.parametrize(
    ("attacker", "blocker", "attacker_dies", "blocker_dies", "life"),
    [
        ("Runner", "Wall", True, False, 4000),
        ("Runner", "Slow", True, True, 4000),
        ("Fencer", "Wall", False, True, 4000),  # [First Strike] kills before it is hit back
        ("Lancer", "Wall", True, True, 3600),  # [Pierce]: 1000 less the wall's 600
    ],
)
def test_blocked_battles(
    attacker: str, blocker: str, attacker_dies: bool, blocker_dies: bool, life: int
) -> None:  # [805, 806, 1103]
    attacking, defending = after_first_block(attacker, blocker)
    assert (attacker in attacking["graveyard"]) is attacker_dies
    assert (blocker in defending["graveyard"]) is blocker_dies
    assert defending["life"] == life


def test_only_precision_attacks_a_recovered_resonator() -> None:  # [1415]
    def targets_recovered(card: str) -> bool:
        for p in run(card, "Wall", aggressive):
            if isinstance(p, Decision) and p.kind == "attack" and p.player == 0:
                for o in p.options:
                    if o.kind == "attack resonator":
                        if not p.view["opponent"]["field"][o.data["target"]]["rested"]:
                            return True
        return False

    assert targets_recovered("Hunter")
    assert not targets_recovered("Runner")


def test_quickcast_is_offered_on_the_opponents_turn() -> None:  # [1112]
    def offered(card: str) -> bool:
        return any(
            isinstance(p, Decision)
            and not p.view["my_turn"]
            and any(o.kind == "resonator" for o in p.options)
            for p in run(card, "Slow", lambda p: "stone")
        )

    assert offered("Ambusher")
    assert not offered("Slow")


def test_doing_nothing_loses_by_running_out_of_cards() -> None:  # [1202]
    end = list(run("Slow", "Slow", lambda p: "pass"))[-1]
    # Player 1 draws from turn 2, so its 35 cards run out before player 0's.
    assert end == GameOutcome("a", 2 * 36, "no card left to draw")


def test_hand_is_cut_to_seven_and_the_opponents_hand_stays_hidden() -> None:  # [505]
    points = [p for p in run("Slow", "Slow", lambda p: "pass") if isinstance(p, Decision)]
    discards = [p for p in points if p.kind == "discard"]
    assert discards and all(len(p.options) - p.least == 7 for p in discards)
    assert all("hand" not in p.view["opponent"] for p in points)


def test_a_seed_replays_the_same_game() -> None:
    env = ForceOfWillEnvironment(Loose(RECORDS))
    decks = whole("Runner"), whole("Wall")
    first = play_batch(env, *decks, [RandomPlayer(), RandomPlayer()], games=6, seed=3)
    again = play_batch(env, *decks, [RandomPlayer(), RandomPlayer()], games=6, seed=3)
    assert first.outcomes == again.outcomes
    assert len({o.turns for o in first.outcomes}) > 1
