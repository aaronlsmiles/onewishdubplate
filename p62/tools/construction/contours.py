"""Cross-contour lines: iso-depth lines across smooth surfaces, from the Hd frame's depth."""
import numpy as np
from scipy.ndimage import gaussian_filter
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
                   edge_factor=3.0, min_len=80.0, simplify_px=1.2, max_strokes=40):
    """depth: float (768, 1344), larger = nearer. Levels are evenly spaced in depth between the
    two quantiles taken inside the crop box; far_quantile keeps the sky out. A contour is cut
    wherever the depth gradient exceeds edge_factor times the median gradient of the in-band
    pixels: cross-contours wrap surfaces, they do not trace silhouettes."""
    d = gaussian_filter(depth.astype(float), sigma)
    x0, y0, x1, y1 = BOX
    lo, hi = np.quantile(d[y0:y1, x0:x1], [far_quantile, near_quantile])
    gy, gx = np.gradient(d)
    grad = np.hypot(gx, gy)
    band = (d[y0:y1, x0:x1] >= lo) & (d[y0:y1, x0:x1] <= hi)
    cut = edge_factor * np.median(grad[y0:y1, x0:x1][band])
    h, w = d.shape
    candidates = []
    for level in np.linspace(lo, hi, levels + 2)[1:-1]:
        for contour in find_contours(d, level):
            rows, cols = contour[:, 0], contour[:, 1]
            r = np.clip(np.rint(rows).astype(int), 0, h - 1)
            c = np.clip(np.rint(cols).astype(int), 0, w - 1)
            smooth = grad[r, c] < cut
            for run in _runs(smooth):
                if len(run) < 2:
                    continue
                line = LineString(np.c_[cols[run], rows[run]]).simplify(simplify_px)
                if line.length < min_len:
                    continue
                for s in clipped_strokes("contour", weight, list(line.coords)):
                    if s.length >= min_len:
                        candidates.append(s)
    candidates.sort(key=lambda s: -s.length)
    return candidates[:max_strokes]
