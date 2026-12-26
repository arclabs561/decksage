"""Yu-Gi-Oh! adapter over ygopro-core, for local play only.

The core is AGPL-3. Section 13 obliges anyone offering it as a network service
to offer the Corresponding Source to its users, which is a licensing decision
for this repo, not an implementation detail. So `licensed_for_service` stays
False, nothing of the core is in this repo, and the adapter refuses until
`DECKSAGE_YGOPRO_DIR` names a directory you filled yourself:

    libocgcore.dylib or .so   built by scripts/simulation/build_ygopro.sh
    ygoscripts/               a ProjectIgnis/CardScripts checkout
    ygocdb/cards.cdb          from ProjectIgnis/BabelCDB

A card whose script is missing is refused: the core would otherwise play it as
a blank, which is a different deck.
"""

from __future__ import annotations

import ctypes as ct
import itertools
import os
import random
import sqlite3
import struct
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import ClassVar

from .contract import BatchResult, Capabilities, DeckList, Game, GameOutcome, Refusal
from .env import Decision, Option, OrderedPlayer, Player, play_batch


API = (11, 0)
MASTER_RULE_5 = 0x800 | 0x2000 | 0x4000 | 0x8000 | 0x20000
MONSTER, SPELL, TRAP, NORMAL, PENDULUM, LINK, TOKEN = 1, 2, 4, 0x10, 0x1000000, 0x4000000, 0x4000
EXTRA_DECK = 0x40 | 0x2000 | 0x800000 | LINK  # fusion, synchro, xyz, link
DECK, HAND, MZONE, SZONE, GRAVE, REMOVED, EXTRA = 1, 2, 4, 8, 16, 32, 64
FACEDOWN = 0x2 | 0x8
ZONES = {
    DECK: "deck",
    HAND: "hand",
    MZONE: "monsters",
    SZONE: "spells",
    GRAVE: "grave",
    REMOVED: "removed",
    EXTRA: "extra",
}
POSITIONS = {1: "attack", 2: "facedown attack", 4: "defense", 8: "set"}
MAX_SETS = 512
"""Most card combinations listed for one decision; past it `truncated` is set."""


class _CardData(ct.Structure):
    _fields_: ClassVar = [
        ("code", ct.c_uint32),
        ("alias", ct.c_uint32),
        ("setcodes", ct.POINTER(ct.c_uint16)),
        ("type", ct.c_uint32),
        ("level", ct.c_uint32),
        ("attribute", ct.c_uint32),
        ("race", ct.c_uint64),
        ("attack", ct.c_int32),
        ("defense", ct.c_int32),
        ("lscale", ct.c_uint32),
        ("rscale", ct.c_uint32),
        ("link_marker", ct.c_uint32),
    ]


class _Side(ct.Structure):
    _fields_: ClassVar = [("lp", ct.c_uint32), ("hand", ct.c_uint32), ("draw", ct.c_uint32)]


_CardReader = ct.CFUNCTYPE(None, ct.c_void_p, ct.c_uint32, ct.POINTER(_CardData))
_ScriptReader = ct.CFUNCTYPE(ct.c_int, ct.c_void_p, ct.c_void_p, ct.c_char_p)
_LogHandler = ct.CFUNCTYPE(None, ct.c_void_p, ct.c_char_p, ct.c_int)
_CardDone = ct.CFUNCTYPE(None, ct.c_void_p, ct.POINTER(_CardData))


class _Options(ct.Structure):
    _fields_: ClassVar = [
        ("seed", ct.c_uint64 * 4),
        ("flags", ct.c_uint64),
        ("team1", _Side),
        ("team2", _Side),
        ("card_reader", _CardReader),
        ("payload1", ct.c_void_p),
        ("script_reader", _ScriptReader),
        ("payload2", ct.c_void_p),
        ("log_handler", _LogHandler),
        ("payload3", ct.c_void_p),
        ("card_done", _CardDone),
        ("payload4", ct.c_void_p),
        ("unsafe", ct.c_uint8),
    ]


class _NewCard(ct.Structure):
    _fields_: ClassVar = [
        ("team", ct.c_uint8),
        ("duelist", ct.c_uint8),
        ("code", ct.c_uint32),
        ("con", ct.c_uint8),
        ("loc", ct.c_uint32),
        ("seq", ct.c_uint32),
        ("pos", ct.c_uint32),
    ]


