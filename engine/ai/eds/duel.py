"""The duel in The Eternal Duelist Soul (GBA, USA) as it sits in memory.

Addresses are from the CosmicScribe64/eds-decomp decompilation (include/duel.h).
"""

DUEL = 0x020192E0
PLAYER, ZONE = 0xD64, 0x94
PILES = {"hand": (0x684, 0x002), "deck": (0x7C4, 0x003), "grave": (0x904, 0x004)}


def player(e, p):
    return DUEL + 4 + p * PLAYER


def life(e, p):
    return e.read(player(e, p), 2)


def pile(e, p, name):
    """The card ids in a hand, deck or graveyard, in order."""
    cards, count = PILES[name]
    base = player(e, p)
    return [e.read(base + cards + 4 * i, 4) & 0xFFF for i in range(e.read(base + count))]


def zones(e, p):
    """(zone, card id, defense, face up) for each occupied zone: 0-4 monsters, 5-9 spells and traps, 10 field."""
    found = []
    for z in range(11):
        at = player(e, p) + 0x28 + z * ZONE
        card = e.read(at, 4) & 0xFFF
        if card:
            flags = e.read(at + 6)
            found.append((z, card, flags & 1, flags >> 1 & 1))
    return found


def turn(e):
    """(turn count, turn player, phase). The first turn is count 0."""
    flags = e.read(DUEL + 0x1B12)
    return e.read(DUEL + 0x1B10, 2), flags >> 1 & 1, flags >> 2 & 7


def describe(e):
    lines = ["turn {}, player {} to play, phase {}".format(*turn(e))]
    for p in (0, 1):
        counts = {name: len(pile(e, p, name)) for name in PILES}
        lines.append(
            f"player {p}: life {life(e, p)} {counts} hand {pile(e, p, 'hand')} zones {zones(e, p)}"
        )
    return "\n".join(lines)


# Card ids run alphabetically from 1 and index the name and stats tables in the ROM.
def cards(rom):
    """{card id: (name, level, attack, defense, kind)} read from the reader's own ROM."""
    data = open(rom, "rb").read()
    found = {}
    for card in range(1, 821):
        name = (
            data[0x22C720 + card * 0x40 : 0x22C720 + (card + 1) * 0x40]
            .split(b"\0")[0]
            .decode("latin1")
        )
        word = int.from_bytes(data[0x621DE0 + card * 4 : 0x621DE0 + card * 4 + 4], "little")
        found[card] = (
            name,
            word >> 25 & 15,
            (word >> 9 & 0x1FF) * 10,
            (word & 0x1FF) * 10,
            word >> 18 & 3,
        )
    return found


def set_hand(e, p, ids):
    base = player(e, p)
    for i, card in enumerate(ids):
        e.write(base + PILES["hand"][0] + 4 * i, card | p << 12, 4)
    e.write(base + PILES["hand"][1], len(ids))


def place(e, p, zone, card, serial):
    """Puts a card into a field zone face up in attack position, as if it had been there a while."""
    at = player(e, p) + 0x28 + zone * ZONE
    e.write(at, card | p << 12, 4)
    e.write(at + 4, serial, 2)
    e.write(at + 6, 2)
