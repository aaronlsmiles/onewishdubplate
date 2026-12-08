"""Vanishing points from est-line-2's line layer, and perspective guides drawn to them."""
import cv2
import numpy as np

from .geometry import GRID_H, GRID_W
from .strokes import clipped_strokes

# A vanishing point further than this from the grid centre is treated as a direction (parallels).
FAR_PX = 10000.0


def detect_segments(line_layer_path, min_len=30.0):
    """LSD segments of the line layer, scaled to the 1344x768 grid, at least min_len long."""
    grey = cv2.imread(str(line_layer_path), cv2.IMREAD_GRAYSCALE)
    if grey is None:
        raise FileNotFoundError(line_layer_path)
    scale = GRID_W / grey.shape[1]
    if abs(GRID_H / grey.shape[0] - scale) > 1e-9:
        raise ValueError("line layer is not the grid's aspect ratio")
    segs = cv2.createLineSegmentDetector().detect(grey)[0].reshape(-1, 4).astype(float) * scale
    lengths = np.hypot(segs[:, 2] - segs[:, 0], segs[:, 3] - segs[:, 1])
    keep = lengths >= min_len
    return segs[keep], lengths[keep]


def _homogeneous_lines(segs):
    p = np.c_[segs[:, :2], np.ones(len(segs))]
    q = np.c_[segs[:, 2:], np.ones(len(segs))]
    lines = np.cross(p, q)
    return lines / np.linalg.norm(lines[:, :2], axis=1, keepdims=True)


def direction_at(vp, point):
    """Unit direction at `point` towards the (homogeneous) vanishing point; sign is arbitrary."""
    d = vp[:2] / vp[2] - point if abs(vp[2]) > 1e-12 else vp[:2].astype(float)
    return d / np.linalg.norm(d)


def angle_error(vp, segs):
    """Degrees between each segment and the line from its midpoint to the vanishing point."""
    mid = (segs[:, :2] + segs[:, 2:]) / 2
    d = segs[:, 2:] - segs[:, :2]
    d = d / np.linalg.norm(d, axis=1, keepdims=True)
    to_vp = vp[:2] / vp[2] - mid if abs(vp[2]) > 1e-12 else np.tile(vp[:2], (len(segs), 1))
    to_vp = to_vp / (np.linalg.norm(to_vp, axis=1, keepdims=True) + 1e-12)
    return np.degrees(np.arccos(np.clip(np.abs((d * to_vp).sum(axis=1)), 0, 1)))


def ransac_vps(segs, lengths, n_vps=3, iters=3000, tol_deg=1.5, seed=0):
    """Sequential RANSAC: each round keeps the vanishing point with the most inlier length."""
    rng = np.random.default_rng(seed)
    lines = _homogeneous_lines(segs)
    remaining = np.ones(len(segs), bool)
    found = []
    for _ in range(n_vps):
        idx = np.flatnonzero(remaining)
        if len(idx) < 2:
            break
        best = None
        for _ in range(iters):
            i, j = rng.choice(idx, 2, replace=False)
            vp = np.cross(lines[i], lines[j])
            norm = np.linalg.norm(vp)
            if norm < 1e-12:
                continue
            vp = vp / norm
            inliers = idx[angle_error(vp, segs[idx]) < tol_deg]
            score = lengths[inliers].sum()
            if best is None or score > best[0]:
                best = (score, vp, inliers)
        found.append({"vp": best[1], "inliers": best[2]})
        remaining[best[2]] = False
    return found


def vp_point(vp):
    """(x, y) on the grid for a finite vanishing point, or None for a direction."""
    if abs(vp[2]) < 1e-12:
        return None
    x, y = vp[0] / vp[2], vp[1] / vp[2]
    return (float(x), float(y)) if np.hypot(x - GRID_W / 2, y - GRID_H / 2) < FAR_PX else None


def perspective_strokes(segs, lengths, vps, weight=1.25, fan_max=16, fan_sep_deg=5.0,
                        fan_min_reach=150.0, par_max=12, par_sep_px=14.0, par_min_len=60.0,
                        par_extend_frac=0.25, overshoot_frac=0.2, overshoot_min=24.0):
    """A fan to each finite vanishing point with a level horizon through it, and extended
    parallels for each direction, all with drafting overshoot, clipped to the crop box."""
    out = []
    for v in vps:
        point = vp_point(v["vp"])
        order = v["inliers"][np.argsort(-lengths[v["inliers"]], kind="stable")]
        if point is not None:
            p = np.array(point)
            chosen = []
            for k in order:
                a, b = segs[k, :2], segs[k, 2:]
                end = a if np.linalg.norm(a - p) > np.linalg.norm(b - p) else b
                dist = np.linalg.norm(end - p)
                # Wires crowd the vanishing point; a fan line that stops near it is a stub, not a guide.
                if dist < fan_min_reach:
                    continue
                ang = np.degrees(np.arctan2(end[1] - p[1], end[0] - p[0]))
                if any(abs((ang - c + 180) % 360 - 180) < fan_sep_deg for c in chosen):
                    continue
                chosen.append(ang)
                u = (end - p) / dist
                # Drafting lines run through the vanishing point and past the edge they guide.
                out += clipped_strokes("perspective", weight,
                                       [p - u * overshoot_min,
                                        end + u * max(overshoot_min, overshoot_frac * dist)])
                if len(chosen) >= fan_max:
                    break
            out += clipped_strokes("perspective", weight, [(0.0, p[1]), (float(GRID_W), p[1])])
        else:
            placed = []
            for k in order:
                if lengths[k] < par_min_len:
                    break
                a, b = segs[k, :2], segs[k, 2:]
                mid = (a + b) / 2
                u = direction_at(v["vp"], mid)
                offset = float(np.array([-u[1], u[0]]) @ mid)
                if any(abs(offset - o) < par_sep_px for o in placed):
                    continue
                placed.append(offset)
                t0, t1 = sorted([(a - mid) @ u, (b - mid) @ u])
                ext = max(overshoot_min, par_extend_frac * lengths[k])
                out += clipped_strokes("perspective", weight, [mid + u * (t0 - ext), mid + u * (t1 + ext)])
                if len(placed) >= par_max:
                    break
    return out