class _Query(ct.Structure):
    _fields_: ClassVar = [
        ("flags", ct.c_uint32),
        ("con", ct.c_uint8),
        ("loc", ct.c_uint32),
        ("seq", ct.c_uint32),
        ("overlay_seq", ct.c_uint32),
    ]


@dataclass(frozen=True)
class CardRow:
    code: int
    alias: int
    setcodes: tuple[int, ...]
    type: int
    attack: int
    defense: int
    level: int
    race: int
    attribute: int
    name: str


class CardTable:
    """The ProjectIgnis card database, read once."""

    def __init__(self, path: Path) -> None:
        with sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True) as db:
            rows = db.execute(
                "select id, alias, setcode, type, atk, def, level, race, attribute, name"
                " from datas join texts using (id)"
            ).fetchall()
        self.by_code: dict[int, CardRow] = {}
        self.by_name: dict[str, list[int]] = {}
        for code, alias, sets, kind, atk, defence, level, race, attribute, name in rows:
            packed = sets & (2**64 - 1)
            setcodes = tuple(s for i in range(4) if (s := packed >> (16 * i) & 0xFFFF))
            self.by_code[code] = CardRow(
                code, alias, setcodes, kind, atk, defence, level, race, attribute, name
            )
            if not alias and not kind & TOKEN:
                self.by_name.setdefault(name.casefold(), []).append(code)

    def name(self, code: int) -> str:
        row = self.by_code.get(code)
        return row.name if row else f"card {code}" if code else "hidden card"

    def declarable(self, opcodes: Sequence[int]) -> list[int]:
        """Card names a "declare a card" effect accepts."""
        return [r.code for r in self.by_code.values() if _matches(r, opcodes)]


_BINARY: dict[int, Callable[[int, int], int]] = {
    0x40000000: lambda a, b: a + b,
    0x40000001: lambda a, b: a - b,
    0x40000002: lambda a, b: a * b,
    0x40000003: lambda a, b: a // b if b else 0,
    0x40000004: lambda a, b: int(bool(a) and bool(b)),
    0x40000005: lambda a, b: int(bool(a) or bool(b)),
    0x40000008: lambda a, b: a & b,
    0x40000009: lambda a, b: a | b,
    0x40000011: lambda a, b: a ^ b,
    0x40000012: lambda a, b: a << b,
    0x40000013: lambda a, b: a >> b,
}


def _in_set(row: CardRow, code: int) -> int:
    return int(
        any(s & 0xFFF == code & 0xFFF and s & code & 0xF000 == code & 0xF000 for s in row.setcodes)
    )


def _matches(row: CardRow, opcodes: Sequence[int]) -> bool:
    """The core's own stack language for "which cards may be named"."""
    unary: dict[int, Callable[[int], int]] = {
        0x40000006: lambda a: -a,
        0x40000007: lambda a: int(not a),
        0x40000010: lambda a: ~a,
        0x40000100: lambda a: int(row.code == a),
        0x40000101: lambda a: _in_set(row, a),
        0x40000102: lambda a: row.type & a,
        0x40000103: lambda a: row.race & a,
        0x40000104: lambda a: row.attribute & a,
    }
    fetch = {
        0x40000105: row.code,
        0x40000107: row.type,
        0x40000108: row.race,
        0x40000109: row.attribute,
    }
    stack: list[int] = []
    alias = token = False
    for raw in opcodes:
        op = raw >> 32 if raw & 0xFFFFFFFF == 0 else 0
        if op in _BINARY:
            if len(stack) >= 2:
                right = stack.pop()
                stack.append(_BINARY[op](stack.pop(), right))
        elif op in unary:
            if stack:
                stack.append(unary[op](stack.pop()))
        elif op in fetch:
            stack.append(fetch[op])
        elif op == 0x40000014:
            alias = True
        elif op == 0x40000015:
            token = True
        else:
            stack.append(raw)
    if len(stack) != 1 or not stack[0]:
        return False
    return (alias or not row.alias) and (token or not row.type & TOKEN)


