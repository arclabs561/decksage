"""Runs the reported rule differences inside Eternal Duelist Soul and says whether the game bears them out.

Usage: python3 engine/ai/eds/check.py path/to/eds.gba

The ROM is the reader's own copy and is only read. It must be the GBA USA release (SHA-1 510fbba2...). Screenshots and
the built library go to data-local/eds-harness/, which git ignores. Boards are set up by writing the game's memory,
so each check shows what the game does with that board, not how often such a board comes up.
"""

import os
import sys

import duel
import spells
from emulator import Emulator


SCRATCH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "../../../data-local/eds-harness"
)
# Card ids, alphabetical in this game. The three monsters with no effect are picked for their attack.
DARK_HOLE, FISSURE, SOLITUDE = 147, 230, 649
TOMOZAURUS, HANIWA, PHANTOM, WARRIOR = 728, 313, 298, 499  # 500 attack each; Solitude has 1050
MINE, THEIRS = 0, 1


def first_duel(e):
    """From power-on: new game, the opening talk, then the first decision of the first duel."""
    e.run(900)
    for keys, times, wait in [
        ("start", 1, 120),
        ("start", 1, 200),
        ("a", 2, 200),
        ("a", 16, 90),
        ("", 1, 200),
        ("a", 20, 90),
        ("", 1, 200),
        ("b", 2, 90),
        ("b", 2, 120),
    ]:
        for _ in range(times):
            e.press(keys, wait=wait) if keys else e.run(wait)


def activate(e, card, mine, theirs):
    """Activates `card` from the last hand slot onto the given boards; returns each change of either graveyard."""
    hand = duel.pile(e, MINE, "hand")
    hand[5] = card
    duel.set_hand(e, MINE, hand)
    for serial, (side, zone, monster) in enumerate(
        [(MINE, z, m) for z, m in mine] + [(THEIRS, z, m) for z, m in theirs]
    ):
        duel.place(e, side, zone, monster, 100 + serial)
    e.run(30)
    for keys in ("a", "right", "right"):  # open the card's menu and move to "Activate"
        e.press(keys, wait=60)
    changes, last = [], ([], [])
    e.run(4, "a")
    for frame in range(1500):
        e.run(1)
        now = (duel.pile(e, MINE, "grave"), duel.pile(e, THEIRS, "grave"))
        if now != last:
            changes.append((frame, *now))
            last = now
    return changes


def end_turn_holding(e, count):
    """Ends the turn with `count` cards; returns (turn count, cards still held) after the game has settled."""
    duel.set_hand(e, MINE, [TOMOZAURUS] * count)
    e.run(30)
    e.press("b", wait=90)
    e.press("a", wait=900)
    e.screenshot(os.path.join(SCRATCH, f"hand-{count}.png"))
    return duel.turn(e)[0], len(duel.pile(e, MINE, "hand"))


def report(name, holds, saw):
    print(f"{'confirmed' if holds else 'CONTRADICTED'}  {name}: {saw}", flush=True)
    return holds


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    os.makedirs(SCRATCH, exist_ok=True)
    e = Emulator(os.path.abspath(sys.argv[1]), os.path.abspath(SCRATCH))
    first_duel(e)
    e.screenshot(os.path.join(SCRATCH, "first-turn.png"))
    start = e.save()
    if duel.life(e, MINE) != 8000 or duel.turn(e)[:2] != (0, MINE):
        sys.exit("did not reach the first turn of a duel; see " + SCRATCH + "/first-turn.png")

    hand, deck = (len(duel.pile(e, MINE, p)) for p in ("hand", "deck"))
    results = [
        report(
            "first player draws",
            (hand, deck) == (6, 34),
            f"{hand} in hand, {deck} in deck on turn one",
        )
    ]

    for name, board, gone in [
        ("tied, one order", [(1, TOMOZAURUS), (2, SOLITUDE), (3, HANIWA)], TOMOZAURUS),
        ("tied, swapped", [(1, HANIWA), (2, SOLITUDE), (3, TOMOZAURUS)], HANIWA),
        ("control, stronger first", [(1, SOLITUDE), (2, TOMOZAURUS), (4, HANIWA)], TOMOZAURUS),
    ]:
        e.load(start)
        grave = activate(e, FISSURE, [], board)[-1][2]
        results.append(
            report(
                f"fissure, {name}", grave == [gone], f"their graveyard {grave}, expected [{gone}]"
            )
        )

    e.load(start)
    changes = activate(
        e, DARK_HOLE, [(1, PHANTOM), (3, WARRIOR)], [(1, TOMOZAURUS), (2, SOLITUDE), (3, HANIWA)]
    )
    mine, theirs = [PHANTOM, WARRIOR, DARK_HOLE], [TOMOZAURUS, SOLITUDE, HANIWA]
    order = [(len(a), len(b)) for _, a, b in changes if a or b]
    expected = [(0, 1), (0, 2), (0, 3), (1, 3), (2, 3), (3, 3)]
    results.append(
        report(
            "dark hole, one at a time, theirs first",
            order == expected and changes[-1][1:] == (mine, theirs),
            f"(mine, theirs) in graveyards {order} at frames {[f for f, a, b in changes if a or b]}",
        )
    )

    for count, stays in [(8, True), (6, False)]:
        e.load(start)
        turn, held = end_turn_holding(e, count)
        results.append(
            report(
                f"hand limit, {count} cards",
                (turn == 0) == stays and held == count,
                f"turn count {turn}, {held} held" + (", see the screenshot" if stays else ""),
            )
        )
    results += spells.checks(e, start, duel.cards(sys.argv[1]), report)
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
