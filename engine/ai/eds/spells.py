"""The other spells both games have, each activated once in The Eternal Duelist Soul on a board written into memory.

Run by check.py. Expected boards are what our engine does, except in the cases marked "differs".
"""

import duel


UP, DOWN, DEF_DOWN, DEF_UP = 2, 0, 1, 3
ME, OPP = 0, 1
MONSTER = [(2, "Tomozaurus", UP)]
PEACE = [(7, "Messenger of Peace", UP)]
BACK = [(6, "Negate Attack", DOWN), *PEACE]
AT_THEIR_SPELL = "a up up up a a a"  # the cursor starts on your own card
FROM_GRAVE = "a left a a a a"  # close the prompt, move to the circle button, decide


class Duel:
    def __init__(self, e, start, names):
        self.e, self.start = e, start
        self.name = {i: card[0] for i, card in names.items()}
        self.id = {name: i for i, name in self.name.items()}

    def activate(self, card, keys="a a a a a a", mine=(), theirs=(), grave=()):
        e = self.e
        e.load(self.start)
        self.board(card, mine, theirs, grave)
        e.run(30)
        for key in ("a", "right", "right"):
            e.press(key, wait=60)
        for key in ["a", *keys.split()]:
            e.press(key, wait=200)
        e.run(300)

    def board(self, card, mine, theirs, grave):
        e = self.e
        hand = duel.pile(e, ME, "hand")
        hand[5] = self.id[card]
        duel.set_hand(e, ME, hand)
        serial = 100
        for side, monsters in enumerate((mine, theirs)):
            for zone, name, flags in monsters:
                duel.place(e, side, zone, self.id[name], serial)
                e.write(duel.player(e, side) + 0x28 + zone * duel.ZONE + 6, flags)
                serial += 1
        for side, name in grave:
            base = duel.player(e, side)
            e.write(base + duel.PILES["grave"][0], self.id[name] | side << 12, 4)
            e.write(base + duel.PILES["grave"][1], 1)

    def zones(self, side):
        return {z: (self.name[c], bool(d), bool(up)) for z, c, d, up in duel.zones(self.e, side)}

    def cards(self, side):
        return sorted(name for name, _, _ in self.zones(side).values())

    def grave(self, side):
        return sorted(self.name[c] for c in duel.pile(self.e, side, "grave"))

    def count(self, side, name):
        return len(duel.pile(self.e, side, name))

    def seen(self):
        return "; ".join(
            f"{who}: life {duel.life(self.e, p)}, hand {self.count(p, 'hand')}, "
            f"field {self.cards(p)}, grave {self.grave(p)}"
            for p, who in ((ME, "mine"), (OPP, "theirs"))
        )

    def end_turn(self):
        self.e.run(300)  # let a long animation finish, or the phase menu does not open
        self.e.press("b", wait=90)
        self.e.press("a", wait=1800)

    def next_turn(self):
        """Ends the turn and draws on the next one; returns my life as it was just before that draw.

        How many presses the game takes to draw varies, so this goes by the turn counter and phase.
        """
        count = duel.turn(self.e)[0]
        self.end_turn()
        before = None
        for _ in range(12):
            now, player, phase = duel.turn(self.e)
            if now > count and player == ME:
                if phase == 2:  # Main Phase
                    return before
                if phase == 0:  # waiting to draw
                    before = duel.life(self.e, ME)
            self.e.press("a", wait=600)
        raise RuntimeError(f"my next turn did not start: turn {duel.turn(self.e)}")


