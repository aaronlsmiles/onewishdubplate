"""Draw strokes in non-photo blue under est-line-2's ink, so blue stays separable (hub call 10)."""
import numpy as np
from PIL import Image, ImageDraw

from .geometry import CROP_H, CROP_W, CROP_X0, CROP_Y0, GRID_H, GRID_W

NONPHOTO_BLUE = (164, 221, 237)
# The panel's ground is about 131; anything darker is ink or ink's anti-aliased edge, and blue
# never goes there, so blue never blends into the black ink.
GROUND_MIN_LUM = 112
# Coverage below this is dropped, so every changed pixel is at least half blue and passes is_blue.
COVERAGE_FLOOR = 0.5
SUPERSAMPLE = 4
# The panel's own chroma tops out at 22.
BLUE_MIN_CHROMA = 28


def coverage(strokes, w=GRID_W, h=GRID_H, ss=SUPERSAMPLE):
    canvas = Image.new("L", (w * ss, h * ss), 0)
    draw = ImageDraw.Draw(canvas)
    half = (ss - 1) / 2  # a grid pixel's centre in supersampled pixels
    for s in strokes:
        pts = [(x * ss + half, y * ss + half) for x, y in s.points]
        draw.line(pts, fill=255, width=max(1, round(s.weight * ss)), joint="curve")
    a = np.asarray(canvas, float).reshape(h, ss, w, ss).mean(axis=(1, 3)) / 255.0
    a[a < COVERAGE_FLOOR] = 0.0
    return a


def composite(panel_rgb, alpha):
    ground = panel_rgb.astype(float).mean(axis=2) >= GROUND_MIN_LUM
    a = np.where(ground, alpha, 0.0)[..., None]
    out = panel_rgb.astype(float) * (1 - a) + np.array(NONPHOTO_BLUE, float) * a
    return np.where(a > 0, np.rint(out), panel_rgb).astype(np.uint8)


def is_blue(rgb):
    x = rgb.astype(int)
    chroma = x.max(axis=2) - x.min(axis=2)
    return (chroma >= BLUE_MIN_CHROMA) & (x[..., 2] >= x[..., 0]) & (x[..., 2] >= x[..., 1])


def genesis_crop(rgb):
    return rgb[CROP_Y0:CROP_Y0 + CROP_H, CROP_X0:CROP_X0 + CROP_W]


def save_png(rgb, path):
    Image.fromarray(rgb, "RGB").save(path, format="PNG", optimize=False)
