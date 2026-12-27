#!/usr/bin/env python3
"""Split mockup 02 into a center-planet layer, a field layer, and letter slices."""

from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

SRC = Path("/home/ubuntu/.cursor/projects/workspace/uploads/02_0676.jpg")
OUT = Path("/workspace/assets/mockup02")

CX, CY = 669.5, 311.5
RADIUS, FEATHER = 100.0, 16.0


def main() -> None:
    src = Image.open(SRC).convert("RGB")
    rgb = np.asarray(src).astype(np.float32)
    h, w = rgb.shape[:2]
    lum = rgb.mean(axis=2)
    yy, xx = np.mgrid[0:h, 0:w]
    dist = np.hypot(xx - CX, yy - CY)

    center_a = np.clip((RADIUS + FEATHER - dist) / FEATHER, 0.0, 1.0)

    # Keep the anamorphic streak out of the center-planet layer once it leaves
    # the planet body. A vertical-contrast test also bites the bright rim, so
    # the cut is limited to the flare band beside the disk.
    # The bright streak leaves the disk on the lit right rim. Cut it at the
    # silhouette so layer 1 is only the planet.
    right_edge = CX + 78.0
    flare_band = (np.abs(yy - 336.0) <= 16.0) & ((xx > right_edge) | (xx < CX - 92.0))
    cut = np.where(
        xx > right_edge,
        np.clip((xx - right_edge) / 2.0, 0.0, 1.0),
        np.clip((CX - 92.0 - xx) / 2.0, 0.0, 1.0),
    )
    center_a = np.where(flare_band, center_a * (1.0 - cut), center_a)

    region = np.zeros((h, w), dtype=bool)
    region[466:540, 348:880] = True
    title_a = np.where(region, np.clip((lum - 14.0) / 26.0, 0.0, 1.0), 0.0)
    blurred = Image.fromarray((title_a * 255).astype(np.uint8), mode="L").filter(
        ImageFilter.GaussianBlur(0.45)
    )
    title_a = np.where(region, np.asarray(blurred).astype(np.float32) / 255.0, 0.0)

    mask = title_a > 0.12
    seen = np.zeros_like(mask, dtype=bool)
    keep = np.zeros_like(mask, dtype=bool)
    ys, xs = np.where(mask)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if seen[y, x]:
            continue
        queue = deque([(y, x)])
        seen[y, x] = True
        pts = [(y, x)]
        while queue:
            cy0, cx0 = queue.popleft()
            for ny in (cy0 - 1, cy0, cy0 + 1):
                for nx in (cx0 - 1, cx0, cx0 + 1):
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        queue.append((ny, nx))
                        pts.append((ny, nx))
        if len(pts) >= 8:
            for py, px in pts:
                keep[py, px] = True
    core = Image.fromarray(keep.astype(np.uint8) * 255, mode="L").filter(ImageFilter.MaxFilter(3))
    title_a = np.where(
        np.asarray(core) > 0,
        np.where(region, np.clip((lum - 8.0) / 30.0, 0.0, 1.0), 0.0),
        0.0,
    )
    title_a = np.where(keep, np.maximum(title_a, np.clip((lum - 14.0) / 26.0, 0.0, 1.0)), title_a)

    # Field is the full frame with the title removed. The center planet sits on
    # top with the same source pixels, so partial rim alpha still reconstructs.
    field_rgb = rgb * (1.0 - title_a)[..., None]

    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(field_rgb, 0, 255).astype(np.uint8), "RGB").save(
        OUT / "field.png", optimize=True
    )
    Image.fromarray(np.dstack([rgb, center_a * 255.0]).astype(np.uint8), "RGBA").save(
        OUT / "center.png", optimize=True
    )

    letters = [
        ("m", 348, 466, 450, 540),
        ("u", 458, 466, 496, 508),
        ("l1", 504, 466, 542, 508),
        ("t", 546, 466, 582, 508),
        ("i", 588, 466, 612, 508),
        ("v", 618, 466, 660, 508),
        ("e", 664, 466, 702, 508),
        ("r", 708, 466, 746, 508),
        ("s", 750, 466, 788, 508),
        ("a", 790, 466, 834, 508),
        ("l2", 838, 466, 878, 540),
    ]
    meta = []
    for name, x0, y0, x1, y1 in letters:
        crop_a = title_a[y0:y1, x0:x1]
        ys, xs = np.where(crop_a > 0.03)
        pad = 2
        xa = max(int(xs.min()) - pad, 0)
        xb = min(int(xs.max()) + pad + 1, crop_a.shape[1])
        ya = max(int(ys.min()) - pad, 0)
        yb = min(int(ys.max()) + pad + 1, crop_a.shape[0])
        piece_rgb = rgb[y0:y1, x0:x1][ya:yb, xa:xb]
        piece_a = crop_a[ya:yb, xa:xb]
        Image.fromarray(np.dstack([piece_rgb, piece_a * 255.0]).astype(np.uint8), "RGBA").save(
            OUT / f"letter-{name}.png", optimize=True
        )
        meta.append(
            {
                "name": name,
                "x": int(x0 + xa),
                "y": int(y0 + ya),
                "w": int(xb - xa),
                "h": int(yb - ya),
            }
        )
        print(meta[-1])

    # Straight-alpha composite of the layers, matching browser source-over.
    ca = center_a[..., None]
    comp = rgb * ca + field_rgb * (1.0 - ca)
    for item in meta:
        piece = np.asarray(Image.open(OUT / f"letter-{item['name']}.png")).astype(np.float32)
        x, y, pw, ph = item["x"], item["y"], item["w"], item["h"]
        la = piece[:, :, 3:4] / 255.0
        comp[y : y + ph, x : x + pw] = piece[:, :, :3] * la + comp[y : y + ph, x : x + pw] * (1.0 - la)
    err = np.abs(comp - rgb)
    print("recon mae", float(err.mean()), "max", float(err.max()))
    Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8)).save("/tmp/m02-build/recon2.png")
    Image.fromarray(np.dstack([rgb, center_a * 255.0]).astype(np.uint8), "RGBA").save(
        "/tmp/m02-build/center-final.png"
    )


if __name__ == "__main__":
    main()
