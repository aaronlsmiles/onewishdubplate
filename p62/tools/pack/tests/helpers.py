"""Synthetic clips and clip lists for the tests; nothing here reads outside the temp folder."""
import hashlib
import json
from pathlib import Path

import av
import numpy as np


def frame_at(i, n, w=96, h=54):
    """A frame whose pixels differ per frame and per region, so cropping errors show."""
    ys, xs = np.mgrid[0:h, 0:w]
    base = np.stack([(xs * 2 + i * 5) % 256, (ys * 4 + i * 3) % 256, np.full((h, w), (i * 255) // max(n - 1, 1))], -1)
    return base.astype(np.uint8)


def make_clip(path, n=9, w=96, h=54, fps=24):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with av.open(str(path), "w") as c:
        s = c.add_stream("libx264", rate=fps)
        s.width, s.height, s.pix_fmt = w, h, "yuv420p"
        s.options = {"crf": "10", "threads": "1"}
        for i in range(n):
            for p in s.encode(av.VideoFrame.from_ndarray(frame_at(i, n, w, h), format="rgb24")):
                c.mux(p)
        for p in s.encode():
            c.mux(p)
    return path


def make_list(folder, arms=("L", "C"), wishes=("s01", "s02", "s03"), seeds=(6201, 6202), n=9):
    folder = Path(folder)
    clips = []
    for a in arms:
        for w in wishes:
            for sd in seeds:
                p = make_clip(folder / "clips" / a / f"{w}-seed{sd}.mp4", n=n + (sd % 3))
                clips.append({"id": f"{a}-{w}-seed{sd}", "arm": a, "wish_id": w, "seed": sd, "path": str(p),
                              "sha256": hashlib.sha256(p.read_bytes()).hexdigest(),
                              "wish": f"Wish text {w}.", "grant": f"Grant for {w}.", "price": f"Price for {w}.",
                              "price_at_seconds": 2})
    lst = folder / "clips.json"
    lst.write_text(json.dumps({"version": 1, "clips": clips}, indent=1))
    return lst, clips
