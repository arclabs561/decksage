"""Force of Will, played by our own engine, for the cards it can play exactly.

No engine for this game automates card effects, so this one starts from the
rulebook (Comprehensive Rules 13.2; numbers in brackets below are its sections)
and covers the cards whose whole behaviour is in the rules:

* resonators with no text, or only keywords from `KEYWORDS`
* the five basic magic stones, and stones that only produce one of two colours
* rulers whose only text is [Tag], which are played as a pair [1145.2c]

Anything else is refused by name. A deck with one unsupported card is a
different deck without it.

What the rules allow and this engine does not offer: putting a card face down in
the standby area for {2} [706], which no supported card can profit from, and
starting a battle with nothing that can attack.

Card facts are not in this repo. `DECKSAGE_FOW_CARDS` names a JSON file in the
shape of the fan-made TCG Arena list (`fow.clusters[].sets[].cards[]`).
"""

from __future__ import annotations

import json
import os
import random
import re
from collections.abc import Generator, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from .contract import BatchResult, Capabilities, DeckList, Game, GameOutcome, Refusal
from .env import Decision, Option, OrderedPlayer, Player, play_batch


KEYWORDS = {
    "Flying",
    "Swiftness",
    "First Strike",
    "Pierce",
    "Precision",
    "Barrier",  # stops targeting, and nothing supported targets
    "Quickcast",
}
RENAMED = {"Target Attack": "Precision"}  # [1415]
BASIC_STONES = {
    "Light Magic Stone": "W",
    "Fire Magic Stone": "R",
    "Water Magic Stone": "U",
    "Wind Magic Stone": "G",
    "Darkness Magic Stone": "B",
}
STONE_TYPES = (  # wordings of one thing, newest first
    r"This card has the \w+ magic stone type( and the \w+ magic stone type)?\."
    r"|Treat this card as (an? )?\w+ magic stone and (an? )?\w+ magic stone\."
)
LIFE, HAND, LARGEST_HAND = 4000, 5, 7

Play = Generator[Decision, Sequence[int], Any]


@dataclass(frozen=True)
class Card:
    name: str
    kind: str  # "resonator" | "stone" | "ruler"
    cost: tuple[str, ...] = ()
    """One entry per coloured symbol."""
    generic: int = 0
    attack: int = 0
    defense: int = 0
    keywords: frozenset[str] = frozenset()
    produces: frozenset[str] = frozenset()
    basic: bool = False
    tag: str = ""

    @property
    def total_cost(self) -> int:
        return len(self.cost) + self.generic


COIN = Card("Will Coin", "stone")
"""Pays for one will of no particular colour. Whoever goes second starts with it [1119.3]."""


def read_card(record: Mapping[str, Any]) -> Card | str:
    """The card, or why this engine cannot play it."""
    name, types = record["name"], list(record["type"])
    lines = [line.strip() for line in record.get("abilities") or [] if line.strip()]
    if name in BASIC_STONES:
        # Some printings leave the text out and two have the wrong symbol, but a
        # basic stone's name settles what it produces.
        return Card(name, "stone", produces=frozenset(BASIC_STONES[name]), basic=True)
    if "Special Magic Stone" in types:
        return _read_stone(name, lines)
    if types == ["Ruler"]:
        tag = re.fullmatch(r"\[Tag\] \((.+)\)", lines[0]) if len(lines) == 1 else None
        return Card(name, "ruler", tag=tag[1]) if tag else "its ruler text is not supported"
    if types != ["Resonator"]:
        return f"{' '.join(types) or 'untyped'} cards are not supported"

    keywords = set()
    for line in lines:
        bare = re.sub(r"\s*\(.*\)$", "", line).removeprefix("[Continuous]: ")
        found = re.findall(r"\[([^\]]+)\]", bare)
        if not found or re.sub(r"\[[^\]]+\]|[\s,]", "", bare):
            return f"text not supported: {line[:60]}"
        keywords |= {RENAMED.get(word, word) for word in found}
    if keywords - KEYWORDS:
        return f"keyword not supported: {', '.join(sorted(keywords - KEYWORDS))}"
    symbols = re.findall(r"\{([^}]*)\}", record["cost"])
    if "".join(f"{{{s}}}" for s in symbols) != record["cost"] or not symbols:
        return f"cost not understood: {record['cost']!r}"
    if any(s not in set("WRUGB") and not s.isdecimal() for s in symbols):
        return f"cost not supported: {record['cost']}"
    if not (record["ATK"].isdecimal() and record["DEF"].isdecimal()):
        return "attack or defense is not a plain number"
    return Card(
        name,
        "resonator",
        cost=tuple(sorted(s for s in symbols if not s.isdecimal())),
        generic=sum(int(s) for s in symbols if s.isdecimal()),
        attack=int(record["ATK"]),
        defense=int(record["DEF"]),
        keywords=frozenset(keywords),
    )


