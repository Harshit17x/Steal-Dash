#!/usr/bin/env python3
"""Generate the 512x256 4x2 (8-cell) expression face atlas for Steal & Dash."""
from pathlib import Path
import struct
import zlib

WIDTH = 512
HEIGHT = 256
CELL = 128

# Row 0: (0,0)=happy, (1,0)=determined, (2,0)=panic, (3,0)=wink
# Row 1: (0,1)=smug,  (1,1)=shocked,    (2,1)=sleepy,(3,1)=cheer

INK = (29, 36, 51, 255)
WHITE = (255, 255, 255, 255)
CHEEK = (255, 138, 154, 210)
SWEAT = (54, 227, 255, 235)
TONGUE = (255, 92, 138, 255)
GOLD = (255, 197, 49, 255)

# The V3 avatar head is narrower (0.40 m vs 0.48 m) while the runtime decal quad keeps
# its 0.38 x 0.34 m size, so features are drawn at full size and then shrunk about the
# face centre to keep eyes/mouth inside the flat front of the head.
FEATURE_SCALE = 0.84
FEATURE_PIVOT = (64.0, 66.0)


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
    if 0 <= x < WIDTH and 0 <= y < HEIGHT:
        idx = (y * WIDTH + x) * 4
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
    fill_rect(buf, ox + 16, oy + 68, 20, 10, CHEEK)
    fill_rect(buf, ox + 92, oy + 68, 20, 10, CHEEK)
    for ex in (ox + 38, ox + 90):
        fill_circle(buf, ex, oy + 48, 13, INK)
        fill_circle(buf, ex - 4, oy + 42, 4.5, WHITE)
    fill_rect(buf, ox + 40, oy + 80, 48, 8, INK)
    fill_circle(buf, ox + 64, oy + 88, 18, INK)
    fill_rect(buf, ox + 46, oy + 80, 36, 12, WHITE)
    fill_rect(buf, ox + 52, oy + 92, 24, 10, TONGUE)


