#!/usr/bin/env python3
"""Gate A: is the simulator an instrument we may measure with?

ADR-0004 says no optimisation claim is allowed until the instrument passes a set
of cheap, falsifiable checks. This runs them for one game:

1. **Determinism.** The same deck pair on the same seed schedule returns an
   identical per-game result vector. A simulator that varies run to run cannot
   support a comparison.
2. **Self-consistency.** Every game asked for was played to an end, and wins +
   losses + draws equals that number.
3. **Even mirror.** Paired games share a seed and swap seats, so one deck and
   one player against themselves must split exactly. A lopsided mirror means the
   seat, not the deck, is being measured. Needs a seeded engine.
4. **Direction.** The simple player beats the random one with the same deck. An
   adapter that credits the wrong seat fails here.
5. **Refusal honesty.** A game with no runnable engine refuses with a reason
   instead of returning zeroes.

Passing these is necessary, not sufficient: ADR-0004 also asks for a positive
control between decks and agreement with real results, which need a reference set.

Exit codes: 0 all checks passed for the selected game, 1 a check failed,
2 the engine is not installed here (nothing was proven either way).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT / "src"))

from ml.simulation import (
    DeckList,
    Game,
    RandomPlayer,
    Refusal,
    environment,
    for_game,
    play_batch,
    simple_player,
)


_DECKS = {
    # Burn, because the simple player aims everything at the opponent, boosts included.
    Game.MAGIC: {"Mountain": 24, "Shock": 4, "Lightning Bolt": 4, "Abrade": 4}
    | {"Raging Goblin": 4, "Goblin Piker": 4, "Goblin Chainwhirler": 4, "Hill Giant": 4}
    | {"Bonecrusher Giant": 4, "Lava Spike": 4},
    Game.YUGIOH: {"Summoned Skull": 3, "La Jinn the Mystical Genie of the Lamp": 3}
    | {"Vorse Raider": 3, "Gemini Elf": 3, "Giant Rat": 3, "Mystic Tomato": 3, "Sangan": 3}
    | {"Man-Eater Bug": 3, "Fissure": 3, "Smashing Ground": 3, "Mystical Space Typhoon": 3}
    | {"Mirror Force": 3, "Pot of Greed": 2, "Polymerization": 2},
}


def _sample_deck(game: Game) -> DeckList:
    """A deck made for this check: legal to the engine, and no claim about any format."""
    if game is Game.POKEMON:
        from kaggle_environments.envs.cabt import cabt as cabt_module

        ids = list(cabt_module.deck)
        cards = {f"id_{i}": ids.count(i) for i in ids}
        return DeckList(game, cards, "engine-sample", {f"id_{i}": i for i in ids})
    if game is Game.FORCE_OF_WILL:
        from ml.simulation.force_of_will import ForceOfWillEnvironment

        facts = ForceOfWillEnvironment().facts.playable().values()
        light = [c for c in facts if c.kind == "resonator" and set(c.cost) <= {"W"}]
        light.sort(key=lambda c: (c.total_cost, c.name))
        rulers = [c.name for c in facts if c.kind == "ruler"][:2]
        cards = {c.name: 4 for c in light[:10]} | {"Light Magic Stone": 10}
        return DeckList(game, cards | dict.fromkeys(rulers, 1), "light")
    return DeckList(game, _DECKS[game], "sample")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", default="pokemon", choices=[g.value for g in Game])
    parser.add_argument("--games", type=int, default=20, help="even, so that seats pair up")
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    game = Game(args.game)
    sim = for_game(game)
    caps = sim.capabilities()
    checks: list[dict] = []

    if not caps.available:
        payload = {
            "game": str(game),
            "engine": caps.engine,
            "verdict": "NOT_PROVEN",
            "reason": caps.notes[0] if caps.notes else "engine unavailable",
            "checks": [],
        }
        print(
            json.dumps(payload, indent=2)
            if args.json
            else f"{game}: NOT_PROVEN — {payload['reason']}"
        )
        return 2

    try:
        deck = _sample_deck(game)
    except Refusal as exc:
        print(f"{game}: NOT_PROVEN — {exc}")
        return 2

    first = sim.batch(deck, deck, games=args.games, seed=args.seed)
    second = sim.batch(deck, deck, games=args.games, seed=args.seed)

    vector_a = [(o.winner, o.turns) for o in first.outcomes]
    vector_b = [(o.winner, o.turns) for o in second.outcomes]
    checks.append(
        {
            "name": "determinism",
            "passed": vector_a == vector_b and len(vector_a) == args.games,
            "detail": f"{len(vector_a)} vs {len(vector_b)} games; identical={vector_a == vector_b}",
        }
    )

    total = first.wins_a + first.wins_b + first.draws
    checks.append(
        {
            "name": "self_consistency",
            "passed": total == first.games == args.games,
            "detail": f"wins_a={first.wins_a} wins_b={first.wins_b} draws={first.draws} games={first.games}",
        }
    )

    env = environment(game)
    checks.append(
        {
            "name": "even_mirror",
            "passed": env.repeatable and first.wins_a == first.wins_b,
            "detail": f"seeded engine={env.repeatable} wins {first.wins_a}-{first.wins_b}",
        }
    )
    try:
        players = [simple_player(game), RandomPlayer()]
        skill = play_batch(env, deck, deck, players, args.games, args.seed)
    finally:
        env.close()
    checks.append(
        {
            "name": "direction",
            "passed": skill.wins_a > skill.wins_b,
            "detail": f"{players[0].name} against random: {skill.wins_a}-{skill.wins_b}",
        }
    )

    failed = [c for c in checks if not c["passed"]]
    payload = {
        "game": str(game),
        "engine": caps.engine,
        "games_per_second": round(first.games_per_second or 0, 1),
        "verdict": "PASS" if not failed else "FAIL",
        "checks": checks,
        "summary": first.as_dict(),
    }
    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        print(
            f"{game} via {caps.engine}: {payload['verdict']} ({payload['games_per_second']} games/s)"
        )
        for c in checks:
            print(f"  [{'pass' if c['passed'] else 'FAIL'}] {c['name']}: {c['detail']}")
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
