#!/usr/bin/env python3
"""Draw the Časovač stopwatch icons. No third-party imaging library."""

import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent
BLUE = (31, 111, 235, 255)
WHITE = (255, 255, 255, 255)
YELLOW = (255, 214, 10, 255)


def chunk(tag: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(tag + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)


def write_png(path: Path, size: int, rows: list[bytearray]) -> None:
    raw = bytearray()
    for row in rows:
        raw.append(0)
        raw.extend(row)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def over(dst, src):
    sa = src[3] / 255
    if sa <= 0:
        return dst
    da = dst[3] / 255
    out_a = sa + da * (1 - sa)
    if out_a <= 0:
        return (0, 0, 0, 0)
    rgb = []
    for i in range(3):
        rgb.append(int((src[i] * sa + dst[i] * da * (1 - sa)) / out_a))
    rgb.append(int(out_a * 255))
    return tuple(rgb)


def cover(sd: float, aa: float) -> float:
    return max(0.0, min(1.0, 0.5 - sd / aa))


def sd_circle(x, y, cx, cy, r):
    return math.hypot(x - cx, y - cy) - r


def sd_round_box(x, y, cx, cy, hw, hh, r):
    dx = abs(x - cx) - hw + r
    dy = abs(y - cy) - hh + r
    return math.hypot(max(dx, 0.0), max(dy, 0.0)) + min(max(dx, dy), 0.0) - r


def sd_segment(x, y, ax, ay, bx, by):
    vx, vy = x - ax, y - ay
    ux, uy = bx - ax, by - ay
    length = ux * ux + uy * uy
    t = 0.0 if length == 0 else max(0.0, min(1.0, (vx * ux + vy * uy) / length))
    return math.hypot(x - (ax + ux * t), y - (ay + uy * t))


def paint(px: float, py: float, d: float, color, dest, aa: float):
    alpha = cover(d, aa)
    if alpha <= 0:
        return dest
    src = (color[0], color[1], color[2], int(255 * alpha))
    return over(dest, src)


def scene(x: float, y: float, rounded: bool, maskable: bool):
    if rounded and not maskable:
        color = paint(x, y, sd_round_box(x, y, 0.5, 0.5, 0.5, 0.5, 0.22), BLUE, (0, 0, 0, 0), 0.012)
    else:
        color = BLUE

    scale = 0.76 if maskable else 1.0
    cx, cy = 0.5, 0.545

    def place(px, py):
        return cx + (px - 0.5) * scale, cy + (py - 0.545) * scale

    crown = sd_round_box(x, y, *place(0.5, 0.205), 0.045 * scale, 0.055 * scale, 0.028 * scale)
    color = paint(x, y, crown, WHITE, color, 0.008)
    face_c = place(0.5, 0.56)
    color = paint(x, y, sd_circle(x, y, *face_c, 0.30 * scale), WHITE, color, 0.008)
    color = paint(x, y, sd_circle(x, y, *face_c, 0.232 * scale), BLUE, color, 0.008)

    fcx, fcy = face_c
    for ang in (0, 90, 180, 270):
        rad = math.radians(ang - 90)
        ax = fcx + math.cos(rad) * 0.155 * scale
        ay = fcy + math.sin(rad) * 0.155 * scale
        bx = fcx + math.cos(rad) * 0.205 * scale
        by = fcy + math.sin(rad) * 0.205 * scale
        color = paint(x, y, sd_segment(x, y, ax, ay, bx, by) - 0.012 * scale, WHITE, color, 0.006)

    def hand(angle, length, thick, ink):
        rad = math.radians(angle - 90)
        bx = fcx + math.cos(rad) * length
        by = fcy + math.sin(rad) * length
        return paint(x, y, sd_segment(x, y, fcx, fcy, bx, by) - thick, ink, color, 0.006)

    color = hand(-10, 0.125 * scale, 0.018 * scale, WHITE)
    color = hand(70, 0.175 * scale, 0.011 * scale, YELLOW)
    color = paint(x, y, sd_circle(x, y, fcx, fcy, 0.028 * scale), WHITE, color, 0.006)
    return color


def render(size: int, rounded: bool, maskable: bool, samples: int) -> list[bytearray]:
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(samples):
                for sx in range(samples):
                    px = (x + (sx + 0.5) / samples) / size
                    py = (y + (sy + 0.5) / samples) / size
                    pixel = scene(px, py, rounded, maskable)
                    for i in range(4):
                        acc[i] += pixel[i]
            count = samples * samples
            row.extend(int(channel / count) for channel in acc)
        rows.append(row)
    return rows


def main() -> None:
    specs = [
        ("favicon-32.png", 32, True, False, 3),
        ("apple-touch-icon.png", 180, False, False, 3),
        ("icon-192.png", 192, True, False, 3),
        ("icon-512.png", 512, True, False, 2),
        ("icon-512-maskable.png", 512, False, True, 2),
    ]
    for name, size, rounded, maskable, samples in specs:
        print(f"rendering {name}", flush=True)
        write_png(OUT / name, size, render(size, rounded, maskable, samples))
        print(f"wrote {name}", flush=True)


if __name__ == "__main__":
    main()
