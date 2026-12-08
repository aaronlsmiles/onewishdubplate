"""m5 run: blue-masked copy of a clip, then StillDrawn's inkstab on it, unchanged.

    cd p62/tools
    ~/tools/ComfyUI/.venv/bin/python -m m5.run run --clip C.mp4 --panel P.png \
      --inkstab ~/projects/stilldrawn/metrics/inkstab.py --out OUT.json
"""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import imageio.v3 as iio
import numpy as np

from construction.render import is_blue

from . import VERSION, lossless, mask

CAUX_DEFAULT = Path.home() / "tools/ComfyUI/custom_nodes/comfyui_controlnet_aux/src"


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def clip_fps(path):
    fps = iio.immeta(str(path), plugin="pyav").get("fps")
    if not fps:
        raise ValueError(f"no frame rate in {path}")
    return float(fps)


def run(clip, panel, inkstab, out, keep_masked=None, python=None):
    frames = iio.imread(str(clip), plugin="pyav")
    fps = clip_fps(clip)
    blue_counts = [int(is_blue(f).sum()) for f in frames]
    masked = np.stack([mask.mask_frame(f) for f in frames])
    tmp = Path(tempfile.mkdtemp(prefix="m5-"))
    try:
        mpath = tmp / "masked.mkv"
        lossless.write(masked, fps, mpath)
        if not (lossless.read(mpath) == masked).all():
            raise RuntimeError("the lossless copy does not match the masked frames")
        if keep_masked:
            Path(keep_masked).parent.mkdir(parents=True, exist_ok=True)
            Path(keep_masked).write_bytes(mpath.read_bytes())
        env = dict(os.environ)
        env.setdefault("STILLDRAWN_CONTROLNET_AUX_SRC", str(CAUX_DEFAULT))
        subprocess.run([python or sys.executable, str(inkstab), str(mpath), "--panel", str(panel),
                        "--out", str(tmp / "inkstab.json")], check=True, env=env)
        ink = json.loads((tmp / "inkstab.json").read_text())
    finally:
        for p in tmp.iterdir():
            p.unlink()
        tmp.rmdir()
    # The masked clip lives in a throwaway folder, so its path says nothing and would vary per run.
    ink.pop("clip", None)
    result = {
        "version": VERSION,
        "halo_px": mask.HALO_PX,
        "clip_sha256": sha256(clip),
        "panel_sha256": sha256(panel),
        "inkstab_sha256": sha256(inkstab),
        "blue_px_per_frame": blue_counts,
        "blue_px": {"first": blue_counts[0], "last": blue_counts[-1], "min": min(blue_counts)},
        "inkstab": ink,
    }
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, indent=1, default=float) + "\n")
    return result


def main(argv=None):
    p = argparse.ArgumentParser(prog="m5")
    sub = p.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--clip", required=True)
    r.add_argument("--panel", required=True)
    r.add_argument("--inkstab", required=True)
    r.add_argument("--out", required=True)
    r.add_argument("--keep-masked")
    r.add_argument("--python", help="interpreter for inkstab (default: this one)")
    a = p.parse_args(argv)
    run(a.clip, a.panel, a.inkstab, a.out, a.keep_masked, a.python)


if __name__ == "__main__":
    main()