def _read_stone(name: str, lines: list[str]) -> Card | str:
    produces: frozenset[str] = frozenset()
    for line in lines:
        line = re.sub(r"^\[(Continuous\]: |Activate\] )", "", line)
        two = re.fullmatch(r"\{Rest\}: Produce \{([WRUGB])\} or \{([WRUGB])\}\.", line)
        if two:
            produces = frozenset(two.groups())
        elif not re.fullmatch(STONE_TYPES, line):
            return f"text not supported: {line[:60]}"
    if not produces:
        return "does not say which two colours it produces"
    return Card(name, "stone", produces=produces)


class CardFacts:
    """Every name in the file, as a playable card or a reason it is not one."""

    def __init__(self, records: Iterable[Mapping[str, Any]]) -> None:
        printings: dict[str, set[Card | str]] = {}
        for record in records:
            if "J-Ruler" in record["type"]:
                # The back of a ruler. A ruler with only [Tag] turns over through
                # a Skill card, and those are refused.
                continue
            printings.setdefault(record["name"], set()).add(read_card(record))
        self._cards: dict[str, Card | str] = {}
        for name, found in printings.items():
            reasons = sorted(f for f in found if isinstance(f, str))
            if reasons:
                self._cards[name] = reasons[0]
            elif len(found) > 1:
                self._cards[name] = "its printings disagree"
            else:
                self._cards[name] = next(iter(found))

    @classmethod
    def load(cls, path: Path) -> CardFacts:
        with path.open(encoding="utf-8") as file:
            clusters = json.load(file)["fow"]["clusters"]
        return cls(c for cluster in clusters for s in cluster["sets"] for c in s["cards"])

    def playable(self) -> dict[str, Card]:
        return {n: c for n, c in sorted(self._cards.items()) if isinstance(c, Card)}

    def deck(self, deck: DeckList) -> tuple[list[Card], list[Card], list[Card]]:
        """Main deck, stone deck and rulers, or a refusal that says what is wrong."""
        parts: dict[str, list[Card]] = {"resonator": [], "stone": [], "ruler": []}
        problems = []
        for name, count in deck.cards.items():
            card = self._cards.get(name, "no such card")
            if isinstance(card, str):
                problems.append(f"{name}: {card}")
                continue
            most = 1 if card.kind == "ruler" else 4
            if count < 1 or (count > most and not card.basic):
                problems.append(f"{name}: {count} copies, the limit is {most}")
            parts[card.kind] += [card] * count
        main, stones, rulers = parts["resonator"], parts["stone"], parts["ruler"]
        if not problems:
            if not 40 <= len(main) <= 60:
                problems.append(f"main deck has {len(main)} cards, needs 40 to 60")
            if not 10 <= len(stones) <= 20:
                problems.append(f"stone deck has {len(stones)} cards, needs 10 to 20")
            if len(rulers) != 2 or rulers[0].tag != rulers[1].tag:
                problems.append("needs two different rulers with the same [Tag]")
        if problems:
            rest = f" (and {len(problems) - 3} more)" if len(problems) > 3 else ""
            raise Refusal(
                Game.FORCE_OF_WILL,
                f"cannot play deck {deck.name or 'without a name'}",
                "; ".join(problems[:3]) + rest,
            )
        return main, stones, rulers


