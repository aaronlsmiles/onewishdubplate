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


def stroke_mask(stroke, ss=SUPERSAMPLE):
    """(x0, y0, mask): the grid pixels one stroke covers after the coverage floor, in a local window."""
    pts = np.asarray(stroke.points, float)
    pad = stroke.weight + 2
    x0 = max(int(np.floor(pts[:, 0].min() - pad)), 0)
    y0 = max(int(np.floor(pts[:, 1].min() - pad)), 0)
    x1 = min(int(np.ceil(pts[:, 0].max() + pad)) + 1, GRID_W)
    y1 = min(int(np.ceil(pts[:, 1].max() + pad)) + 1, GRID_H)
    w, h = x1 - x0, y1 - y0
    canvas = Image.new("L", (w * ss, h * ss), 0)
    half = (ss - 1) / 2
    ImageDraw.Draw(canvas).line([((x - x0) * ss + half, (y - y0) * ss + half) for x, y in pts],
                                fill=255, width=max(1, round(stroke.weight * ss)), joint="curve")
    a = np.asarray(canvas, float).reshape(h, ss, w, ss).mean(axis=(1, 3)) / 255.0
    return x0, y0, a >= COVERAGE_FLOOR


def ground_mask(panel_rgb):
    return panel_rgb.astype(float).mean(axis=2) >= GROUND_MIN_LUM


def visible_px(stroke, ground):
    """(pixels that land on ground and so show blue, all pixels the stroke covers)."""
    x0, y0, m = stroke_mask(stroke)
    return int((m & ground[y0:y0 + m.shape[0], x0:x0 + m.shape[1]]).sum()), int(m.sum())


def visible_share(stroke, ground):
    """Share of a stroke's pixels that land on ground, where the blue shows rather than under ink."""
    v, n = visible_px(stroke, ground)
    return v / n if n else 0.0
