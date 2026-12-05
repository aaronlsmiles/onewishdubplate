#!/usr/bin/env python3
"""edge_recall: does a candidate first frame keep est-line-2's edges where they are?

    python p62/tools/edge_recall.py CANDIDATE.png [CANDIDATE.png ...] --ref est-line-2.png [--json OUT]
    python p62/tools/edge_recall.py --calibrate --ref est-line-2.png --others A.png B.png ... --json OUT

Run with the ComfyUI venv python and STILLDRAWN_CONTROLNET_AUX_SRC pointing at
comfyui_controlnet_aux/src: the extractor is StillDrawn's (inkstab), so a P62
frame is judged by the same line maps StillDrawn measures.

Recall is one-way (reference lines found in the candidate) because the H arms are
meant to add texture; a symmetric score would mark that detail as error. One-way
recall alone rewards any dense image, so the rule also asks that recall fall when
the candidate is shifted: texture in the wrong place keeps its recall, aligned
edges lose theirs. The score is chance-corrected recall (alignment, below): a
denser candidate finds more reference edges by luck, and a raw difference would
mark a busy but faithful painting down. Shifts wrap round and a margin is left
out, because a zero-filled border band biases the shifted recall, and near
saturation that bias is the whole denominator.

The pass marks are frozen in p62/frames/EDGE-RULE.md; change them only by a
logged amendment, never after seeing a candidate.
"""
import argparse
import json
import os
import pathlib
import sys

import numpy as np

CAUX_SRC = pathlib.Path(os.environ.get("STILLDRAWN_CONTROLNET_AUX_SRC", "comfyui_controlnet_aux/src"))
sys.path.insert(0, str(CAUX_SRC))

GRID = (768, 1344)  # est-line-2's own size (H, W); every frame is compared on it
T_PX = 3
SHIFT_PX = 8
MARGIN_PX = SHIFT_PX + T_PX
PASS_RECALL = 0.80
PASS_ALIGNMENT = 0.50
MAX_SHIFTED = 0.99  # above this, too few reference pixels are left to tell aligned from lucky

DEFS = {
    "version": "p62 edge_recall 1.2 (2026-12-05)",
    "grid": "candidate resized (Lanczos) to 1344x768, est-line-2's native size, before extraction",
    "line_extractor": "AnimeLineArt netG.pth via custom_controlnet_aux LineartAnimeDetector, detect_resolution=1024, per-map Otsu (as StillDrawn inkstab 1.0)",
    "recall": f"share of reference line pixels more than {MARGIN_PX} px from the border with a candidate line pixel within {T_PX} px (EDT)",
    "shifted_recall": f"mean recall with the candidate line map rolled (wrapping) {SHIFT_PX} px left, right, up and down: the recall its density earns by chance",
    "alignment": "(recall - shifted_recall) / (1 - shifted_recall): chance-corrected recall, the share of the reference edges found beyond what the candidate's density finds by luck",
    "shift_drop": "recall - shifted_recall (kept for the record; not a pass mark)",
    "verdict": f"pass if recall >= {PASS_RECALL} and alignment >= {PASS_ALIGNMENT} and shifted_recall < {MAX_SHIFTED}; 'too dense to tell' (a fail) if shifted_recall >= {MAX_SHIFTED}; else fail",
}


def _grey(img):
    if img.ndim == 3:
        img = img[..., :3].astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)
        return img / 255.0
    return img.astype(np.float32) / 255.0


def load(path):
    from PIL import Image
    im = Image.open(path).convert("RGB")
    if im.size != (GRID[1], GRID[0]):
        im = im.resize((GRID[1], GRID[0]), Image.LANCZOS)
    return np.asarray(im)


_DET = None


def line_map(img):
    global _DET
    import torch
    from skimage.filters import threshold_otsu
    from custom_controlnet_aux.lineart_anime import LineartAnimeDetector
    if _DET is None:
        dev = "mps" if torch.backends.mps.is_available() else "cpu"
        _DET = LineartAnimeDetector.from_pretrained().to(dev)
    m = _DET(img, detect_resolution=1024, output_type="np")
    g = _grey(m)
    thr = threshold_otsu(g) if g.max() > g.min() else 0.5
    mask = g > thr
    if mask.shape != GRID:
        from skimage.transform import resize
        mask = resize(mask.astype(float), GRID, order=0, anti_aliasing=False) > 0.5
    return mask