def payment(card: Card, stones: Sequence[Card]) -> list[int] | None:
    """Which stones to rest for `card`, or None if they cannot pay.

    Coloured symbols are matched first; one-colour stones go before two-colour ones.
    """
    if len(stones) < card.total_cost:
        return None
    order = sorted(range(len(stones)), key=lambda i: (len(stones[i].produces), i))
    pays: dict[int, int] = {}  # stone -> symbol

    def place(symbol: int, tried: set[int]) -> bool:
        for i in order:
            if i in tried or card.cost[symbol] not in stones[i].produces:
                continue
            tried.add(i)
            if i not in pays or place(pays[i], tried):
                pays[i] = symbol
                return True
        return False

    if not all(place(symbol, set()) for symbol in range(len(card.cost))):
        return None
    left = [i for i in order if i not in pays]
    return sorted([*pays, *left[: card.generic]])


@dataclass(eq=False)
class Piece:
    """A card on the field."""

    card: Card
    entered: int
    rested: bool = False
    damage: int = 0

    def has(self, keyword: str) -> bool:
        return keyword in self.card.keywords

    def view(self) -> dict[str, Any]:
        return {
            "name": self.card.name,
            "attack": self.card.attack,
            "defense": self.card.defense,
            "damage": self.damage,
            "keywords": sorted(self.card.keywords),
            "rested": self.rested,
            "entered": self.entered,
        }


@dataclass
class Side:
    deck: list[Card]
    stone_deck: list[Card]
    rulers: list[Piece]
    life: int = LIFE
    hand: list[Card] = field(default_factory=list)
    board: list[Piece] = field(default_factory=list)
    stones: list[Piece] = field(default_factory=list)
    graveyard: list[Card] = field(default_factory=list)
    coin: bool = False

    def pay(self, card: Card, really: bool = False) -> bool:
        """Whether the cost can be paid. The will coin is gone once used, so stones go first."""
        ready = [s for s in self.stones if not s.rested]
        used = payment(card, [s.card for s in ready])
        spends = used is None and self.coin
        if spends:
            used = payment(card, [*(s.card for s in ready), COIN])
        if used is None:
            return False
        if really:
            for i in used:
                if i < len(ready):
                    ready[i].rested = True
            self.coin = self.coin and not spends
        return True


@dataclass
class Battle:
    attacker: Piece
    target: Piece | None  # None is the opponent
    blocker: Piece | None = None


class _GameOver(Exception):
    def __init__(self, loser: int, reason: str) -> None:
        super().__init__(reason)
        self.loser, self.reason = loser, reason


