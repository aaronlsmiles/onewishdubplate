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
