"""Build P62's construction layer: depth, the stroke list, C and N.

    cd p62/tools
    STILLDRAWN_CONTROLNET_AUX_SRC=~/tools/ComfyUI/custom_nodes/comfyui_controlnet_aux/src \
      ~/tools/ComfyUI/.venv/bin/python -m construction.build all
"""
import argparse
import datetime as dt
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

from . import VERSION, contours, depth, ellipses, render, scramble, strokes, vanishing

P62 = Path(__file__).resolve().parents[2]
FRAMES = P62 / "frames"
OUT = FRAMES / "construction"
PANEL = Path.home() / "projects/stilldrawn/dataset/panels/est-line-2.png"
LINE_LAYER = Path.home() / "projects/stilldrawn/dataset/lineart/est-line-2-lines.png"
HD = FRAMES / "picked/hd-2120-s1.2-neg-dawn-1344x768.png"
N_SEED = 2062
VP_SEED = 0

DEPTH_NPY = OUT / "depth-hd-small.npy"
DEPTH_PNG = OUT / "depth-hd-small-16bit.png"
DEPTH_RECORD = OUT / "depth-record.json"
STROKES = OUT / "strokes.json"


def n_strokes_path(seed):
    return OUT / f"n-strokes-seed{seed}.json"


def nm_strokes_path(seed):
    return OUT / f"nm-strokes-seed{seed}.json"


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def git_head():
    return subprocess.run(["git", "rev-parse", "HEAD"], cwd=P62, capture_output=True,
                          text=True, check=True).stdout.strip()


def cmd_depth():
    OUT.mkdir(parents=True, exist_ok=True)
    rec = depth.fetch_small()
    d = depth.run_depth(HD, rec["path"])
    depth.save_depth(d, DEPTH_NPY, DEPTH_PNG)
    rec = {k: v for k, v in rec.items() if k != "path"}
    rec.update({"image": str(HD.relative_to(P62)), "image_sha256": sha256(HD),
                "shape": list(d.shape), "npy_sha256": sha256(DEPTH_NPY)})
    DEPTH_RECORD.write_text(json.dumps(rec, indent=1, sort_keys=True) + "\n")
    print(f"depth {d.shape} min {d.min():.3f} max {d.max():.3f}")


# Heavy enough that the blue survives a video model's downscaling (call 34).
PERSPECTIVE_W, CONTOUR_W, ELLIPSE_W, AXIS_W = 2.0, 1.75, 2.0, 1.75


def cmd_strokes():
    panel = np.asarray(Image.open(PANEL).convert("RGB"))
    segs, lengths = vanishing.detect_segments(LINE_LAYER)
    vps = vanishing.ransac_vps(segs, lengths, seed=VP_SEED)
    persp = vanishing.perspective_strokes(segs, lengths, vps, weight=PERSPECTIVE_W)
    ink = ellipses.ink_mask(panel)
    cont = contours.cross_contours(np.load(DEPTH_NPY), weight=CONTOUR_W, ink=ink)
    fits, ell = [], []
    for c in ellipses.load_centres()["centres"]:
        fit = ellipses.fit_ellipse(ink, c["x"], c["y"], c["r"])
        fits.append({"name": c["name"], **fit})
        ell += ellipses.ellipse_strokes(fit, weight=ELLIPSE_W, axis_weight=AXIS_W)
    all_strokes = persp + cont + ell
    meta = {"version": VERSION, "grid": [1344, 768], "units": "px on the 1344x768 grid",
            "vanishing_points": [{"point": vanishing.vp_point(v["vp"]),
                                  "homogeneous": [round(float(x), 9) for x in v["vp"]],
                                  "inliers": int(len(v["inliers"]))} for v in vps],
            "segments": int(len(segs)), "vp_seed": VP_SEED, "ellipse_fits": fits,
            "sources": {"panel_sha256": sha256(PANEL), "line_layer_sha256": sha256(LINE_LAYER),
                        "depth_npy_sha256": sha256(DEPTH_NPY),
                        "centres_sha256": sha256(Path(ellipses.__file__).parent / "centres.json")}}
    strokes.save(STROKES, all_strokes, meta)
    print(json.dumps(strokes.stats(all_strokes)["by_kind"]), f"{len(all_strokes)} strokes")