class _Reader:
    def __init__(self, data: bytes) -> None:
        self.data, self.at = data, 0

    def take(self, fmt: str) -> int:
        value = struct.unpack_from("<" + fmt, self.data, self.at)[0]
        self.at += struct.calcsize("<" + fmt)
        return value

    def place(self) -> tuple[int, int, int, int]:
        return self.take("B"), self.take("B"), self.take("I"), self.take("I")


_Answers = list[bytes]


def _cards_answer(picked: Sequence[int]) -> bytes:
    return struct.pack(f"<iI{len(picked)}I", 0, len(picked), *picked)


def _sets(count: int, sizes: range, fits: Callable[[tuple[int, ...]], bool]) -> tuple[list, bool]:
    """Index sets that `fits` accepts, smallest first, and whether the list was cut."""
    found: list[tuple[int, ...]] = []
    tried = 0
    for size in sizes:
        for combo in itertools.combinations(range(count), size):
            tried += 1
            if len(found) >= MAX_SETS or tried > 200_000:
                return found, True
            if fits(combo):
                found.append(combo)
    return found, False


def sum_fits(params: Sequence[int], target: int, exact: bool) -> bool:
    """Whether cards worth `params` meet a "levels equal N" or "at least N" cost.

    A card's low 16 bits are its value, its high bits a second one it may count as.
    """
    values = [(p & 0xFFFF, p >> 16) for p in params]
    if exact:
        reach = {0}
        for low, high in values:
            reach = {r + v for r in reach for v in ({low, high} if high else {low})}
        return target in reach
    small = [min(low, high) if high else low for low, high in values]
    return bool(values) and (
        sum(max(v) for v in values) >= target and sum(small) - min(small) < target
    )


def _home() -> tuple[Path | None, str]:
    raw = os.environ.get("DECKSAGE_YGOPRO_DIR", "")
    if not raw:
        return None, "set DECKSAGE_YGOPRO_DIR; see the module docstring for what goes in it"
    home = Path(raw).expanduser()
    if _library(home) is None:
        return None, f"no libocgcore in {home}; run scripts/simulation/build_ygopro.sh"
    for part in ("ygoscripts/utility.lua", "ygocdb/cards.cdb"):
        if not (home / part).is_file():
            return None, f"missing {home / part}"
    return home, ""


def _library(home: Path) -> Path | None:
    for name in ("libocgcore.dylib", "libocgcore.so"):
        if (home / name).is_file():
            return home / name
    return None


