#!/usr/bin/env python3
"""Generate the 256x256 8x8 color palette texture for Steal & Dash (bright daytime toy palette)."""
from pathlib import Path
import struct
import zlib

# 8x8 swatches (row 0 = top of PNG, row 7 = bottom of PNG)
# High saturation & daytime lightness while preserving exact swatch indices.
PALETTE = [
    # Row 0: Safe Hub & Zone Floors/Walls
    ["#2ee6b8", "#334663", "#fffdf7", "#40c4ff", "#2f80ff", "#ffc531", "#a65e2e", "#7a235a"],
    # Row 1: Zone 3, Hazards & Hub Accent (#5bd16a at (7,1))
    ["#d9264e", "#ff3366", "#e2e8f0", "#ff9438", "#ffe047", "#14d2f0", "#8de62e", "#5bd16a"],
    # Row 2: Tycoon Pads, Pedestals & Hub Floor/Wall (#f4efe6 at (5,2), #e8d8b8 at (7,2)); (6,2) = WOOD oak/leather
    ["#3ddc5f", "#f1f5f9", "#ffc531", "#fff28a", "#e85bff", "#f4efe6", "#c68a4f", "#e8d8b8"],
    # Row 3: Relic Rarity & Z1 Accent (#2fd6ff at (2,3))
    ["#ffd036", "#4cd964", "#2fd6ff", "#b05bff", "#ff4757", "#36e3ff", "#e8f8ff", "#ff5ca8"],
    # Row 4: Player, Warden & Z3 Floor (#f6e7c1 at (7,4))
    ["#26b4ff", "#2549a8", "#ffd9b3", "#1d2433", "#5b21b6", "#ff2e4c", "#ffb020", "#f6e7c1"],
    # Row 5: Bots & Pets
    ["#20d4be", "#9b6bff", "#99e632", "#ff983d", "#1cd6f2", "#ef3e4a", "#d946ef", "#ffe652"],
    # Row 6: Architectural Accents & Zone Accents/Walls (Z2 Accent #ff3d9a at (5,6), Z3 Wall #2b3a67 at (6,6)); (7,6) = WOOD_DARK walnut
    ["#4d607d", "#7488a6", "#c6d3e3", "#2fa4ff", "#ea6a28", "#ff3d9a", "#2b3a67", "#5c3a22"],
    # Row 7: Toy Zone Surfaces (Keep WHITE7=(0,7) #ffffff for shirt/pants vertex tinting!)
    ["#ffffff", "#fff9d6", "#dff1ff", "#9fd2ff", "#fbe6f0", "#b9a2ff", "#fff4c2", "#221c4a"],
]


def hex_to_rgba(hex_color: str) -> tuple[int, int, int, int]:
    h = hex_color.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255


def make_png(width: int, height: int, pixels: bytearray) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", crc)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        start = y * stride
        raw.extend(pixels[start : start + stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def main() -> None:
    size = 256
    cell = size // 8
    pixels = bytearray(size * size * 4)

    for py in range(size):
        row = py // cell
        for px in range(size):
            col = px // cell
            r, g, b, a = hex_to_rgba(PALETTE[row][col])
            idx = (py * size + px) * 4
            pixels[idx : idx + 4] = bytes((r, g, b, a))

    out_path = Path(__file__).resolve().parents[2] / "public/assets/textures/palette.png"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(make_png(size, size, pixels))
    print(f"Generated {out_path} ({out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