def draw_determined(buf: bytearray, ox: int, oy: int) -> None:
    for i in range(28):
        fill_rect(buf, ox + 22 + i, oy + 24 + i // 3, 6, 8, INK)
        fill_rect(buf, ox + 100 - i, oy + 24 + i // 3, 6, 8, INK)
    for ex in (ox + 38, ox + 90):
        fill_rect(buf, ex - 10, oy + 42, 20, 18, INK)
        fill_rect(buf, ex - 6, oy + 44, 7, 7, WHITE)
    fill_rect(buf, ox + 42, oy + 84, 38, 8, INK)
    fill_rect(buf, ox + 78, oy + 76, 12, 10, INK)


def draw_panic(buf: bytearray, ox: int, oy: int) -> None:
    fill_rect(buf, ox + 24, oy + 22, 24, 7, INK)
    fill_rect(buf, ox + 80, oy + 22, 24, 7, INK)
    for ex in (ox + 38, ox + 90):
        fill_circle(buf, ex, oy + 52, 16, INK)
        fill_circle(buf, ex, oy + 52, 11, WHITE)
        fill_circle(buf, ex, oy + 52, 5, INK)
        fill_rect(buf, ex - 6, oy + 44, 4, 4, WHITE)
    fill_circle(buf, ox + 64, oy + 92, 15, INK)
    fill_circle(buf, ox + 64, oy + 94, 9, TONGUE)
    fill_rect(buf, ox + 106, oy + 26, 10, 20, SWEAT)
    fill_circle(buf, ox + 111, oy + 44, 6, SWEAT)


def draw_wink(buf: bytearray, ox: int, oy: int) -> None:
    fill_rect(buf, ox + 16, oy + 68, 20, 10, CHEEK)
    fill_rect(buf, ox + 92, oy + 68, 20, 10, CHEEK)
    fill_circle(buf, ox + 38, oy + 48, 13, INK)
    fill_circle(buf, ox + 34, oy + 42, 4.5, WHITE)
    # Crisp wink arch on right eye
    for i in range(28):
        dx = i - 14
        arc_y = int(oy + 42 + (dx * dx) * 0.05)
        fill_rect(buf, ox + 90 + dx, arc_y, 5, 7, INK)
    fill_rect(buf, ox + 38, oy + 82, 52, 8, INK)
    fill_rect(buf, ox + 46, oy + 90, 36, 7, INK)


def draw_smug(buf: bytearray, ox: int, oy: int) -> None:
    # Flat cool half-lidded brows & eyes + wry smirk
    fill_rect(buf, ox + 22, oy + 32, 30, 8, INK)
    fill_rect(buf, ox + 76, oy + 28, 30, 8, INK)
    for ex in (ox + 38, ox + 90):
        fill_rect(buf, ex - 12, oy + 42, 24, 14, INK)
        fill_rect(buf, ex - 6, oy + 44, 7, 6, WHITE)
    fill_rect(buf, ox + 42, oy + 84, 34, 7, INK)
    fill_rect(buf, ox + 74, oy + 78, 14, 7, INK)


def draw_shocked(buf: bytearray, ox: int, oy: int) -> None:
    fill_rect(buf, ox + 24, oy + 18, 22, 7, INK)
    fill_rect(buf, ox + 82, oy + 18, 22, 7, INK)
    for ex in (ox + 38, ox + 90):
        fill_circle(buf, ex, oy + 48, 17, INK)
        fill_circle(buf, ex, oy + 48, 11, WHITE)
        fill_circle(buf, ex, oy + 48, 6, INK)
        fill_circle(buf, ex - 5, oy + 42, 4, WHITE)
    fill_circle(buf, ox + 64, oy + 90, 12, INK)
    fill_circle(buf, ox + 64, oy + 90, 6, GOLD)


def draw_sleepy(buf: bytearray, ox: int, oy: int) -> None:
    # Closed eyes for both sleepy mood and 0.12s natural blink
    fill_rect(buf, ox + 22, oy + 50, 32, 8, INK)
    fill_rect(buf, ox + 74, oy + 50, 32, 8, INK)
    fill_rect(buf, ox + 26, oy + 56, 24, 4, INK)
    fill_rect(buf, ox + 78, oy + 56, 24, 4, INK)
    fill_rect(buf, ox + 48, oy + 84, 32, 6, INK)


def draw_cheer(buf: bytearray, ox: int, oy: int) -> None:
    fill_rect(buf, ox + 14, oy + 66, 22, 12, CHEEK)
    fill_rect(buf, ox + 92, oy + 66, 22, 12, CHEEK)
    for cx in (ox + 38, ox + 90):
        for i in range(28):
            dx = i - 14
            arc_y = int(oy + 38 + (dx * dx) * 0.06)
            fill_rect(buf, cx + dx, arc_y, 6, 8, INK)
        fill_circle(buf, cx, oy + 54, 4, WHITE)
    fill_rect(buf, ox + 36, oy + 76, 56, 8, INK)
    fill_circle(buf, ox + 64, oy + 88, 22, INK)
    fill_rect(buf, ox + 44, oy + 78, 40, 12, WHITE)
    fill_rect(buf, ox + 50, oy + 92, 28, 12, TONGUE)


def shrink_features(src: bytearray) -> bytearray:
    """Nearest-neighbour rescale of every cell's artwork about FEATURE_PIVOT."""
    if FEATURE_SCALE == 1.0:
        return src
    out = bytearray(WIDTH * HEIGHT * 4)
    px, py = FEATURE_PIVOT
    for cy in range(HEIGHT // CELL):
        for cx in range(WIDTH // CELL):
            ox, oy = cx * CELL, cy * CELL
            for y in range(CELL):
                sy = int(round(py + (y + 0.5 - py) / FEATURE_SCALE - 0.5))
                if not 0 <= sy < CELL:
                    continue
                for x in range(CELL):
                    sx = int(round(px + (x + 0.5 - px) / FEATURE_SCALE - 0.5))
                    if not 0 <= sx < CELL:
                        continue
                    si = ((oy + sy) * WIDTH + ox + sx) * 4
                    di = ((oy + y) * WIDTH + ox + x) * 4
                    out[di : di + 4] = src[si : si + 4]
    return out


def main() -> None:
    pixels = bytearray(WIDTH * HEIGHT * 4)
    draw_happy(pixels, 0 * CELL, 0 * CELL)
    draw_determined(pixels, 1 * CELL, 0 * CELL)
    draw_panic(pixels, 2 * CELL, 0 * CELL)
    draw_wink(pixels, 3 * CELL, 0 * CELL)
    draw_smug(pixels, 0 * CELL, 1 * CELL)
    draw_shocked(pixels, 1 * CELL, 1 * CELL)
    draw_sleepy(pixels, 2 * CELL, 1 * CELL)
    draw_cheer(pixels, 3 * CELL, 1 * CELL)
    pixels = shrink_features(pixels)

    out_path = Path(__file__).resolve().parents[2] / "public/assets/textures/faces.png"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(make_png(WIDTH, HEIGHT, pixels))
    print(f"Generated {out_path} ({out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