def shift(mask, dx, dy):
    out = np.zeros_like(mask)
    h, w = mask.shape
    ys, yd = (slice(0, h - dy), slice(dy, h)) if dy >= 0 else (slice(-dy, h), slice(0, h + dy))
    xs, xd = (slice(0, w - dx), slice(dx, w)) if dx >= 0 else (slice(-dx, w), slice(0, w + dx))
    out[yd, xd] = mask[ys, xs]
    return out


def interior(mask):
    out = np.zeros_like(mask)
    out[MARGIN_PX:-MARGIN_PX, MARGIN_PX:-MARGIN_PX] = mask[MARGIN_PX:-MARGIN_PX, MARGIN_PX:-MARGIN_PX]
    return out


def recall(ref, cand):
    from scipy.ndimage import distance_transform_edt
    ref = interior(ref)
    if not ref.any() or not cand.any():
        return 0.0
    d = distance_transform_edt(~cand)
    return float((d[ref] <= T_PX).mean())


def texture(shape, density, seed):
    """A seeded field of short strokes: line-map texture with no relation to the yard."""
    from scipy.ndimage import binary_dilation
    rng = np.random.default_rng(seed)
    out = np.zeros(shape, bool)
    while out.mean() < density:
        out |= binary_dilation(rng.random(shape) < 0.004, structure=np.ones((1, 5), bool))
        out |= binary_dilation(rng.random(shape) < 0.004, structure=np.ones((5, 1), bool))
    return out


def score(ref, cand):
    r = recall(ref, cand)
    s = float(np.mean([recall(ref, np.roll(cand, (dy, dx), (0, 1)))
                       for dx, dy in ((SHIFT_PX, 0), (-SHIFT_PX, 0), (0, SHIFT_PX), (0, -SHIFT_PX))]))
    a = (r - s) / (1 - s) if s < 1 else 0.0
    if s >= MAX_SHIFTED:
        verdict = "too dense to tell"
    elif r >= PASS_RECALL and a >= PASS_ALIGNMENT:
        verdict = "pass"
    else:
        verdict = "fail"
    return {"recall": round(r, 4), "shifted_recall": round(s, 4), "alignment": round(a, 4),
            "shift_drop": round(r - s, 4), "line_density": round(float(cand.mean()), 4),
            "verdict": verdict}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("candidates", nargs="*")
    ap.add_argument("--ref", required=True)
    ap.add_argument("--calibrate", action="store_true")
    ap.add_argument("--others", nargs="*", default=[])
    ap.add_argument("--json")
    a = ap.parse_args()

    ref_img = load(a.ref)
    ref = line_map(ref_img)
    out = {"defs": DEFS, "ref": a.ref, "ref_line_density": round(float(ref.mean()), 4), "rows": {}}

    if a.calibrate:
        from PIL import Image
        # The reference re-drawn at a second scale: what a faithful re-render of the same edges scores.
        small = Image.fromarray(ref_img).resize((1008, 576), Image.LANCZOS).resize((GRID[1], GRID[0]), Image.LANCZOS)
        out["rows"]["self_rescaled_0.75"] = score(ref, line_map(np.asarray(small)))
        from PIL import ImageFilter
        soft = Image.fromarray(ref_img).filter(ImageFilter.GaussianBlur(1.5))
        out["rows"]["self_blurred_1.5px"] = score(ref, line_map(np.asarray(soft)))
        self_map = line_map(ref_img)
        for px in (2, 3, 4):
            out["rows"][f"self_shifted_{px}px"] = score(ref, shift(self_map, px, px))
        left_half = self_map & (np.arange(GRID[1])[None, :] < GRID[1] // 2)
        out["rows"]["self_left_half_only"] = score(ref, left_half)
        # Synthetic texture at the line-map level: what a busy candidate scores
        # with the yard's edges in place, with half of them, and with none.
        for dens in (0.15, 0.30, 0.45):
            tex = texture(GRID, dens, seed=2120)
            out["rows"][f"self+texture_{dens:.2f}"] = score(ref, self_map | tex)
            out["rows"][f"self_left_half+texture_{dens:.2f}"] = score(ref, left_half | tex)
            out["rows"][f"texture_only_{dens:.2f}"] = score(ref, tex)
        for p in a.others:
            m = line_map(load(p))
            out["rows"][f"other:{pathlib.Path(p).stem}"] = score(ref, m)
            out["rows"][f"other:{pathlib.Path(p).stem}+texture_0.30"] = score(ref, m | texture(GRID, 0.30, seed=2120))
    for p in a.candidates:
        out["rows"][p] = score(ref, line_map(load(p)))

    text = json.dumps(out, indent=2)
    print(text)
    if a.json:
        pathlib.Path(a.json).write_text(text + "\n")


if __name__ == "__main__":
    main()