class _Table:
    """One game. Its methods are generators: they yield a decision and get the choice."""

    def __init__(self, sides: Sequence[Side], rng: random.Random) -> None:
        self.sides = list(sides)
        self.rng = rng
        self.turn = 0
        self.active = 0
        self.phase = "setup"
        self.battle: Battle | None = None
        self.chase: list[tuple[int, Card]] = []
        self.stone_called = False
        self.no_more_battles = False
        self.answered = False
        """Whether the player being attacked has played anything this battle."""

    def run(self) -> Generator[Decision, Sequence[int], GameOutcome]:
        try:
            yield from self._setup()
            while True:
                yield from self._turn()
                self.active = 1 - self.active
        except _GameOver as over:
            return GameOutcome("ba"[over.loser], self.turn, over.reason)

    def _setup(self) -> Play:  # [405]
        for side in self.sides:
            self.rng.shuffle(side.deck)
            self.rng.shuffle(side.stone_deck)
        self.active = self.rng.randrange(2)
        self.sides[1 - self.active].coin = True
        for side in self.sides:
            side.hand = [side.deck.pop() for _ in range(HAND)]
        for player in (self.active, 1 - self.active):
            side = self.sides[player]
            cards = [Option("card", c.name, {"hand": i}) for i, c in enumerate(side.hand)]
            back = yield self._ask(player, "mulligan", cards, 0, len(cards))
            side.deck += [side.hand[i] for i in back]
            side.hand = [c for i, c in enumerate(side.hand) if i not in back]
            self.rng.shuffle(side.deck)
            side.hand += [side.deck.pop() for _ in back]

    def _turn(self) -> Play:  # [501-505]
        self.turn += 1
        self.stone_called = self.no_more_battles = False
        me = self.sides[self.active]

        self.phase = "draw"
        if self.turn > 1:  # the first draw phase of the game is skipped
            yield from self._priority()
            if not me.deck:
                raise _GameOver(self.active, "no card left to draw")
            me.hand.append(me.deck.pop())
            yield from self._priority()

        self.phase = "recovery"
        if self.turn > 2:  # so is each player's first recovery phase
            yield from self._priority()
            for piece in [*me.board, *me.stones, *me.rulers]:
                piece.rested = False

        self.phase = "main"
        while (yield from self._priority(main=True)) == "battle":
            yield from self._battle()

        self.phase = "end"
        yield from self._priority()
        for side in self.sides:
            for piece in side.board:
                piece.damage = 0
        extra = len(me.hand) - LARGEST_HAND
        if extra > 0:
            cards = [Option("card", c.name, {"hand": i}) for i, c in enumerate(me.hand)]
            gone = yield self._ask(self.active, "discard", cards, extra, extra)
            me.graveyard += [me.hand[i] for i in gone]
            me.hand = [c for i, c in enumerate(me.hand) if i not in gone]

    def _priority(self, main: bool = False) -> Play:  # [601-605]
        """Runs until both players pass on an empty chase, or a battle starts."""
        player, passes = self.active, 0
        while True:
            options = self._actions(player, main)
            act = options[0]
            if len(options) > 1:
                act = options[(yield self._ask(player, "priority", options))[0]]
            if act.kind == "battle":
                return "battle"
            if act.kind == "stone":
                self._call_stone()
            elif act.kind == "resonator":
                self._cast(player, act.data["hand"])
            if act.kind != "pass":
                passes = 0
                continue
            passes += 1
            player = 1 - player
            if passes == 2:
                if not self.chase:
                    return None
                owner, card = self.chase.pop()
                self.sides[owner].board.append(Piece(card, self.turn))
                player, passes = self.active, 0

    def _actions(self, player: int, main: bool) -> list[Option]:
        side = self.sides[player]
        now = main and player == self.active and not self.chase  # main timing [701.2]
        options = [Option("pass")]
        ruler_ready = any(not r.rested for r in side.rulers)
        if now and not self.stone_called and side.stone_deck and ruler_ready:
            options.append(Option("stone", "call a magic stone"))
        seen = set()
        for i, card in enumerate(side.hand):
            if card.name in seen or not (now or "Quickcast" in card.keywords):
                continue
            seen.add(card.name)
            if side.pay(card):
                data = {"hand": i, "cost": card.total_cost}
                options.append(Option("resonator", card.name, data))
        if now and not self.no_more_battles and self._attackers():
            options.append(Option("battle", "start a battle"))
        return options

    def _call_stone(self) -> None:  # [710]
        side = self.sides[self.active]
        next(r for r in side.rulers if not r.rested).rested = True
        side.stones.append(Piece(side.stone_deck.pop(), self.turn))
        self.stone_called = True

    def _cast(self, player: int, at: int) -> None:
        side = self.sides[player]
        card = side.hand.pop(at)
        side.pay(card, really=True)
        self.chase.append((player, card))
        if player != self.active:
            self.answered = True

    def _attackers(self) -> list[Piece]:
        """Recovered, and here since the turn began or swift [803.3]."""
        return [
            p
            for p in self.sides[self.active].board
            if not p.rested and (p.entered < self.turn or p.has("Swiftness"))
        ]

    def _battle(self) -> Play:  # [800]
        self.answered = False
        yield from self._priority()  # beginning of battle
        yield from self._priority()  # beginning of the declare attack step
        self.battle = yield from self._declare_attack()
        if self.battle is None:
            self.no_more_battles = not self.answered
        else:
            yield from self._priority()
            yield from self._priority()  # beginning of the declare block step
            self.battle.blocker = yield from self._declare_block(self.battle)
            yield from self._priority()
            yield from self._resolve_battle(self.battle)
        yield from self._priority()  # end of battle
        self.battle = None

    def _declare_attack(self) -> Generator[Decision, Sequence[int], Battle | None]:
        foes = self.sides[1 - self.active].board
        options, battles = [Option("forfeit")], [None]
        for attacker in self._attackers():
            me = self.sides[self.active].board.index(attacker)
            options.append(Option("attack player", attacker.card.name, {"attacker": me}))
            battles.append(Battle(attacker, None))
            for i, foe in enumerate(foes):
                if foe.rested or attacker.has("Precision"):
                    label = f"{attacker.card.name} -> {foe.card.name}"
                    data = {"attacker": me, "target": i}
                    options.append(Option("attack resonator", label, data))
                    battles.append(Battle(attacker, foe))
        if len(options) == 1:
            return None
        battle = battles[(yield self._ask(self.active, "attack", options))[0]]
        if battle:
            battle.attacker.rested = True
        return battle

    def _declare_block(self, battle: Battle) -> Generator[Decision, Sequence[int], Piece | None]:
        player = 1 - self.active
        options, blockers = [Option("no block")], [None]
        for i, piece in enumerate(self.sides[player].board):
            grounded = battle.attacker.has("Flying") and not piece.has("Flying")
            if not piece.rested and piece is not battle.target and not grounded:
                options.append(Option("block", piece.card.name, {"blocker": i}))
                blockers.append(piece)
        if len(options) == 1:
            return None
        blocker = blockers[(yield self._ask(player, "block", options))[0]]
        if blocker:
            blocker.rested = True
        return blocker

    def _resolve_battle(self, battle: Battle) -> Play:  # [805-806]
        attacker, facing = battle.attacker, battle.blocker or battle.target
        first = attacker.has("First Strike")
        if first:
            self._strike(battle)
            self._clear()
            yield from self._priority()
        # Whoever faces the attacker hits back if it is still there. When a first
        # strike kills the blocker, the attacked resonator does not take its place:
        # the two only battle if the blocker left before any damage [804.5b].
        returned = facing.card.attack if facing and self._on_field(facing) else 0
        if not first:
            self._strike(battle)
        attacker.damage += returned
        self._clear()
        yield from self._priority()

    def _strike(self, battle: Battle) -> None:
        amount, blocker = battle.attacker.card.attack, battle.blocker
        if blocker:
            taken = amount
            if battle.attacker.has("Pierce"):  # the excess goes through [1103.2a]
                taken = min(amount, blocker.card.defense - blocker.damage)
            blocker.damage += taken
            amount -= taken
        if amount and battle.target:
            battle.target.damage += amount
        elif amount:
            self.sides[1 - self.active].life -= amount

    def _on_field(self, piece: Piece) -> bool:
        return any(piece in side.board for side in self.sides)

    def _clear(self) -> None:
        """Rule processes [1200]. Only the player being attacked can lose life."""
        for side in self.sides:
            dead = [p for p in side.board if p.damage >= p.card.defense]
            side.graveyard += [p.card for p in dead]
            side.board = [p for p in side.board if p not in dead]
        for player, side in enumerate(self.sides):
            if side.life <= 0:
                raise _GameOver(player, "no life left")

    def _ask(
        self, player: int, kind: str, options: Sequence[Option], least: int = 1, most: int = 1
    ) -> Decision:
        return Decision(player, kind, tuple(options), least, most, self._view(player))

    def _view(self, player: int) -> dict[str, Any]:
        def public(side: Side) -> dict[str, Any]:
            return {
                "life": side.life,
                "hand_size": len(side.hand),
                "deck_size": len(side.deck),
                "stone_deck_size": len(side.stone_deck),
                "field": [p.view() for p in side.board],
                "stones": [{"name": s.card.name, "rested": s.rested} for s in side.stones],
                "rulers": [{"name": r.card.name, "rested": r.rested} for r in side.rulers],
                "graveyard": [c.name for c in side.graveyard],
                "will_coin": side.coin,
            }

        me, foe, battle = self.sides[player], self.sides[1 - player], self.battle
        return {
            "turn": self.turn,
            "phase": self.phase,
            "my_turn": player == self.active,
            "hand": [
                {
                    "name": c.name,
                    "cost": c.total_cost,
                    "attack": c.attack,
                    "defense": c.defense,
                    "keywords": sorted(c.keywords),
                }
                for c in me.hand
            ],
            "me": public(me),
            "opponent": public(foe),
            "chase": [{"mine": p == player, "name": c.name} for p, c in self.chase],
            "battle": battle
            and {
                "attacker": battle.attacker.view(),
                "target": battle.target.view() if battle.target else "player",
                "blocker": battle.blocker and battle.blocker.view(),
            },
        }


