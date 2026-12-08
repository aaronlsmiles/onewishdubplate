"""Halo choice: the smallest widening that leaves no blue without eating the picture."""
import json
import sys
from pathlib import Path

import imageio.v3 as iio
import numpy as np

from construction.render import is_blue

from . import mask

TOLERANCE = 1.5
GREY_LEVELS = 8


def table(l_frame, others, halos=(0, 1, 2, 3)):
    grey = lambda f: f.astype(float).mean(axis=2)
    rows = []
    for h in halos:
        row = {"halo_px": h}
        for name, frame in others.items():
            m = mask.mask_frame(frame, h)
            row[name] = {"blue_left": int(is_blue(m).sum()),
                         "differing": int((np.abs(grey(m) - grey(l_frame)) > GREY_LEVELS).sum())}
        rows.append(row)
    return rows


def pick(rows):
    names = [k for k in rows[0] if k != "halo_px"]
    total = lambda r: sum(r[n]["differing"] for n in names)
    lowest = min(total(r) for r in rows)
    for r in rows:
        if all(r[n]["blue_left"] == 0 for n in names) and total(r) <= TOLERANCE * lowest:
            return r["halo_px"]
    raise ValueError("no halo leaves no blue within tolerance")


def main(l_clip, c_clip, n_clip):
    first = lambda p: iio.imread(str(p), plugin="pyav", index=0)
    rows = table(first(l_clip), {"C": first(c_clip), "N": first(n_clip)})
    print(json.dumps({"rows": rows, "picked": pick(rows)}, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:4])
