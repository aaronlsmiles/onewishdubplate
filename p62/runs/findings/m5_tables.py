"""M5 (line metrics for L, C and N) and the blue pixels left (part of M4), tabulated from p62/runs/m5/*.json.

    python3 p62/runs/findings/m5_tables.py            (from the repository root)

Writes m5-tables.md and m5-tables.json beside this file. Description only (registration §12).
"""
import json
import re
import statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
M5 = HERE.parent / "m5"
CAL = HERE.parent.parent / "calibration" / "m5-calibration.json"
ARMS = ("L", "C", "N")

# The ten summary figures are the ones the registered calibration file lists for the still clips,
# so the stills can stand beside the real clips; the two terminal figures are added for the end state.
METRICS = [
    ("line drift vs frame 0, chamfer px, mean", ("line_drift", "vs_frame0", "chamfer_px", "mean"), "line_drift_vs_frame0_chamfer_px_mean"),
    ("line drift vs frame 0, chamfer px, last frame", ("line_drift", "vs_frame0", "chamfer_px", "terminal"), None),
    ("line drift vs frame 0, tolerance IoU, mean", ("line_drift", "vs_frame0", "tol_iou", "mean"), "line_drift_vs_frame0_tol_iou_mean"),
    ("line drift vs frame 0, tolerance IoU, last frame", ("line_drift", "vs_frame0", "tol_iou", "terminal"), None),
    ("line drift vs source panel, chamfer px, mean", ("line_drift", "vs_source", "chamfer_px", "mean"), "line_drift_vs_source_chamfer_px_mean"),
    ("line drift vs source panel, tolerance IoU, mean", ("line_drift", "vs_source", "tol_iou", "mean"), "line_drift_vs_source_tol_iou_mean"),
    ("closure rho at frame 0", ("closure_proxy", "rho0"), "closure_rho0"),
    ("closure drift, max abs", ("closure_proxy", "drift_max_abs"), "closure_drift_max_abs"),
    ("edge energy g0", ("edge_decay", "g0"), "edge_g0"),
    ("edge decay, abs slope (normalised)", ("edge_decay", "abs_slope_norm"), "edge_abs_slope_norm"),
    ("tone band energy e0", ("tone_spectral_drift", "e0"), "tone_e0"),
    ("style drift (DINOv2 cosine), mean", ("style_drift", "mean"), "style_drift_mean"),
]
PER_WISH = METRICS[0], METRICS[1], METRICS[11]


def dig(d, path):
    for k in path:
        d = d[k]
    return d


def fmt(x):
    return f"{x:.4g}"


