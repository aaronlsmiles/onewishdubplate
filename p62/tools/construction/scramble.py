"""Arm N: every stroke of the list moved rigidly (a random rotation and translation), seeded,
and placed wholly inside the crop box (hub call 28)."""
import numpy as np

from .geometry import inset_box, rigid, stroke_inset
from .strokes import ROUNDING_ROOM, make


def scramble(strokes, seed, tries=2000):
    rng = np.random.default_rng(seed)
    out = []
    for s in strokes:
        x0, y0, x1, y1 = inset_box(stroke_inset(s.weight) + ROUNDING_ROOM)
        p = np.asarray(s.points, float)
        for attempt in range(tries):
            # A stroke nearly as long as the box only fits near level; after half the tries,
            # fall back to a half turn or none, which always fit because C's stroke did.
            theta = rng.uniform(0, 2 * np.pi) if attempt < tries // 2 else float(rng.choice([0.0, np.pi]))
            q = rigid(p, theta, 0.0, 0.0)
            lo, hi = q.min(axis=0), q.max(axis=0)
            room_x = (x1 - x0) - (hi[0] - lo[0])
            room_y = (y1 - y0) - (hi[1] - lo[1])
            # Rounding to 3 places can leave a full-width stroke a hair wider than the room.
            if room_x >= -ROUNDING_ROOM and room_y >= -ROUNDING_ROOM:
                room_x, room_y = max(room_x, 0.0), max(room_y, 0.0)
                break
        else:
            raise ValueError("a stroke does not fit in the crop box")
        tx = x0 - lo[0] + rng.uniform(0, room_x)
        ty = y0 - lo[1] + rng.uniform(0, room_y)
        out.append(make(s.kind, s.weight, q + np.array([tx, ty])))
    return out


# The occlusion-matched variant: each stroke must show (not fall under ink) as many pixels as in C,
# within this share of its pixel count in C.
MATCH_TOL = 0.05
# A matched placement must really move: its centroid at least this far from C's, or turned this much.
MIN_MOVE_PX = 40.0
MIN_TURN_DEG = 10.0


def _placement(p, weight, rng, level_only):
    x0, y0, x1, y1 = inset_box(stroke_inset(weight) + ROUNDING_ROOM)
    theta = float(rng.choice([0.0, np.pi])) if level_only else rng.uniform(0, 2 * np.pi)
    q = rigid(p, theta, 0.0, 0.0)
    lo, hi = q.min(axis=0), q.max(axis=0)
    room_x = (x1 - x0) - (hi[0] - lo[0])
    room_y = (y1 - y0) - (hi[1] - lo[1])
    if room_x < -ROUNDING_ROOM or room_y < -ROUNDING_ROOM:
        return None, theta
    tx = x0 - lo[0] + rng.uniform(0, max(room_x, 0.0))
    ty = y0 - lo[1] + rng.uniform(0, max(room_y, 0.0))
    return q + np.array([tx, ty]), theta


def _really_moved(p, q, theta):
    turn = np.degrees(min(theta % np.pi, np.pi - theta % np.pi))
    return np.linalg.norm(q.mean(axis=0) - p.mean(axis=0)) >= MIN_MOVE_PX or turn >= MIN_TURN_DEG


def scramble_matched(strokes, seed, ground, tries=300):
    """Like scramble, but each stroke's placement is accepted only when the pixels of it that would
    show on ground (not under ink) are within MATCH_TOL of its pixel count in C of the number that
    show in C; if no try matches, the closest of the tries is kept. Pixels, not shares, because a
    turned line rasterises to a different count. Ink hides more of C's guides, which follow the
    drawing's lines, than of randomly placed strokes; this holds the visible blue equal too."""
    from .render import visible_px
    rng = np.random.default_rng(seed)
    out = []
    for s in strokes:
        p = np.asarray(s.points, float)
        target, total = visible_px(s, ground)
        best = None
        for attempt in range(tries):
            q, theta = _placement(p, s.weight, rng, level_only=attempt >= tries // 2)
            if q is None or not _really_moved(p, q, theta):
                continue
            cand = make(s.kind, s.weight, q)
            err = abs(visible_px(cand, ground)[0] - target) / total
            if best is None or err < best[0]:
                best = (err, cand)
            if err <= MATCH_TOL:
                break
        if best is None:
            raise ValueError("no placement found for a stroke")
        out.append(best[1])
    return out
