"""Magic through Forge, driven over a pipe.

Forge is GPL-3 and runs as its own Java process. `ForgeBridge.java` is compiled
by `java` itself at start-up and plays inside that process, one JSON line per
message; nothing of Forge is loaded into Python.

Starting Forge takes about ten seconds because it reads every card script, so
one process is kept for the life of the environment.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import threading
from collections.abc import Sequence
from pathlib import Path

from .contract import BatchResult, Capabilities, DeckList, Game, GameOutcome, Refusal
from .env import Decision, EnginePlayer, Option, OrderedPlayer, play_batch


BRIDGE = Path(__file__).with_name("ForgeBridge.java")
START_SECONDS = 180
ANSWER_SECONDS = 300
GAME_SECONDS = 120
_SEATS = {0: "a", 1: "b", -1: "draw"}


def _jar() -> Path | None:
    raw = os.environ.get("DECKSAGE_FORGE_JAR", "")
    path = Path(raw).expanduser().resolve() if raw else None
    return path if path and path.is_file() else None


def _java() -> str | None:
    return shutil.which(os.environ.get("DECKSAGE_JAVA") or "java")


def simple_player() -> OrderedPlayer:
    """Plays a land, then creatures, then anything else, before passing."""
    order = ["keep", "land", "creature", "opponent", "theirs", "*", "pass", "mulligan"]
    return OrderedPlayer(order, name="land-then-creatures")


class ForgeEnvironment:
    game = Game.MAGIC
    engine = "Forge"
    repeatable = True
    delegated = (
        "what to pay with",
        "the value of X, and whether a spell with X is worth casting",
        "targets of triggered abilities",
        "searches, discards and other choices made while something resolves",
        "a creature blocking more than one attacker",
        "the same ability more than forty times in a turn",
        "attacks or blocks after ten illegal answers in a row",
    )

    def __init__(self) -> None:
        jar, java = _jar(), _java()
        if jar is None:
            raise Refusal(self.game, "Forge jar not configured", "set DECKSAGE_FORGE_JAR")
        if java is None:
            raise Refusal(self.game, "java not found", "put a JDK on PATH or set DECKSAGE_JAVA")
        self.hard_for_ai: set[str] = set()
        self._log = tempfile.TemporaryFile(mode="w+", encoding="utf-8", errors="replace")
        command = [java, "-Xmx2g", "-Djava.awt.headless=true", "-cp", str(jar), str(BRIDGE)]
        self._process = subprocess.Popen(
            command,
            cwd=jar.parent,  # where Forge looks for its card scripts
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=self._log,
            encoding="utf-8",
        )
        self._read(START_SECONDS)

    def reset(
        self, deck_a: DeckList, deck_b: DeckList, seed: int, engine_seats: Sequence[int] = ()
    ) -> Decision | GameOutcome:
        return self._ask(
            {
                "cmd": "reset",
                "decks": [deck_a.cards, deck_b.cards],
                "seed": seed,
                "engine_seats": list(engine_seats),
                "clock": GAME_SECONDS,
            }
        )

    def step(self, choice: Sequence[int]) -> Decision | GameOutcome:
        return self._ask({"cmd": "step", "choice": list(choice)})

    def close(self) -> None:
        if self._process.poll() is None:
            self._process.kill()
        self._process.wait()
        for stream in (self._process.stdin, self._process.stdout, self._log):
            if stream:
                stream.close()

    def _ask(self, message: dict) -> Decision | GameOutcome:
        assert self._process.stdin is not None
        self._process.stdin.write(json.dumps(message) + "\n")
        self._process.stdin.flush()
        reply = self._read(ANSWER_SECONDS)
        if "error" in reply:
            unknown = reply["error"].get("unknown_cards")
            if unknown:
                raise Refusal(self.game, f"cards Forge does not have: {', '.join(unknown[:5])}")
            raise RuntimeError(reply["error"]["reason"])
        if "outcome" in reply:
            end = reply["outcome"]
            self.hard_for_ai.update(end["hard_for_ai"])
            return GameOutcome(_SEATS[end["winner"]], end["turns"], end.get("reason"))
        point = reply["decision"]
        return Decision(
            player=point["player"],
            kind=point["kind"],
            options=tuple(Option(o["kind"], o["label"], o) for o in point["options"]),
            least=point["least"],
            most=point["most"],
            view=point["view"],
        )

    def _read(self, seconds: int) -> dict:
        assert self._process.stdout is not None
        watchdog = threading.Timer(seconds, self._process.kill)
        watchdog.start()
        try:
            line = self._process.stdout.readline()
        finally:
            watchdog.cancel()
        if not line:
            self._process.wait()
            self._log.seek(0)
            raise RuntimeError(f"Forge stopped: {self._log.read()[-500:].strip()}")
        return json.loads(line)


class ForgeSimulator:
    """Forge's own AI on both sides."""

    game = Game.MAGIC
    engine = "Forge"

    def capabilities(self) -> Capabilities:
        return Capabilities(
            game=self.game,
            engine=self.engine,
            available=_jar() is not None and _java() is not None,
            licensed_for_service=True,  # GPL-3: run as a process, not linked
            addressable_by="name",
            notes=(
                "set DECKSAGE_FORGE_JAR to the forge jar; needs a JDK, not only a JRE",
                "about ten seconds to start, then a second or two a game",
            ),
        )

    def batch(self, deck_a: DeckList, deck_b: DeckList, games: int, seed: int = 0) -> BatchResult:
        env = ForgeEnvironment()
        try:
            players = (EnginePlayer(), EnginePlayer())
            result = play_batch(env, deck_a, deck_b, players, games, seed)
        finally:
            env.close()
        if env.hard_for_ai:
            names = ", ".join(sorted(env.hard_for_ai))
            result.notes.append(f"Forge marks these as cards its AI plays badly: {names}")
        return result
