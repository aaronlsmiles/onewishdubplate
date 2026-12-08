"""Ellipse guides fitted round lamp centres marked by hand (centres.json)."""
import json
from pathlib import Path

import cv2
import numpy as np

from .strokes import clipped_strokes

INK_MAX_LUM = 90  # the panel's ground is about 131; ink is darker than this


def ink_mask(panel_rgb):
    return panel_rgb.astype(float).mean(axis=2) < INK_MAX_LUM


def load_centres(path=None):
    path = path or Path(__file__).parent / "centres.json"
    return json.loads(Path(path).read_text())


def fit_ellipse(ink, cx, cy, r):
    """Fit to ink pixels in an annulus round the marked centre; fall back to the marked circle
    if the fit wanders more than r/2 or its axes leave [r/2, 2r]."""
    ys, xs = np.nonzero(ink)
    dist = np.hypot(xs - cx, ys - cy)
    sel = (dist > 0.5 * r) & (dist < 1.6 * r)
    if sel.sum() >= 12:
        (ex, ey), (w, h), ang = cv2.fitEllipse(np.c_[xs[sel], ys[sel]].astype(np.float32))
        a, b = w / 2, h / 2
        if np.hypot(ex - cx, ey - cy) <= 0.5 * r and 0.5 * r <= min(a, b) and max(a, b) <= 2 * r:
            return {"cx": float(ex), "cy": float(ey), "a": float(a), "b": float(b),
                    "angle_deg": float(ang), "fitted": True}
    return {"cx": cx, "cy": cy, "a": r, "b": r, "angle_deg": 0.0, "fitted": False}


def ellipse_strokes(fit, weight=1.25, axis_weight=1.0, sweep_deg=380.0, axis_extend=1.35):
    """One loop drawn 20 degrees past closure, as a draughtsman's hand does, and its two axes."""
    th = np.radians(fit["angle_deg"])
    rot = np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]])
    centre = np.array([fit["cx"], fit["cy"]])
    n = int(round(96 * sweep_deg / 360))
    t = np.radians(np.linspace(0.0, sweep_deg, n))
    loop = np.c_[fit["a"] * np.cos(t), fit["b"] * np.sin(t)] @ rot.T + centre
    out = clipped_strokes("ellipse", weight, loop)
    for axis, semi in ((np.array([1.0, 0.0]), fit["a"]), (np.array([0.0, 1.0]), fit["b"])):
        u = rot @ axis
        out += clipped_strokes("ellipse", axis_weight,
                               [centre - u * semi * axis_extend, centre + u * semi * axis_extend])
    return out
