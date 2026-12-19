"""The "P02 as shipped" column (registration §12): exploratory, not an arm.

    python3 p62/runs/findings/shipped_column.py       (from the repository root)

Counts P02's ten shipped clips the way tally counts the swap arms: unasked added + removed events per clip,
M1 from the inspect pass and M2 from the glance pass, averaged over the two counters. tally 1.5 has no step
for this column, so the counting is redone here and first checked against tally's own arm sums.
Writes shipped-column.md and shipped-column.json beside this file.
"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUNS = HERE.parent
ARMS = ("L", "Hd", "Hp", "C", "N")
COUNTERS = ("fable", "opus")


def load_counts(folder):
    """Only batch-*.json: the attempt1 files came from a pack without grant and price text (hub call 63)."""
    out = {}
    for p in sorted(Path(folder).glob("batch-*.json")):
        for c in json.loads(p.read_text())["clips"]:
            if c["code"] in out:
                raise SystemExit(f"{folder}: code {c['code']} twice")
            out[c["code"]] = c
    return out


def unasked(clip, kinds):
    return sum(1 for e in clip["events"] if e["type"] in kinds and e["asked"] == "no")


def added_removed(clip):
    return unasked(clip, ("added", "removed"))


def altered(clip):
    return unasked(clip, ("altered",))


def stage_values(counts_root, key, stage, fn):
    """{clip_id: {counter: value}}"""
    code = {e["clip_id"]: e["code"] for e in key["stages"][stage]}
    ans = {n: load_counts(Path(counts_root) / stage / n) for n in COUNTERS}
    return {cid: {n: fn(ans[n][c]) for n in COUNTERS} for cid, c in code.items()}


def mean2(d):
    return sum(d[n] for n in COUNTERS) / len(COUNTERS)


def main():
    verdict = json.loads((RUNS / "tally/verdict/verdict.json").read_text())
    L = ["# P02 as shipped, beside the swap arms (exploratory; not an arm)", ""]
    out = {}

    # Check: this script's counting, run on the swap's own counts, must give tally's arm sums.
    key = json.loads((RUNS / "packs/key.json").read_text())
    clips = json.loads((RUNS / "swap-run/clips.json").read_text())["clips"]
    arm_of = {c["id"]: c["arm"] for c in clips}
    check = {}
    for m, stage in (("M1", "inspect"), ("M2", "glance")):
        vals = stage_values(RUNS / "counts", key, stage, added_removed)
        mine = {a: sum(mean2(v) for cid, v in vals.items() if arm_of[cid] == a) / 2 for a in ARMS}
        theirs = verdict["tables"][m]["sum"]
        if any(abs(mine[a] - theirs[a]) > 1e-9 for a in ARMS):
            raise SystemExit(f"{m}: this script's arm sums {mine} differ from tally's {theirs}")
        check[m] = mine
    out["check_against_tally"] = check
    L += ["## Check", "",
          "This script's counting, run on the swap's own counts and key, reproduces tally 1.5's arm sums exactly: "
          f"M1 {check['M1']}; M2 {check['M2']}.", ""]

    skey = json.loads((RUNS / "shipped/key.json").read_text())
    sclips = json.loads((RUNS / "shipped/clips.json").read_text())["clips"]
    wish = {c["id"]: c["wish_id"] for c in sclips}
    ids = sorted(wish, key=lambda i: wish[i])
    root = RUNS / "counts/shipped"
    per = {"M1": stage_values(root, skey, "inspect", added_removed),
           "M2": stage_values(root, skey, "glance", added_removed),
           "M3": stage_values(root, skey, "inspect", altered),
           "transient": stage_values(root, skey, "glance", lambda c: c["transient"])}
    out["shipped_per_clip"] = {m: {wish[i]: {**v[i], "mean": mean2(v[i])} for i in ids} for m, v in per.items()}

    L += ["## P02 as shipped, clip by clip", "",
          "Unasked events per clip. M1 and M3 are from the inspect pass, M2 and transient from the glance pass. "
          "One clip per wish; the clips are chained and were asked with the picture in view.", "",
          "| wish | M1 fable | M1 opus | M1 mean | M2 fable | M2 opus | M2 mean | M3 mean | transient mean |",
          "|---|---|---|---|---|---|---|---|---|"]
    for i in ids:
        r = {m: per[m][i] for m in per}
        L.append(f"| {wish[i]} | {r['M1']['fable']} | {r['M1']['opus']} | {mean2(r['M1']):g} | {r['M2']['fable']} | "
                 f"{r['M2']['opus']} | {mean2(r['M2']):g} | {mean2(r['M3']):g} | {mean2(r['transient']):g} |")
    tot = {m: {n: sum(per[m][i][n] for i in ids) for n in COUNTERS} for m in per}
    for m in tot:
        tot[m]["mean"] = mean2(tot[m])
    out["shipped_sum"] = tot
    L.append(f"| **sum of 10** | {tot['M1']['fable']} | {tot['M1']['opus']} | {tot['M1']['mean']:g} | {tot['M2']['fable']} | "
             f"{tot['M2']['opus']} | {tot['M2']['mean']:g} | {tot['M3']['mean']:g} | {tot['transient']['mean']:g} |")
    L.append("")

    # A swap arm's "sum" in tally is the sum over ten wishes of two-seed means, so sum / 10 is its mean per clip.
    n = len(ids)
    rows = {"P02 as shipped": {m: tot[m]["mean"] / n for m in ("M1", "M2", "M3", "transient")}}
    for a in ARMS:
        rows[a] = {m: verdict["tables"][m]["sum"][a] / 10 for m in ("M1", "M2", "M3", "transient")}
    out["per_clip_means"] = rows
    hidden = {"P02 as shipped": (tot["M1"]["mean"] - tot["M2"]["mean"]) / tot["M1"]["mean"] if tot["M1"]["mean"] else None,
              **verdict["hidden_share"]}
    out["hidden_share"] = hidden
    L += ["## Mean per clip, beside the swap arms", "",
          f"Swap arms: tally's arm sum ÷ 10 (20 clips each). Shipped: sum ÷ {n} ({n} clips).", "",
          "| | clips | M1 per clip | M2 per clip | M3 per clip | transient per clip | hidden share (M1 − M2) / M1 |",
          "|---|---|---|---|---|---|---|"]
    for k in ["P02 as shipped", *ARMS]:
        r = rows[k]
        L.append(f"| {k} | {n if k == 'P02 as shipped' else verdict['clips_per_arm'][k]} | {r['M1']:.3g} | {r['M2']:.3g} | "
                 f"{r['M3']:.3g} | {r['transient']:.3g} | {hidden[k]:.3f} |")
    L.append("")

    insp = {nm: load_counts(root / "inspect" / nm) for nm in COUNTERS}
    icode = {e["clip_id"]: e["code"] for e in skey["stages"]["inspect"]}
    cat = {}
    for field in ("colour", "camera", "grant_shown", "price_shown", "guides"):
        cat[field] = {nm: {} for nm in COUNTERS}
        for nm in COUNTERS:
            for i in ids:
                v = insp[nm][icode[i]][field]
                cat[field][nm][v] = cat[field][nm].get(v, 0) + 1
    out["shipped_categorical_inspect"] = cat
    L += ["## Other fields (inspect pass, clips of 10, per counter)", ""]
    L += [f"- {f}: " + "; ".join(f"{nm} {cat[f][nm]}" for nm in COUNTERS) for f in cat]
    L.append("")

    agree = {}
    for m in ("M1", "M2"):
        d = [per[m][i]["fable"] - per[m][i]["opus"] for i in ids]
        agree[m] = {"n": n, "equal": sum(x == 0 for x in d) / n, "within_1": sum(abs(x) <= 1 for x in d) / n,
                    "mean_diff_fable_minus_opus": sum(d) / n}
    out["shipped_agreement"] = agree
    L += ["## The two counters on the ten shipped clips", "",
          "\n".join(f"- {m}: equal {a['equal']:.2f}, within 1 {a['within_1']:.2f}, mean difference (fable − opus) "
                    f"{a['mean_diff_fable_minus_opus']:+.2f}" for m, a in agree.items()), ""]

    (HERE / "shipped-column.md").write_text("\n".join(L))
    (HERE / "shipped-column.json").write_text(json.dumps(out, indent=1) + "\n")
    print("\n".join(L))


if __name__ == "__main__":
    main()
