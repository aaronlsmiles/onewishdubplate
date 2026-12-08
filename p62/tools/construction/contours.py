"""Cross-contour lines: iso-depth lines across smooth surfaces, from the Hd frame's depth."""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
from shapely.geometry import LineString
from skimage.measure import find_contours

from .geometry import BOX
from .strokes import clipped_strokes


def _runs(mask):
    idx = np.flatnonzero(mask)
    if len(idx) == 0:
        return []
    return np.split(idx, np.flatnonzero(np.diff(idx) > 1) + 1)


def cross_contours(depth, weight=1.0, levels=12, sigma=3.0, far_quantile=0.35, near_quantile=0.995,
                   recede=2.5, edge_factor=3.0, min_len=80.0, simplify_px=1.2, max_strokes=40,
                   ink=None, ink_px=2.0, ride_px=12.0, edge_margin=6.0):
    """depth: float (768, 1344), relative disparity, larger = nearer. Levels sit at equal steps
    of world distance, disparity hi * recede / (recede + k) for k = 1, 2, ..., so ground lines
    crowd towards the horizon like a draughtsman's receding grid; none is further than the
    far_quantile (which keeps the sky out). A contour is cut wherever the depth gradient exceeds
    edge_factor times the median in-band gradient, and wherever it runs within ink_px of the
    panel's ink for ride_px or more: cross-contours wrap surfaces and may cross the drawing's
    lines, but they do not ride along silhouettes or retrace the drawing."""
    d = gaussian_filter(depth.astype(float), sigma)
    x0, y0, x1, y1 = BOX
    lo, hi = np.quantile(d[y0:y1, x0:x1], [far_quantile, near_quantile])
    gy, gx = np.gradient(d)
    grad = np.hypot(gx, gy)
    band = (d[y0:y1, x0:x1] >= lo) & (d[y0:y1, x0:x1] <= hi)
    cut = edge_factor * np.median(grad[y0:y1, x0:x1][band])
    # The blur spreads a silhouette's depth jump sideways; a contour in that band shadows the silhouette.
    off_edge = distance_transform_edt(grad < cut) > edge_margin
    near_ink = distance_transform_edt(~ink) <= ink_px if ink is not None else None
    h, w = d.shape
    candidates = []
    for k in range(1, levels + 1):
        level = hi * recede / (recede + k)
        if level < lo:
            break
        for contour in find_contours(d, level):
            rows, cols = contour[:, 0], contour[:, 1]
            r = np.clip(np.rint(rows).astype(int), 0, h - 1)
            c = np.clip(np.rint(cols).astype(int), 0, w - 1)
            smooth = off_edge[r, c]
            for run in _runs(smooth):
                if len(run) < 2:
                    continue
                line = LineString(np.c_[cols[run], rows[run]]).simplify(simplify_px)
                if line.length < min_len:
                    continue
                for piece in clipped_strokes("contour", weight, list(line.coords)):
                    for pts in _cut_ink_rides(piece.points, near_ink, ride_px):
                        s = clipped_strokes("contour", weight,
                                            list(LineString(pts).simplify(simplify_px).coords))
                        candidates += [x for x in s if x.length >= min_len]
    candidates.sort(key=lambda s: -s.length)
    return candidates[:max_strokes]


def _cut_ink_rides(points, near_ink, ride_px):
    """The polyline, resampled at 1 px, with every stretch of ride_px or more along ink removed."""
    line = LineString(points)
    if near_ink is None:
        return [list(points)]
    samples = np.array([line.interpolate(t).coords[0] for t in np.append(np.arange(0.0, line.length, 1.0), line.length)])
    h, w = near_ink.shape
    r = np.clip(np.rint(samples[:, 1]).astype(int), 0, h - 1)
    c = np.clip(np.rint(samples[:, 0]).astype(int), 0, w - 1)
    on = near_ink[r, c]
    keep = np.ones(len(samples), bool)
    for run in _runs(on):
        if len(run) >= ride_px:
            keep[run] = False
    return [samples[run].tolist() for run in _runs(keep) if len(run) >= 2]
