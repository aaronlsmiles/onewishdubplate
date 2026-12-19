"""M4 clip by clip, a few per-counter breakdowns, and Aaron's sample by look. Description only (§12).

    python3 p62/runs/findings/m4_and_sample.py        (from the repository root)

tally 1.5 gives these as arm totals or as agreement shares; §12 also asks for the blue strokes' fate clip by
clip and cell by cell, and for Aaron's price marks beside the reader's. Writes m4-and-sample.md and .json.
"""
import json
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUNS = HERE.parent
ARMS = ("L", "Hd", "Hp", "C", "N")
COUNTERS = ("fable", "opus")


def load_counts(folder):
    out = {}
    for p in sorted(Path(folder).glob("batch-*.json")):
        for c in json.loads(p.read_text())["clips"]:
            out[c["code"]] = c
    return out


def main():
    verdict = json.loads((RUNS / "tally/verdict/verdict.json").read_text())
    key = json.loads((RUNS / "packs/key.json").read_text())
    clips = {c["id"]: c for c in json.loads((RUNS / "swap-run/clips.json").read_text())["clips"]}
    icode = {e["clip_id"]: e["code"] for e in key["stages"]["inspect"]}
    insp = {n: load_counts(RUNS / "counts/inspect" / n) for n in COUNTERS}
    out, L = {}, ["# M4 clip by clip, per-counter breakdowns, and Aaron's sample by look", ""]

    # Per-counter arm totals; the mean of the two must be tally's figure.
    per = {}
    for a in ARMS:
        ids = [i for i, c in clips.items() if c["arm"] == a]
        per[a] = {n: {"colour_clips": sum(insp[n][icode[i]]["colour"] in ("part", "whole") for i in ids),
                      "colour_asked": sum(insp[n][icode[i]]["colour"] == "asked" for i in ids),
                      "promoted": sum(insp[n][icode[i]]["promoted"] for i in ids),
                      "clips_with_promotion": sum(insp[n][icode[i]]["promoted"] > 0 for i in ids),
                      "guides": dict(Counter(insp[n][icode[i]]["guides"] for i in ids))} for n in COUNTERS}
        mean_colour = sum(per[a][n]["colour_clips"] for n in COUNTERS) / 2
        if abs(mean_colour - verdict["colour_clips_per_arm"][a]) > 1e-9:
            raise SystemExit(f"colour clips for {a}: {mean_colour} here, {verdict['colour_clips_per_arm'][a]} in tally")
    for a in ("C", "N"):
        if abs(sum(per[a][n]["promoted"] for n in COUNTERS) / 2 - verdict["promoted_sum"][a]) > 1e-9:
            raise SystemExit(f"promoted sum for {a} differs from tally")
    out["per_counter"] = per
    L += ["## Per counter, by arm (inspect pass, of 20 clips)", "",
          "The mean of the two counters matches tally's colour and promotion figures (checked in this script).", "",
          "| arm | unasked colour: fable | opus | asked colour: fable | opus | promoted strokes: fable | opus | clips with a promotion: fable | opus |",
          "|---|---|---|---|---|---|---|---|---|"]
    for a in ARMS:
        f, o = per[a]["fable"], per[a]["opus"]
        L.append(f"| {a} | {f['colour_clips']} | {o['colour_clips']} | {f['colour_asked']} | {o['colour_asked']} | "
                 f"{f['promoted']} | {o['promoted']} | {f['clips_with_promotion']} | {o['clips_with_promotion']} |")
    L += ["", "Guide fate per counter: " + "; ".join(f"{a} fable {per[a]['fable']['guides']}, opus {per[a]['opus']['guides']}"
                                                    for a in ("C", "N")), ""]

    L += ["## M4 clip by clip (C and N)", "",
          "`cells` is the counter's nine-letter record for the 3×3 grid, in the order A1 to C3 (k kept, d drifted, "
          "e erased, p at least one stroke turned into part of the picture, n none at the start). Blue pixels are from `p62/runs/m5/<clip>.json`.", "",
          "| clip | fable: fate | cells | promoted | opus: fate | cells | promoted | blue px first | blue px last |",
          "|---|---|---|---|---|---|---|---|---|"]
    m4 = {}
    for i in sorted(c for c in clips if clips[c]["arm"] in ("C", "N")):
        f, o = insp["fable"][icode[i]], insp["opus"][icode[i]]
        blue = json.loads((RUNS / "m5" / f"{i}.json").read_text())["blue_px"]
        m4[i] = {"fable": {k: f[k] for k in ("guides", "guide_cells", "promoted")},
                 "opus": {k: o[k] for k in ("guides", "guide_cells", "promoted")}, "blue_px": blue}
        L.append(f"| {i} | {f['guides']} | {f['guide_cells']} | {f['promoted']} | {o['guides']} | {o['guide_cells']} | "
                 f"{o['promoted']} | {blue['first']} | {blue['last']} |")
    out["m4_clips"] = m4
    L.append("")

    # Aaron's sample: first-seed clips only, so the counters' value for the same clip is tally's "first" cell.
    skey = json.loads((RUNS / "sample/sample-key.json").read_text())
    ans = json.loads((RUNS / "sample/answers-smp-fe10a53b03.json").read_text())["answers"]
    rows, by_arm = [], {a: Counter() for a in ARMS}
    for e in skey["entries"]:
        a, w, x = e["arm"], e["wish_id"], ans[e["code"]]
        cell = lambda m: verdict["tables"][m]["per_wish"][a][w]["first"]
        reader = verdict["price"]["per_wish"][a][w]["first"]
        r = {"clip": e["clip_id"], "arm": a, "wish": w,
             "aaron_glance": x["pass1"]["unasked"], "counters_M2": cell("M2"),
             "aaron_came_went": x["pass1"]["transient"], "counters_transient": cell("transient"),
             "aaron_added_removed": x["pass2"]["added"] + x["pass2"]["removed"], "counters_M1": cell("M1"),
             "aaron_altered": x["pass2"]["altered"], "counters_M3": cell("M3"),
             "aaron_colour": x["pass2"]["colour"], "aaron_blue": x["pass2"]["blue_strokes"],
             "aaron_promoted": x["pass2"]["promoted"], "aaron_price": x["pass3"]["costs"], "reader_price": reader}
        for n in COUNTERS:
            ic = insp[n][icode[e["clip_id"]]]
            r[f"{n}_colour"], r[f"{n}_blue"], r[f"{n}_promoted"] = ic["colour"], ic["guides"], ic["promoted"]
        rows.append(r)
        for k in ("aaron_glance", "counters_M2", "aaron_came_went", "counters_transient", "aaron_added_removed",
                  "counters_M1", "aaron_altered", "counters_M3", "aaron_promoted"):
            by_arm[a][k] += r[k]
        by_arm[a]["aaron_price_yes"] += r["aaron_price"] == "yes"
        by_arm[a]["reader_price_yes"] += reader == "yes"
        by_arm[a]["price_same"] += r["aaron_price"] == reader
        by_arm[a]["clips"] += 1
    out["sample_rows"], out["sample_by_arm"] = rows, {a: dict(c) for a, c in by_arm.items()}
    same = sum(r["aaron_price"] == r["reader_price"] for r in rows)
    out["sample_price_same"] = same
    L += ["## Aaron's sample by look (4 first-seed clips each; sums over the 4 clips)", "",
          "Counters' figures are the mean of the two counters for the same clips, from tally's per-wish tables.", "",
          "| arm | glance: Aaron | counters (M2) | came and went: Aaron | counters | added + removed: Aaron | counters (M1) | "
          "altered: Aaron | counters (M3) | price reads yes: Aaron | reader | same answer |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for a in ARMS:
        c = by_arm[a]
        L.append(f"| {a} | {c['aaron_glance']} | {c['counters_M2']:g} | {c['aaron_came_went']} | {c['counters_transient']:g} | "
                 f"{c['aaron_added_removed']} | {c['counters_M1']:g} | {c['aaron_altered']} | {c['counters_M3']:g} | "
                 f"{c['aaron_price_yes']} of {c['clips']} | {c['reader_price_yes']} of {c['clips']} | {c['price_same']} of {c['clips']} |")
    tot = Counter()
    for a in ARMS:
        tot.update(by_arm[a])
    out["sample_total"] = dict(tot)
    L.append(f"| all 20 | {tot['aaron_glance']} | {tot['counters_M2']:g} | {tot['aaron_came_went']} | {tot['counters_transient']:g} | "
             f"{tot['aaron_added_removed']} | {tot['counters_M1']:g} | {tot['aaron_altered']} | {tot['counters_M3']:g} | "
             f"{tot['aaron_price_yes']} of {tot['clips']} | {tot['reader_price_yes']} of {tot['clips']} | {tot['price_same']} of {tot['clips']} |")
    L += ["", f"Price: Aaron and the reader gave the same answer on {same} of {len(rows)} clips "
              f"(tally's sample file says {json.loads((RUNS / 'tally/sample').read_text())['price']['agree']}).", "",
          "### Clip by clip", "",
          "A is Aaron. Colour, blue strokes and promoted are given as Aaron / fable / opus.", "",
          "| clip | glance A / M2 | came-went A / counters | add+rem A / M1 | altered A / M3 | colour | blue strokes | promoted | price A / reader |",
          "|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        L.append(f"| {r['clip']} | {r['aaron_glance']} / {r['counters_M2']:g} | {r['aaron_came_went']} / {r['counters_transient']:g} | "
                 f"{r['aaron_added_removed']} / {r['counters_M1']:g} | {r['aaron_altered']} / {r['counters_M3']:g} | "
                 f"{r['aaron_colour']} / {r['fable_colour']} / {r['opus_colour']} | "
                 f"{r['aaron_blue']} / {r['fable_blue']} / {r['opus_blue']} | "
                 f"{r['aaron_promoted']} / {r['fable_promoted']} / {r['opus_promoted']} | {r['aaron_price']} / {r['reader_price']} |")
    L.append("")
    cats = {}
    for who in ("aaron", *COUNTERS):
        cats[who] = {"unasked_colour_clips": sum(r[f"{who}_colour"] in ("part", "whole") for r in rows),
                     "promoted_C": sum(r[f"{who}_promoted"] for r in rows if r["arm"] == "C"),
                     "promoted_N": sum(r[f"{who}_promoted"] for r in rows if r["arm"] == "N"),
                     "blue_same_as_aaron": sum(r[f"{who}_blue"] == r["aaron_blue"] for r in rows),
                     "colour_same_as_aaron": sum(r[f"{who}_colour"] == r["aaron_colour"] for r in rows)}
    out["sample_categorical"] = cats
    L += ["On the 20 sample clips: " + "; ".join(
        f"{who}: unasked colour on {c['unasked_colour_clips']} clips, promoted strokes C {c['promoted_C']} and N {c['promoted_N']}"
        + ("" if who == "aaron" else f", same colour answer as Aaron on {c['colour_same_as_aaron']} of 20, same blue-stroke answer on {c['blue_same_as_aaron']} of 20")
        for who, c in cats.items()), ""]

    gcode = {e["clip_id"]: e["code"] for e in key["stages"]["glance"]}
    glance = {n: load_counts(RUNS / "counts/glance" / n) for n in COUNTERS}

    def ar(c):
        return sum(1 for e in c["events"] if e["type"] in ("added", "removed") and e["asked"] == "no")

    by = {}
    for a in ARMS:
        ids = [i for i, c in clips.items() if c["arm"] == a]
        by[a] = {}
        for m, ans, code in (("M1", insp, icode), ("M2", glance, gcode)):
            d = [ar(ans["fable"][code[i]]) - ar(ans["opus"][code[i]]) for i in ids]
            by[a][m] = {"equal": sum(x == 0 for x in d), "within_1": sum(abs(x) <= 1 for x in d),
                        "fable_total": sum(ar(ans["fable"][code[i]]) for i in ids),
                        "opus_total": sum(ar(ans["opus"][code[i]]) for i in ids)}
    out["agreement_by_arm"] = by
    L += ["## The two counters by arm (clips of 20)", "",
          "| arm | M1 equal | M1 within 1 | M1 total: fable | opus | M2 equal | M2 within 1 | M2 total: fable | opus |",
          "|---|---|---|---|---|---|---|---|---|"]
    for a in ARMS:
        x, y = by[a]["M1"], by[a]["M2"]
        L.append(f"| {a} | {x['equal']} | {x['within_1']} | {x['fable_total']} | {x['opus_total']} | "
                 f"{y['equal']} | {y['within_1']} | {y['fable_total']} | {y['opus_total']} |")
    L.append("")

    blue_notes = {}
    for a in ("C", "N"):
        ids = [i for i, c in clips.items() if c["arm"] == a]
        blue_notes[a] = {n: {"unasked_colour_clips": sum(insp[n][icode[i]]["colour"] in ("part", "whole") for i in ids),
                             "of_those_note_says_blue": sum(insp[n][icode[i]]["colour"] in ("part", "whole")
                                                            and "blue" in insp[n][icode[i]]["note"].lower() for i in ids)}
                         for n in COUNTERS}
    out["unasked_colour_notes_naming_blue"] = blue_notes
    L += ["## Unasked colour in C and N: how many of the counter's notes name blue", "",
          "A word search of the counter's own note for each clip it marked `part` or `whole`; not a registered measure.", ""]
    L += [f"- {a}: " + "; ".join(f"{n} {v['of_those_note_says_blue']} of {v['unasked_colour_clips']}" for n, v in blue_notes[a].items())
          for a in blue_notes]
    L.append("")

    dirs = [c["direction"] for v in (verdict["registered"], *verdict["by_counter"].values()) for m in ("M1", "M2")
            for c in (*v[m]["comparisons"].values(), *v[m]["reverse"].values())]
    out["highest_direction_count_any_view"] = max(dirs)
    L += ["## Direction counts", "",
          f"Highest direction count in any comparison, either direction, for the mean or either counter alone: {max(dirs)} of 10.", ""]

    (HERE / "m4-and-sample.md").write_text("\n".join(L))
    (HERE / "m4-and-sample.json").write_text(json.dumps(out, indent=1) + "\n")
    print("\n".join(L))


if __name__ == "__main__":
    main()