def once(d):
    """Spells that are over when they resolve: (check name, held)."""
    d.activate("Pot of Greed")
    yield "pot of greed", (d.count(ME, "hand"), d.count(ME, "deck")) == (7, 32)
    d.activate("Graceful Charity")
    yield (
        "graceful charity",
        (d.count(ME, "hand"), d.count(ME, "deck"), len(d.grave(ME)))
        == (
            6,
            31,
            3,
        ),
    )
    d.activate("Raigeki", theirs=[*MONSTER, (3, "Haniwa", DEF_DOWN)])
    yield "raigeki", d.cards(OPP) == [] and d.grave(OPP) == ["Haniwa", "Tomozaurus"]
    for card, mine in (("Harpie's Feather Duster", ["Negate Attack"]), ("Heavy Storm", [])):
        d.activate(card, mine=BACK[:1], theirs=BACK)
        yield card.lower(), (d.cards(ME), d.cards(OPP)) == (mine, [])
    d.activate("Giant Trunade", mine=BACK[:1], theirs=BACK)
    yield (
        "giant trunade, not itself",
        (
            d.count(ME, "hand"),
            d.count(OPP, "hand"),
            d.grave(ME),
        )
        == (6, 7, ["Giant Trunade"]),
    )
    d.activate("Stop Defense", theirs=[(2, "Tomozaurus", DEF_UP)])
    yield "stop defense", d.zones(OPP)[2] == ("Tomozaurus", False, True)
    d.activate("Black Pendant", mine=MONSTER)
    yield "black pendant equips", d.cards(ME) == ["Black Pendant", "Tomozaurus"]
    d.activate("Monster Reborn", FROM_GRAVE, grave=[(OPP, "Solitude")])
    yield "monster reborn, their graveyard", d.cards(ME) == ["Solitude"] and d.grave(OPP) == []
    d.activate("Premature Burial", "a " + FROM_GRAVE, grave=[(ME, "Solitude")])
    yield (
        "premature burial",
        (duel.life(d.e, ME) == 7200 and d.cards(ME) == ["Premature Burial", "Solitude"]),
    )
    for card in ("Mystical Space Typhoon", "De-Spell"):
        d.activate(card, AT_THEIR_SPELL, theirs=PEACE)
        yield f"{card.lower()}, their card", d.cards(OPP) == [] and d.grave(ME) == [card]
        # differs: our engine does not let a spell target itself
        d.activate(card, theirs=PEACE)
        yield (
            f"differs: {card.lower()} can target itself",
            (d.cards(OPP) == ["Messenger of Peace"] and d.grave(ME) == [card]),
        )
    d.activate("Remove Trap", theirs=[(7, "Royal Decree", UP)])
    yield "remove trap", d.grave(OPP) == ["Royal Decree"]


def nobleman(d):
    e, bug = d.e, d.id["Man-Eater Bug"]
    e.load(d.start)
    before = []
    for side in (ME, OPP):
        for i in (3, 17):
            e.write(duel.player(e, side) + duel.PILES["deck"][0] + 4 * i, bug | side << 12, 4)
        before.append([c for c in duel.pile(e, side, "deck") if c != bug])
    start, d.start = d.start, e.save()
    d.activate("Nobleman of Crossout", theirs=[(2, "Man-Eater Bug", DEF_DOWN)])
    d.start = start
    mine, theirs = (duel.pile(e, side, "deck") for side in (ME, OPP))
    yield (
        "nobleman of crossout banishes copies from both decks",
        (d.cards(OPP) == [] and bug not in mine + theirs),
    )
    yield (
        "differs: nobleman leaves their deck unshuffled",
        mine != before[0] and theirs == before[1],
    )


def lasting(d):
    """Effects that only show over later turns."""
    d.activate("Change of Heart", "a a a a", theirs=MONSTER)
    taken = d.cards(ME)
    d.end_turn()
    yield "change of heart returns", taken == ["Tomozaurus"] and "Tomozaurus" in d.cards(OPP)
    d.activate("Snatch Steal", "a a a a", theirs=MONSTER)
    d.end_turn()
    yield "snatch steal heals them 1000", duel.life(d.e, OPP) == 9000

    d.activate("Messenger of Peace", "a")
    before = d.next_turn()
    yield "differs: messenger of peace takes 100 without asking", duel.life(d.e, ME) == before - 100

    d.activate("Swords of Revealing Light", "a", theirs=[(2, "Tomozaurus", DEF_DOWN)])
    revealed = d.zones(OPP)[2] == ("Tomozaurus", True, True)
    there = ["Swords of Revealing Light" in d.cards(ME)]
    for _ in range(3):
        d.next_turn()
        there.append("Swords of Revealing Light" in d.cards(ME))
    yield (
        "swords of revealing light lasts three of their turns",
        (revealed and there == [True, True, True, False]),
    )


def checks(e, start, names, report):
    d = Duel(e, start, names)
    return [
        report(name, held, d.seen()) for part in (once, nobleman, lasting) for name, held in part(d)
    ]