class YgoProEnvironment:
    game = Game.YUGIOH
    engine = "ygopro-core 11.0 (local only)"
    repeatable = True
    delegated = (
        "the order of cards and effects that happen at once",
        "backing out of a selection already begun",
    )

    def __init__(self) -> None:
        home, why = _home()
        if home is None:
            raise Refusal(self.game, "engine unavailable", why)
        self._scripts = home / "ygoscripts"
        self._folders = [self._scripts / d for d in ("official", ".", "pre-errata")]
        self.cards = CardTable(home / "ygocdb/cards.cdb")
        lib = ct.CDLL(str(_library(home)))
        major, minor = ct.c_int(), ct.c_int()
        lib.OCG_GetVersion(ct.byref(major), ct.byref(minor))
        if (major.value, minor.value) != API:
            raise Refusal(self.game, f"core API {major.value}.{minor.value}, need 11.0")
        lib.OCG_CreateDuel.argtypes = [ct.POINTER(ct.c_void_p), ct.POINTER(_Options)]
        lib.OCG_DestroyDuel.argtypes = [ct.c_void_p]
        lib.OCG_DuelNewCard.argtypes = [ct.c_void_p, ct.POINTER(_NewCard)]
        lib.OCG_StartDuel.argtypes = [ct.c_void_p]
        lib.OCG_DuelProcess.argtypes = [ct.c_void_p]
        lib.OCG_DuelSetResponse.argtypes = [ct.c_void_p, ct.c_char_p, ct.c_uint32]
        lib.OCG_LoadScript.argtypes = [ct.c_void_p, ct.c_char_p, ct.c_uint32, ct.c_char_p]
        lib.OCG_DuelQueryCount.argtypes = [ct.c_void_p, ct.c_uint8, ct.c_uint32]
        lib.OCG_DuelQueryCount.restype = ct.c_uint32
        for query in (lib.OCG_DuelGetMessage, lib.OCG_DuelQueryField):
            query.argtypes = [ct.c_void_p, ct.POINTER(ct.c_uint32)]
            query.restype = ct.c_void_p
        lib.OCG_DuelQueryLocation.argtypes = [
            ct.c_void_p,
            ct.POINTER(ct.c_uint32),
            ct.POINTER(_Query),
        ]
        lib.OCG_DuelQueryLocation.restype = ct.c_void_p
        self._lib = lib
        self._setcodes: dict[int, ct.Array] = {}
        self._source: dict[str, bytes | None] = {}
        # Held here because the core keeps the pointers for the duel's lifetime.
        self._callbacks = (
            _CardReader(self._read_card),
            _ScriptReader(self._read_script),
            _LogHandler(self._log),
            _CardDone(lambda _payload, _data: None),
        )
        self._duel: ct.c_void_p | None = None
        self._errors: list[str] = []
        self._answer: Callable[[list[int]], bytes] = lambda _choice: b""
        self._turn = self._phase = 0

    # What the core asks for while it runs.

    def _read_card(self, _payload: int, code: int, out: ct._Pointer) -> None:
        row, data = self.cards.by_code.get(code), out.contents
        if row is None:
            ct.memset(out, 0, ct.sizeof(_CardData))
            return
        if code not in self._setcodes:
            sets = (*row.setcodes, 0)
            self._setcodes[code] = (ct.c_uint16 * len(sets))(*sets)
        data.code, data.alias, data.type = row.code, row.alias, row.type
        data.setcodes = ct.cast(self._setcodes[code], ct.POINTER(ct.c_uint16))
        data.level = row.level & 0xFF
        data.lscale, data.rscale = row.level >> 24 & 0xFF, row.level >> 16 & 0xFF
        data.attribute, data.race, data.attack = row.attribute, row.race, row.attack
        link = bool(row.type & LINK)
        data.defense, data.link_marker = (0, row.defense) if link else (row.defense, 0)

    def _script(self, name: str) -> bytes | None:
        if name not in self._source:
            paths = (folder / name for folder in self._folders)
            found = next((p for p in paths if p.is_file()), None)
            self._source[name] = found.read_bytes() if found else None
        return self._source[name]

    def _read_script(self, _payload: int, duel: int, name: bytes) -> int:
        source = self._script(name.decode())
        return int(source is not None and self._lib.OCG_LoadScript(duel, source, len(source), name))

    def _log(self, _payload: int, text: bytes, kind: int) -> None:
        if kind == 0:
            self._errors.append(text.decode(errors="replace"))

    # Decks.

    def _codes(self, deck: DeckList) -> tuple[list[int], list[int]]:
        main: list[int] = []
        extra: list[int] = []
        for name, count in deck.cards.items():
            if deck.card_ids and name in deck.card_ids:
                code = deck.card_ids[name]
            else:
                codes = self.cards.by_name.get(name.casefold(), [])
                if len(codes) != 1:
                    what = "is unknown" if not codes else f"could be any of {codes}"
                    raise Refusal(self.game, f"{name!r} {what}", "pass DeckList.card_ids")
                code = codes[0]
            row = self.cards.by_code.get(code)
            if row is None:
                raise Refusal(self.game, f"no card with id {code}")
            vanilla = row.type & NORMAL and not row.type & PENDULUM
            if not vanilla and not any(self._script(f"c{c}.lua") for c in (code, row.alias) if c):
                raise Refusal(self.game, f"{row.name} has no script", "its effect would be skipped")
            (extra if row.type & EXTRA_DECK else main).extend([code] * count)
        if not 40 <= len(main) <= 60 or len(extra) > 15:
            raise Refusal(
                self.game, f"deck has {len(main)} main and {len(extra)} extra cards", "40-60, 0-15"
            )
        return main, extra

    # Play.

    def reset(self, deck_a: DeckList, deck_b: DeckList, seed: int) -> Decision | GameOutcome:
        decks = [self._codes(deck_a), self._codes(deck_b)]
        self.close()
        self._errors, self._turn, self._phase = [], 0, 0
        rng = random.Random(seed)
        side = _Side(8000, 5, 1)
        reader, script, log, done = self._callbacks
        options = _Options(
            seed=(ct.c_uint64 * 4)(*(rng.getrandbits(64) for _ in range(4))),
            flags=MASTER_RULE_5,
            team1=side,
            team2=side,
            card_reader=reader,
            script_reader=script,
            log_handler=log,
            card_done=done,
        )
        duel = ct.c_void_p()
        status = self._lib.OCG_CreateDuel(ct.byref(duel), ct.byref(options))
        if status != 0:
            raise RuntimeError(f"core would not start a duel: status {status}")
        self._duel = duel
        for name in (b"constant.lua", b"utility.lua"):
            if not self._read_script(0, duel.value, name):
                raise RuntimeError(f"{name.decode()} did not load: {self._errors[:1]}")
        for team, (main, extra) in enumerate(decks):
            rng.shuffle(main)
            for pile, loc in ((main, DECK), (extra, EXTRA)):
                for code in pile:
                    self._lib.OCG_DuelNewCard(
                        duel, ct.byref(_NewCard(team, 0, code, team, loc, 0, 8))
                    )
        self._lib.OCG_StartDuel(duel)
        return self._run()

    def step(self, choice: Sequence[int]) -> Decision | GameOutcome:
        self._respond(self._answer(list(choice)))
        return self._run()

    def close(self) -> None:
        if self._duel is not None:
            self._lib.OCG_DestroyDuel(self._duel)
            self._duel = None

    def _respond(self, answer: bytes) -> None:
        self._lib.OCG_DuelSetResponse(self._duel, answer, len(answer))

    def _run(self) -> Decision | GameOutcome:
        while True:
            status = self._lib.OCG_DuelProcess(self._duel)
            size = ct.c_uint32()
            where = self._lib.OCG_DuelGetMessage(self._duel, ct.byref(size))
            data = ct.string_at(where, size.value) if size.value else b""
            if self._errors:
                # A script that failed played some card wrongly; the game is void.
                raise RuntimeError(f"card script error: {self._errors[0][:200]}")
            pending: Decision | None = None
            at = 0
            while at < len(data):
                length = struct.unpack_from("<I", data, at)[0]
                body = _Reader(data[at + 4 : at + 4 + length])
                at += 4 + length
                message = body.take("B")
                if message == 5:
                    winner = {0: "a", 1: "b"}.get(body.take("B"), "draw")
                    reason = f"win reason {body.take('B')}"
                    self.close()
                    return GameOutcome(winner, self._turn, reason)
                if message == 1:
                    raise RuntimeError("the core rejected an answer it had offered")
                if message == 40:
                    self._turn += 1
                elif message == 41:
                    self._phase = body.take("H")
                elif message in _ASKS:
                    pending = _ASKS[message](self, body)
            if pending is not None:
                if len(pending.options) == pending.least == pending.most:
                    # Nothing to decide: every option must be taken.
                    self._respond(self._answer(list(range(pending.least))))
                    continue
                return pending
            if status == 0:
                self.close()
                return GameOutcome("draw", self._turn, "duel ended without a winner")
            if status == 1:
                raise RuntimeError("the core is waiting on a message this adapter cannot read")

    # One method per question. Each sets `_answer`, which turns a choice into bytes.

    def _ask(
        self,
        player: int,
        kind: str,
        options: Sequence[Option],
        answer: Callable[[list[int]], bytes],
        least: int = 1,
        most: int = 1,
        **about: object,
    ) -> Decision:
        self._answer = answer
        view = {**self.view(player), **about}
        return Decision(player, kind, tuple(options), least, most, view)

    def _one_of(
        self, player: int, kind: str, options: Sequence[Option], answers: _Answers, **about: object
    ) -> Decision:
        return self._ask(player, kind, options, lambda pick: answers[pick[0]], **about)

    def _card(self, kind: str, code: int, place: Sequence[int], player: int) -> Option:
        owner, loc, seq = place[:3]
        position = place[3] if len(place) > 3 else 0
        # The core names every card it lists; hide the ones this player cannot see.
        unseen = loc in (DECK, HAND, EXTRA) or (loc in (MZONE, SZONE) and position & FACEDOWN)
        if owner != player and unseen:
            code = 0
        data = {"code": code, "owner": owner, "zone": ZONES.get(loc, str(loc)), "index": seq}
        return Option(kind, self.cards.name(code), data)

    def _command(self, r: _Reader, battle: bool) -> Decision:
        player = r.take("B")
        options: list[Option] = []
        answers: _Answers = []

        def add(option: Option, group: int, index: int = 0) -> None:
            options.append(option)
            answers.append(struct.pack("<I", index << 16 | group))

        def cards(kind: str, group: int, seq: str = "I", tail: int = 0) -> None:
            for index in range(r.take("I")):
                code, place = r.take("I"), (r.take("B"), r.take("B"), r.take(seq))
                r.at += tail
                add(self._card(kind, code, place, player), group, index)

        if battle:
            cards("activate", 0, tail=9)
            cards("attack", 1, seq="B", tail=1)
            last = (("main phase 2", 2), ("end", 3))
        else:
            cards("summon", 0)
            cards("special summon", 1)
            cards("reposition", 2, seq="B")
            cards("set monster", 3)
            cards("set", 4)
            cards("activate", 5, tail=9)
            last = (("battle", 6), ("end", 7))
        for kind, group in last:
            if r.take("B"):
                add(Option(kind), group)
        return self._one_of(player, "battle" if battle else "main", options, answers)

    def _yes_no(self, r: _Reader, card: bool) -> Decision:
        player = r.take("B")
        code = r.take("I") if card else 0
        if card:
            r.place()
        options = [Option("yes", self.cards.name(code) if code else ""), Option("no")]
        answers = [struct.pack("<i", 1), struct.pack("<i", 0)]
        return self._one_of(player, "yes or no", options, answers, text=r.take("Q"))

    def _numbered(self, r: _Reader, kind: str) -> Decision:
        player = r.take("B")
        texts = [r.take("Q") for _ in range(r.take("B"))]
        options = [Option(kind, str(t), {"value": t}) for t in texts]
        return self._one_of(
            player, kind, options, [struct.pack("<i", i) for i in range(len(texts))]
        )

    def _select_cards(self, r: _Reader) -> Decision:
        player, _cancel = r.take("B"), r.take("B")
        least, most = r.take("I"), r.take("I")
        options = [self._card("card", r.take("I"), r.place(), player) for _ in range(r.take("I"))]
        return self._ask(player, "cards", options, _cards_answer, least, min(most, len(options)))

    def _select_one_more(self, r: _Reader) -> Decision:
        player, finish, cancel = r.take("B"), r.take("B"), r.take("B")
        r.at += 8
        options: list[Option] = []
        for kind in ("card", "take back"):
            options += [
                self._card(kind, r.take("I"), r.place(), player) for _ in range(r.take("I"))
            ]
        answers = [struct.pack("<ii", 1, i) for i in range(len(options))]
        if finish or cancel:
            options.append(Option("finish"))
            answers.append(struct.pack("<i", -1))
        return self._one_of(player, "cards one by one", options, answers)

    def _chain(self, r: _Reader) -> Decision:
        player, _special, forced = r.take("B"), r.take("B"), r.take("B")
        r.at += 8
        options: list[Option] = []
        for _ in range(r.take("I")):
            options.append(self._card("activate", r.take("I"), r.place(), player))
            r.at += 9
        answers = [struct.pack("<i", i) for i in range(len(options))]
        if not forced:
            options.append(Option("pass"))
            answers.append(struct.pack("<i", -1))
        return self._one_of(player, "respond", options, answers)

    def _zones(self, r: _Reader) -> Decision:
        player, count, taken = r.take("B"), r.take("B"), r.take("I")
        options: list[Option] = []
        places: list[bytes] = []
        for bit in range(32):
            loc, seq = (MZONE, bit % 16) if bit % 16 < 8 else (SZONE, bit % 16 - 8)
            if taken >> bit & 1 or (loc == MZONE and seq > 6):
                continue
            owner = player if bit < 16 else 1 - player
            options.append(
                Option(
                    "zone",
                    f"{ZONES[loc]} {seq}",
                    {"owner": owner, "zone": ZONES[loc], "index": seq},
                )
            )
            places.append(bytes((owner, loc, seq)))
        return self._ask(
            player, "zone", options, lambda pick: b"".join(places[i] for i in pick), count, count
        )

    def _position(self, r: _Reader) -> Decision:
        player, code, allowed = r.take("B"), r.take("I"), r.take("B")
        kinds = [p for p in POSITIONS if allowed & p]
        options = [Option(POSITIONS[p], self.cards.name(code)) for p in kinds]
        return self._one_of(player, "position", options, [struct.pack("<i", p) for p in kinds])

    def _set_of(
        self, player: int, kind: str, cards: list[Option], found: tuple[list, bool]
    ) -> Decision:
        sets, cut = found
        options = [
            Option(
                "cards",
                " + ".join(cards[i].label for i in s),
                {"cards": [cards[i].data for i in s]},
            )
            for s in sets
        ]
        if not options:
            raise RuntimeError(f"no legal way found to choose {kind}")
        return self._one_of(player, kind, options, [_cards_answer(s) for s in sets], truncated=cut)

    def _tribute(self, r: _Reader) -> Decision:
        player, _cancel, least, most = r.take("B"), r.take("B"), r.take("I"), r.take("I")
        cards: list[Option] = []
        worth: list[int] = []
        for _ in range(r.take("I")):
            code, place = r.take("I"), (r.take("B"), r.take("B"), r.take("I"))
            cards.append(self._card("card", code, place, player))
            worth.append(r.take("B"))
        found = _sets(
            len(cards),
            range(min(least, 1), min(most, len(cards)) + 1),
            lambda s: sum(worth[i] for i in s) >= least,
        )
        return self._set_of(player, "tribute", cards, found)

    def _sum(self, r: _Reader) -> Decision:
        player, at_least, target = r.take("B"), r.take("B"), r.take("I")
        least, most = r.take("I"), r.take("I")

        def listed() -> tuple[list[Option], list[int]]:
            cards, worth = [], []
            for _ in range(r.take("I")):
                cards.append(self._card("card", r.take("I"), r.place(), player))
                worth.append(r.take("I"))
            return cards, worth

        _musts, must = listed()
        cards, worth = listed()
        sizes = range(len(cards) + 1) if at_least else range(least, min(most, len(cards)) + 1)
        found = _sets(
            len(cards),
            sizes,
            lambda s: sum_fits([*must, *(worth[i] for i in s)], target, exact=not at_least),
        )
        return self._set_of(player, "materials", cards, found)

    def _counters(self, r: _Reader) -> Decision:
        player, _type, count = r.take("B"), r.take("H"), r.take("H")
        options: list[Option] = []
        owners: list[int] = []
        size = r.take("I")
        for card in range(size):
            code, place = r.take("I"), (r.take("B"), r.take("B"), r.take("B"))
            holds = r.take("H")
            options += [self._card("counter", code, place, player)] * holds
            owners += [card] * holds

        def answer(pick: list[int]) -> bytes:
            return struct.pack(
                f"<{size}h", *(sum(owners[i] == c for i in pick) for c in range(size))
            )

        return self._ask(player, "counters", options, answer, count, count)

    def _bits(self, r: _Reader, kind: str, width: str) -> Decision:
        player, count, allowed = r.take("B"), r.take("B"), r.take(width)
        bits = [1 << i for i in range(64) if allowed >> i & 1]
        options = [Option(kind, hex(b), {"value": b}) for b in bits]
        return self._ask(
            player,
            kind,
            options,
            lambda p: struct.pack(f"<{width}", sum(bits[i] for i in p)),
            count,
            count,
        )

    def _name_a_card(self, r: _Reader) -> Decision:
        player = r.take("B")
        codes = self.cards.declarable([r.take("Q") for _ in range(r.take("B"))])
        options = [Option("name", self.cards.name(c), {"code": c}) for c in codes]
        return self._one_of(player, "name a card", options, [struct.pack("<I", c) for c in codes])

    def _keep_order(self, _r: _Reader) -> Decision:
        return self._ask(0, "order", [], lambda _pick: b"\xff", 0, 0)

    def _hand_game(self, r: _Reader) -> Decision:
        options = [Option(k) for k in ("scissors", "rock", "paper")]
        answers = [struct.pack("<i", i) for i in (1, 2, 3)]
        return self._one_of(r.take("B"), "rock paper scissors", options, answers)

    # What a player can see.

    def _zone(self, owner: int, loc: int) -> list[dict | None]:
        size = ct.c_uint32()
        query = _Query(0x1 | 0x2 | 0x100 | 0x200, owner, loc, 0, 0)
        where = self._lib.OCG_DuelQueryLocation(self._duel, ct.byref(size), ct.byref(query))
        r = _Reader(ct.string_at(where, size.value))
        r.at = 4
        cards: list[dict | None] = []
        card: dict = {}
        while r.at < len(r.data):
            length = r.take("H")
            if length == 0:
                cards.append(None)
                continue
            field = r.take("I")
            if field == 0x80000000:
                cards.append(card)
                card = {}
                continue
            # The core also sends fields nobody asked for; each says how long it is.
            key = {0x1: "code", 0x2: "position", 0x100: "attack", 0x200: "defense"}.get(field)
            if key:
                card[key] = struct.unpack_from("<i" if field >= 0x100 else "<I", r.data, r.at)[0]
            r.at += length - 4
        return cards

    def view(self, player: int) -> dict:
        size = ct.c_uint32()
        where = self._lib.OCG_DuelQueryField(self._duel, ct.byref(size))
        field = _Reader(ct.string_at(where, size.value))
        field.at = 4
        life = []
        for _ in range(2):
            life.append(field.take("I"))
            for _zone in range(7 + 8):
                if field.take("B"):
                    field.at += 5
            field.at += 24
        sides = []
        for owner in (player, 1 - player):
            side: dict = {"life": life[owner]}
            for loc, name in ZONES.items():
                if loc in (MZONE, SZONE, GRAVE, REMOVED) or (owner == player and loc != DECK):
                    side[name] = [self._seen(c, owner == player) for c in self._zone(owner, loc)]
                else:
                    side[name] = self._lib.OCG_DuelQueryCount(self._duel, owner, loc)
            sides.append(side)
        return {"turn": self._turn, "phase": self._phase, "you": sides[0], "opponent": sides[1]}

    def _seen(self, card: dict | None, own: bool) -> dict | None:
        if card is None:
            return None
        if not own and card["position"] & FACEDOWN:
            return {"position": card["position"], "name": "hidden card"}
        return {**card, "name": self.cards.name(card["code"])}