def _facts() -> tuple[CardFacts | None, str]:
    named = os.environ.get("DECKSAGE_FOW_CARDS", "")
    if not named:
        return None, "DECKSAGE_FOW_CARDS is not set"
    path = Path(named).expanduser()
    if not path.is_file():
        return None, f"no card list at {path}"
    return _load(path, path.stat().st_mtime_ns), ""


@lru_cache(maxsize=2)
def _load(path: Path, _changed: int) -> CardFacts:
    return CardFacts.load(path)


class ForceOfWillEnvironment:
    game = Game.FORCE_OF_WILL
    engine = "decksage force_of_will"
    repeatable = True
    delegated = ("which magic stones pay for a card",)

    def __init__(self, facts: CardFacts | None = None) -> None:
        if facts is None:
            facts, why = _facts()
            if facts is None:
                raise Refusal(self.game, "card list unavailable", why)
        self.facts = facts
        self._game: Generator[Decision, Sequence[int], GameOutcome] | None = None
        self._point: Decision | None = None

    def reset(self, deck_a: DeckList, deck_b: DeckList, seed: int) -> Decision | GameOutcome:
        sides = []
        for deck in (deck_a, deck_b):
            main, stones, rulers = self.facts.deck(deck)
            sides.append(Side(main, stones, [Piece(r, 0) for r in rulers]))
        self._game = _Table(sides, random.Random(seed)).run()
        return self._advance(None)

    def step(self, choice: Sequence[int]) -> Decision | GameOutcome:
        if self._game is None or self._point is None:
            raise RuntimeError("no game is waiting for a choice; call reset first")
        return self._advance(self._point.check(choice))

    def close(self) -> None:
        self._game = self._point = None

    def _advance(self, choice: list[int] | None) -> Decision | GameOutcome:
        assert self._game is not None
        try:
            self._point = self._game.send(choice)  # type: ignore[arg-type]
        except StopIteration as done:
            self.close()
            return done.value
        return self._point


