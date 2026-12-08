"""A stroke is a polyline with a weight and a kind. The stroke list is the single source for C and N."""
import json
from dataclasses import dataclass

from .geometry import clip_to_box, polyline_length, stroke_inset

KINDS = ("perspective", "contour", "ellipse")
# Points are stored to 3 decimals; clipping keeps this much extra room so rounding never leaves the box.
ROUNDING_ROOM = 0.01


@dataclass(frozen=True)
class Stroke:
    kind: str
    weight: float
    points: tuple  # ((x, y), ...) on the 1344x768 grid

    def __post_init__(self):
        if self.kind not in KINDS:
            raise ValueError(f"unknown stroke kind {self.kind!r}")
        if len(self.points) < 2:
            raise ValueError("a stroke needs at least two points")

    @property
    def length(self):
        return polyline_length(self.points)


def make(kind, weight, points):
    pts = tuple((round(float(x), 3), round(float(y), 3)) for x, y in points)
    return Stroke(kind, float(weight), pts)


def clipped_strokes(kind, weight, points):
    """The polyline clipped to the crop box (inset for its width), as zero or more strokes."""
    inset = stroke_inset(weight) + ROUNDING_ROOM
    return [make(kind, weight, piece) for piece in clip_to_box(points, inset)]


def save(path, strokes, meta):
    doc = {"meta": meta,
           "strokes": [{"kind": s.kind, "weight": s.weight, "points": [list(p) for p in s.points]}
                       for s in strokes]}
    path.write_text(json.dumps(doc, indent=1, sort_keys=True) + "\n")


def load(path):
    doc = json.loads(path.read_text())
    strokes = [Stroke(d["kind"], float(d["weight"]), tuple(tuple(p) for p in d["points"]))
               for d in doc["strokes"]]
    return strokes, doc["meta"]


def stats(strokes):
    return {"count": len(strokes),
            "total_length": round(sum(s.length for s in strokes), 3),
            "weights": sorted(s.weight for s in strokes),
            "by_kind": {k: sum(1 for s in strokes if s.kind == k) for k in KINDS}}