def main():
    clips = {}
    for p in sorted(M5.glob("*.json")):
        m = re.fullmatch(r"(L|C|N)-(s\d\d)-seed(\d+)", p.stem)
        if not m:
            continue
        arm, wish, seed = m.group(1), m.group(2), int(m.group(3))
        d = json.loads(p.read_text())
        clips[p.stem] = {"arm": arm, "wish": wish, "slot": "second" if seed >= 6300 else "first",
                         "blue": d["blue_px"], "metrics": d["inkstab"]["metrics"], "frames": d["inkstab"]["n_frames"]}
    per_arm = {a: [c for c in clips.values() if c["arm"] == a] for a in ARMS}
    counts = {a: len(v) for a, v in per_arm.items()}
    cal = json.loads(CAL.read_text())["runs"]
    cal_key = {"L": "L", "C": "C_masked", "N": "N_masked"}

    out = {"clips_per_arm": counts, "metrics": {}, "per_wish": {}, "blue_px": {}, "pairs": {}}
    L = ["# M5: line metrics for L, C and N; blue pixels left (M4)", "",
         f"Source: `p62/runs/m5/*.json` ({sum(counts.values())} files; clips per arm {counts}). "
         "Blue masked out before the metrics (tools/m5 1.0, StillDrawn's inkstab 1.0). Description only (§12).", "",
         "## Per arm, over 20 clips", "",
         "sd is the sample standard deviation over the 20 clips. `still` is the same figure for a still clip of that "
         "arm's first frame, from `p62/calibration/m5-calibration.json` (no still figure exists for last-frame rows).", "",
         "| metric | arm | mean | sd | median | min | max | still |", "|---|---|---|---|---|---|---|---|"]
    for name, path, calname in METRICS:
        out["metrics"][name] = {}
        for a in ARMS:
            v = [dig(c["metrics"], path) for c in per_arm[a]]
            row = {"mean": statistics.mean(v), "sd": statistics.stdev(v), "median": statistics.median(v),
                   "min": min(v), "max": max(v), "still": cal[cal_key[a]][calname] if calname else None}
            out["metrics"][name][a] = row
            L.append(f"| {name} | {a} | {fmt(row['mean'])} | {fmt(row['sd'])} | {fmt(row['median'])} | "
                     f"{fmt(row['min'])} | {fmt(row['max'])} | {fmt(row['still']) if calname else '-'} |")
    L.append("")

    wishes = sorted({c["wish"] for c in clips.values()})
    for name, path, _ in PER_WISH:
        t = {a: {w: statistics.mean(dig(c["metrics"], path) for c in per_arm[a] if c["wish"] == w) for w in wishes}
             for a in ARMS}
        out["per_wish"][name] = t
        L += [f"## Per wish (mean of the two seeds): {name}", "", "| arm | " + " | ".join(wishes) + " |",
              "|---|" + "---|" * len(wishes)]
        for a in ARMS:
            L.append(f"| {a} | " + " | ".join(fmt(t[a][w]) for w in wishes) + " |")
        L.append("")
        pairs = {}
        for x, y in (("C", "N"), ("L", "C"), ("L", "N")):
            pairs[f"{x}<{y}"] = sum(1 for w in wishes if t[x][w] < t[y][w])
            pairs[f"{y}<{x}"] = sum(1 for w in wishes if t[y][w] < t[x][w])
        out["pairs"][name] = pairs
        L += ["Wishes (of 10) where the first-named arm is lower: " + ", ".join(f"{k} {v}" for k, v in pairs.items()), ""]

    L += ["## Blue pixels (M4): first frame, last frame and minimum over the clip", "",
          "Counted by the same blue test the frames were built with. L has no blue layer.", "",
          "| arm | clips | mean first | mean last | min last | max last | mean of last/first | clips with last/first under 0.5 | clips with last/first under 0.1 |",
          "|---|---|---|---|---|---|---|---|---|"]
    for a in ARMS:
        b = [c["blue"] for c in per_arm[a]]
        ratio = [x["last"] / x["first"] for x in b if x["first"]]
        row = {"mean_first": statistics.mean(x["first"] for x in b), "mean_last": statistics.mean(x["last"] for x in b),
               "min_last": min(x["last"] for x in b), "max_last": max(x["last"] for x in b),
               "mean_ratio": statistics.mean(ratio) if ratio else None,
               "under_half": sum(r < 0.5 for r in ratio) if ratio else None,
               "under_tenth": sum(r < 0.1 for r in ratio) if ratio else None}
        out["blue_px"][a] = row
        L.append(f"| {a} | {len(b)} | {row['mean_first']:.0f} | {row['mean_last']:.0f} | {row['min_last']} | {row['max_last']} | "
                 + (f"{row['mean_ratio']:.3f} | {row['under_half']} | {row['under_tenth']} |" if ratio else "- | - | - |"))
    L += ["", "### Clip by clip (C and N)", "", "| clip | first | last | min | last/first |", "|---|---|---|---|---|"]
    out["blue_px"]["clips"] = {}
    for cid in sorted(clips):
        c = clips[cid]
        if c["arm"] == "L":
            continue
        b = c["blue"]
        out["blue_px"]["clips"][cid] = b
        L.append(f"| {cid} | {b['first']} | {b['last']} | {b['min']} | {b['last'] / b['first']:.3f} |")
    L.append("")
    (HERE / "m5-tables.md").write_text("\n".join(L))
    (HERE / "m5-tables.json").write_text(json.dumps(out, indent=1) + "\n")
    print("\n".join(L))


if __name__ == "__main__":
    main()