class _StoneThenResonators(OrderedPlayer):
    def choose(self, decision: Decision) -> list[int]:
        if decision.kind == "mulligan":
            return []
        return super().choose(decision)


def simple_player() -> Player:
    """Keeps its hand, plays all it can, attacks the player and always blocks."""
    order = ["stone", "resonator", "battle", "attack player", "attack resonator", "block", "*"]
    return _StoneThenResonators([*order, "no block", "forfeit", "pass"], name="stone-then-attack")


class ForceOfWillSimulator:
    game = Game.FORCE_OF_WILL
    engine = ForceOfWillEnvironment.engine

    def capabilities(self) -> Capabilities:
        facts, why = _facts()
        ready = f"{len(facts.playable())} cards playable" if facts else why
        return Capabilities(
            game=self.game,
            engine=self.engine,
            available=facts is not None,
            licensed_for_service=False,  # the engine is ours; the card list is not
            addressable_by="name",
            notes=(ready, "resonators with rules keywords only; no spells, no J-rulers"),
        )

    def batch(self, deck_a: DeckList, deck_b: DeckList, games: int, seed: int = 0) -> BatchResult:
        env = ForceOfWillEnvironment()
        result = play_batch(env, deck_a, deck_b, [simple_player(), simple_player()], games, seed)
        result.coverage["card_pool"] = "resonators with rules keywords only"
        return result