def visible_blue(rgb_crop):
    return int(render.is_blue(rgb_crop).sum())


def cmd_render(seed=N_SEED):
    panel = np.asarray(Image.open(PANEL).convert("RGB"))
    c_strokes, meta = strokes.load(STROKES)
    n_strokes = scramble.scramble(c_strokes, seed)
    strokes.save(n_strokes_path(seed), n_strokes, {"derived_from_sha256": sha256(STROKES), "seed": seed,
                                                   "move": "rigid: rotation about the vertex centroid, then translation"})
    nm_strokes = scramble.scramble_matched(c_strokes, seed, render.ground_mask(panel))
    strokes.save(nm_strokes_path(seed), nm_strokes, {"derived_from_sha256": sha256(STROKES), "seed": seed,
                                                     "move": "rigid: rotation about the vertex centroid, then translation",
                                                     "match": {"tol": scramble.MATCH_TOL, "min_move_px": scramble.MIN_MOVE_PX,
                                                               "min_turn_deg": scramble.MIN_TURN_DEG,
                                                               "rule": "each stroke's share on ground within tol of its share in C"}})
    files = {}
    for arm, sl in (("c", c_strokes), ("n", n_strokes), ("nm", nm_strokes)):
        alpha = render.coverage(sl)
        full = render.composite(panel, alpha)
        crop = render.genesis_crop(full)
        render.save_png(full, OUT / f"{arm}-1344x768.png")
        render.save_png(crop, OUT / f"{arm}-1280x720.png")
        files[arm] = {"alpha_px_1280": int((render.genesis_crop(alpha) > 0).sum()),
                      "visible_blue_px_1280": visible_blue(crop)}
    render.save_png(render.genesis_crop(panel), OUT / "l-1280x720.png")
    outputs = [STROKES, n_strokes_path(seed), nm_strokes_path(seed), DEPTH_NPY, DEPTH_PNG,
               OUT / "c-1344x768.png", OUT / "c-1280x720.png",
               OUT / "n-1344x768.png", OUT / "n-1280x720.png",
               OUT / "nm-1344x768.png", OUT / "nm-1280x720.png", OUT / "l-1280x720.png"]
    hashes = {str(p.relative_to(FRAMES)): sha256(p) for p in outputs}
    write_sums(hashes)
    record = {"date": dt.date.today().isoformat(), "tool": f"p62/tools/construction {VERSION}",
              "repo_head_at_run": git_head(), "n_seed": seed,
              "stats": {"c": strokes.stats(c_strokes), "n": strokes.stats(n_strokes),
                        "nm": strokes.stats(nm_strokes)},
              "blue": files, "rule": {"blue": render.NONPHOTO_BLUE, "ground_min_lum": render.GROUND_MIN_LUM,
                                      "coverage_floor": render.COVERAGE_FLOOR,
                                      "is_blue": f"chroma >= {render.BLUE_MIN_CHROMA} and blue the largest channel"},
              "depth": json.loads(DEPTH_RECORD.read_text()), "strokes_meta": meta, "sha256": hashes}
    for arm in ("c", "n", "nm"):
        record["stats"][arm].pop("weights")
    runs_path = OUT / "runs.json"
    runs = json.loads(runs_path.read_text()) if runs_path.exists() else []
    runs.append(record)
    runs_path.write_text(json.dumps(runs, indent=1, sort_keys=True) + "\n")
    for arm in ("c", "n", "nm"):
        print(arm, files[arm])


def write_sums(hashes):
    """Replace or add `construction/...` lines in picked/SHA256SUMS (paths relative to frames/)."""
    sums = FRAMES / "picked/SHA256SUMS"
    lines = [ln for ln in sums.read_text().splitlines() if ln.split("  ", 1)[-1] not in hashes]
    lines += [f"{h}  {p}" for p, h in sorted(hashes.items())]
    sums.write_text("\n".join(lines) + "\n")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("step", choices=["depth", "strokes", "render", "all"])
    ap.add_argument("--seed", type=int, default=N_SEED)
    a = ap.parse_args()
    if a.step in ("depth", "all"):
        cmd_depth()
    if a.step in ("strokes", "all"):
        cmd_strokes()
    if a.step in ("render", "all"):
        cmd_render(a.seed)


if __name__ == "__main__":
    main()
