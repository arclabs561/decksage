"""Run a GBA game without a window: frames, buttons, memory, states and screenshots.

Needs Homebrew's mgba and a C compiler. The library is built into data-local/, which git ignores.
"""

import ctypes
import os
import struct
import subprocess
import zlib


HERE = os.path.dirname(os.path.abspath(__file__))
MGBA = "/opt/homebrew/opt/mgba"
KEYS = {
    name: 1 << bit for bit, name in enumerate("a b select start right left up down r l".split())
}


def build(scratch):
    out = os.path.join(scratch, "libgba.dylib")
    source = os.path.join(HERE, "gba.c")
    if not os.path.exists(out) or os.path.getmtime(out) < os.path.getmtime(source):
        subprocess.run(
            [
                "nice",
                "clang",
                "-O2",
                "-dynamiclib",
                "-o",
                out,
                source,
                f"-I{MGBA}/include",
                f"-L{MGBA}/lib",
                "-lmgba",
                f"-Wl,-rpath,{MGBA}/lib",
            ],
            check=True,
        )
    return out


class Emulator:
    def __init__(self, rom, scratch):
        self.lib = ctypes.CDLL(build(scratch))
        self.lib.gba_state_size.restype = ctypes.c_size_t
        self.lib.gba_video.restype = ctypes.c_void_p
        self.lib.gba_read8.restype = ctypes.c_uint32
        if not self.lib.gba_open(rom.encode()):
            raise RuntimeError(f"cannot open {rom}")

    def run(self, frames=1, keys=""):
        mask = 0
        for name in keys.split():
            mask |= KEYS[name]
        self.lib.gba_run(mask, frames)

    def press(self, keys, hold=4, wait=20):
        self.run(hold, keys)
        self.run(wait)

    def read(self, address, size=1):
        return sum(self.lib.gba_read8(address + i) << (8 * i) for i in range(size))

    def write(self, address, value, size=1):
        for i in range(size):
            self.lib.gba_write8(address + i, (value >> (8 * i)) & 0xFF)

    def save(self):
        state = ctypes.create_string_buffer(self.lib.gba_state_size())
        if not self.lib.gba_save(state):
            raise RuntimeError("save state failed")
        return state.raw

    def load(self, state):
        if not self.lib.gba_load(ctypes.create_string_buffer(state, len(state))):
            raise RuntimeError("load state failed")

    def screenshot(self, path):
        pixels = ctypes.string_at(self.lib.gba_video(), 256 * 224 * 4)
        rows = bytearray()
        for y in range(160):
            rows.append(0)
            line = pixels[y * 1024 : y * 1024 + 960]
            for x in range(0, 960, 4):
                rows += line[x : x + 3]

        def chunk(kind, data):
            return (
                struct.pack(">I", len(data))
                + kind
                + data
                + struct.pack(">I", zlib.crc32(kind + data))
            )

        with open(path, "wb") as out:
            out.write(
                b"\x89PNG\r\n\x1a\n"
                + chunk(b"IHDR", struct.pack(">IIBBBBB", 240, 160, 8, 2, 0, 0, 0))
            )
            out.write(chunk(b"IDAT", zlib.compress(bytes(rows))) + chunk(b"IEND", b""))
