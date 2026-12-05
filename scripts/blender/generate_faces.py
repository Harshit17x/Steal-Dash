#!/usr/bin/env python3
"""Generate the 64x64 2x2 expression face atlas for Steal & Dash characters."""
from pathlib import Path
import struct
import zlib

SIZE = 64
CELL = 32  # 2x2 grid: (0,0)=happy, (1,0)=determined, (0,1)=panic, (1,1)=wink

INK = (29, 36, 51, 255)
WHITE = (255, 255, 255, 255)
CHEEK = (255, 138, 154, 190)
SWEAT = (54, 227, 255, 235)
TONGUE = (255, 92, 138, 255)
CLEAR = (0, 0, 0, 0)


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


def set_px(buf: bytearray, x: int, y: int, rgba: tuple[int, int, int, int]) -> None:
    if 0 <= x < SIZE and 0 <= y < SIZE:
        idx = (y * SIZE + x) * 4
        buf[idx : idx + 4] = bytes(rgba)


def fill_rect(buf: bytearray, x0: int, y0: int, w: int, h: int, rgba: tuple[int, int, int, int]) -> None:
    for y in range(y0, y0 + h):
        for x in range(x0, x0 + w):
            set_px(buf, x, y, rgba)


def fill_circle(buf: bytearray, cx: float, cy: float, r: float, rgba: tuple[int, int, int, int]) -> None:
    r2 = r * r
    for y in range(int(cy - r - 1), int(cy + r + 2)):
        for x in range(int(cx - r - 1), int(cx + r + 2)):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r2:
                set_px(buf, x, y, rgba)


def draw_happy(buf: bytearray, ox: int, oy: int) -> None:
    # Rosy cheeks
    fill_rect(buf, ox + 4, oy + 17, 5, 3, CHEEK)
    fill_rect(buf, ox + 23, oy + 17, 5, 3, CHEEK)
    # Big shiny eyes
    for ex in (ox + 9, ox + 22):
        fill_circle(buf, ex, oy + 12, 3.1, INK)
        fill_rect(buf, ex - 1, oy + 10, 2, 2, WHITE)
    # Happy open smile
    fill_rect(buf, ox + 10, oy + 20, 12, 2, INK)
    fill_rect(buf, ox + 11, oy + 22, 10, 3, INK)
    fill_rect(buf, ox + 12, oy + 21, 8, 2, WHITE)
    fill_rect(buf, ox + 13, oy + 23, 6, 2, TONGUE)


def draw_determined(buf: bytearray, ox: int, oy: int) -> None:
    # Angled brows
    for i in range(6):
        fill_rect(buf, ox + 6 + i, oy + 7 + i // 2, 2, 2, INK)
        fill_rect(buf, ox + 24 - i, oy + 7 + i // 2, 2, 2, INK)
    # Focused eyes
    for ex in (ox + 9, ox + 22):
        fill_rect(buf, ex - 2, oy + 11, 5, 4, INK)
        fill_rect(buf, ex - 1, oy + 11, 2, 2, WHITE)
    # Confident smirk
    fill_rect(buf, ox + 11, oy + 21, 9, 2, INK)
    fill_rect(buf, ox + 19, oy + 19, 3, 2, INK)


def draw_panic(buf: bytearray, ox: int, oy: int) -> None:
    # Raised brows
    fill_rect(buf, ox + 6, oy + 6, 5, 2, INK)
    fill_rect(buf, ox + 21, oy + 6, 5, 2, INK)
    # Wide eyes with tiny pupils
    for ex in (ox + 9, ox + 22):
        fill_circle(buf, ex, oy + 13, 3.8, INK)
        fill_circle(buf, ex, oy + 13, 2.7, WHITE)
        fill_rect(buf, ex - 1, oy + 12, 2, 2, INK)
    # Open "O" mouth
    fill_circle(buf, ox + 16, oy + 23, 3.6, INK)
    fill_circle(buf, ox + 16, oy + 23, 2.0, TONGUE)
    # Sweat drop
    fill_rect(buf, ox + 27, oy + 7, 3, 5, SWEAT)
    set_px(buf, ox + 28, oy + 6, SWEAT)


def draw_wink(buf: bytearray, ox: int, oy: int) -> None:
    # Cheeks
    fill_rect(buf, ox + 4, oy + 17, 5, 3, CHEEK)
    fill_rect(buf, ox + 23, oy + 17, 5, 3, CHEEK)
    # Left happy eye
    fill_circle(buf, ox + 9, oy + 12, 3.1, INK)
    fill_rect(buf, ox + 8, oy + 10, 2, 2, WHITE)
    # Right wink ^ arc
    fill_rect(buf, ox + 19, oy + 12, 2, 2, INK)
    fill_rect(buf, ox + 21, oy + 10, 3, 2, INK)
    fill_rect(buf, ox + 24, oy + 12, 2, 2, INK)
    # Grin
    fill_rect(buf, ox + 10, oy + 20, 12, 2, INK)
    fill_rect(buf, ox + 12, oy + 22, 8, 2, INK)


def main() -> None:
    pixels = bytearray(SIZE * SIZE * 4)
    draw_happy(pixels, 0, 0)
    draw_determined(pixels, CELL, 0)
    draw_panic(pixels, 0, CELL)
    draw_wink(pixels, CELL, CELL)

    out_path = Path(__file__).resolve().parents[2] / "public/assets/textures/faces.png"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(make_png(SIZE, SIZE, pixels))
    print(f"Generated {out_path} ({out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
