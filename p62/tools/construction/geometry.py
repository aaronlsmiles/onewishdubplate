"""Geometry on est-line-2's 1344x768 grid, and the genesis crop box every C and N stroke lives in."""
import numpy as np
from shapely.geometry import LineString, box as shapely_box

GRID_W, GRID_H = 1344, 768
CROP_W, CROP_H = 1280, 720
# engine/src/frames.ts GENESIS_CROP: centred, no scaling.
CROP_X0 = (GRID_W - CROP_W) // 2
CROP_Y0 = (GRID_H - CROP_H) // 2
BOX = (CROP_X0, CROP_Y0, CROP_X0 + CROP_W, CROP_Y0 + CROP_H)


def stroke_inset(weight):
    """How far inside the box a stroke's centre line must stay so its drawn width does too."""
    return weight / 2 + 1.0


def polyline_length(points):
    p = np.asarray(points, float)
    if len(p) < 2:
        return 0.0
    return float(np.hypot(*np.diff(p, axis=0).T).sum())


def inset_box(inset):
    x0, y0, x1, y1 = BOX
    return (x0 + inset, y0 + inset, x1 - inset, y1 - inset)


def clip_to_box(points, inset):
    """The parts of a polyline inside the crop box shrunk by `inset`, each a list of (x, y)."""
    if inside_box(points, inset):
        # Shapely nodes a self-overlapping line (an ellipse drawn past closure) into pieces.
        return [[(float(x), float(y)) for x, y in points]]
    geom = LineString(points).intersection(shapely_box(*inset_box(inset)))
    parts = geom.geoms if hasattr(geom, "geoms") else [geom]
    return [list(p.coords) for p in parts if p.geom_type == "LineString" and len(p.coords) >= 2]


def inside_box(points, inset):
    x0, y0, x1, y1 = inset_box(inset)
    p = np.asarray(points, float)
    return bool((p[:, 0] >= x0).all() and (p[:, 0] <= x1).all()
                and (p[:, 1] >= y0).all() and (p[:, 1] <= y1).all())


def rigid(points, theta, tx, ty):
    """Rotate by theta about the vertex centroid, then translate. Lengths and angles are kept."""
    p = np.asarray(points, float)
    c = p.mean(axis=0)
    r = np.array([[np.cos(theta), -np.sin(theta)], [np.sin(theta), np.cos(theta)]])
    return (p - c) @ r.T + c + np.array([tx, ty])