_ASKS: dict[int, Callable[[YgoProEnvironment, _Reader], Decision]] = {
    10: lambda env, r: env._command(r, battle=True),
    11: lambda env, r: env._command(r, battle=False),
    12: lambda env, r: env._yes_no(r, card=True),
    13: lambda env, r: env._yes_no(r, card=False),
    14: lambda env, r: env._numbered(r, "option"),
    15: YgoProEnvironment._select_cards,
    16: YgoProEnvironment._chain,
    18: YgoProEnvironment._zones,
    19: YgoProEnvironment._position,
    20: YgoProEnvironment._tribute,
    21: YgoProEnvironment._keep_order,
    22: YgoProEnvironment._counters,
    23: YgoProEnvironment._sum,
    24: YgoProEnvironment._zones,
    25: YgoProEnvironment._keep_order,
    26: YgoProEnvironment._select_one_more,
    132: YgoProEnvironment._hand_game,
    140: lambda env, r: env._bits(r, "race", "Q"),
    141: lambda env, r: env._bits(r, "attribute", "I"),
    142: YgoProEnvironment._name_a_card,
    143: lambda env, r: env._numbered(r, "number"),
}


def simple_player() -> Player:
    """Summons, attacks with everything, and otherwise acts before it passes."""
    return OrderedPlayer(
        "special summon,summon,attack,activate,yes,set,battle,*,"
        "set monster,reposition,no,main phase 2,pass,end".split(","),
        name="summon-and-attack",
    )


class YgoProSimulator:
    game = Game.YUGIOH
    engine = YgoProEnvironment.engine

    def capabilities(self) -> Capabilities:
        home, why = _home()
        return Capabilities(
            game=self.game,
            engine=self.engine,
            available=home is not None,
            licensed_for_service=False,
            addressable_by="name",
            notes=(
                why or "engine found",
                "ygopro-core is AGPL-3 (network clause): local use only until that is decided",
            ),
        )

    def batch(self, deck_a: DeckList, deck_b: DeckList, games: int, seed: int = 0) -> BatchResult:
        env = YgoProEnvironment()
        try:
            result = play_batch(
                env, deck_a, deck_b, [simple_player(), simple_player()], games, seed
            )
        finally:
            env.close()
        result.coverage["card_pool"] = "cards with a ProjectIgnis script"
        return result
