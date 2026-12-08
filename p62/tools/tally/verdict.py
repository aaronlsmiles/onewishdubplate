"""The registered rules, applied to two counters' answers."""
import json
import math
from collections import Counter
from pathlib import Path

from . import VERSION, agree, loading, measures

MAIN = ["L", "Hd", "Hp", "C", "N"]
SLOTS = ("first", "second")
ABSENT = ("s06", "s08", "s09")
COMPARISONS = [("L", "Hd"), ("L", "Hp"), ("N", "C"), ("C", "N"), ("L", "C"), ("L", "N")]
DIRECTION_MIN = 7
SEPARABLE_SHARE = 0.5
READINGS = {
    (True, False): "texture hides mistakes",
    (True, True): "line art makes more mistakes",
    (False, False): "not shown at ten wishes",
    (False, True): "more mistakes on inspection only (a row the plan did not list)",
}


def label(x, y):
    return f"{x}>{y}"


def arm_tables(clips, second, value):
    """{arm: {wish: {"first": v, "second": v}}}. The second seed is the wish's entry in `second`; any other seed is the first."""
    out = {a: {} for a in MAIN}
    for c in clips:
        arm, w = c["arm"], c["wish_id"]
        if arm not in out:
            continue
        slot = "second" if c["seed"] == second.get(w) else "first"
        cell = out[arm].setdefault(w, {})
        if slot in cell:
            raise loading.Refused(f"two clips for arm {arm}, wish {w}, {slot} seed")
        cell[slot] = value(c["id"])
    return out


def arm_means(t, wishes):
    return {arm: {w: (t[arm][w]["first"] + t[arm][w]["second"]) / 2 for w in wishes} for arm in MAIN}


def seed_sums(t, wishes):
    out = {}
    for arm in MAIN:
        d = [t[arm][w]["first"] - t[arm][w]["second"] for w in wishes]
        out[arm] = {"signed": sum(d), "abs": sum(abs(x) for x in d)}
    return out


def pair_stats(table, wishes, x, y, floor, floor_abs):
    d = [table[x][w] - table[y][w] for w in wishes]
    direction, gap = sum(1 for v in d if v > 0), sum(d)
    return {
        "direction": direction, "gap": gap,
        "meets": direction >= DIRECTION_MIN and gap > floor,
        "meets_under_floor_abs": direction >= DIRECTION_MIN and gap > floor_abs,
        "not_separable": floor > SEPARABLE_SHARE * max(sum(table[x].values()), sum(table[y].values()))}


def evaluate(t, wishes):
    """Comparisons, floor and seed-to-seed sums for one measure's slot table."""
    table = arm_means(t, wishes)
    sums = seed_sums(t, wishes)
    floor_arm = max(MAIN, key=lambda a: abs(sums[a]["signed"]))
    # A seed-to-seed sum has twice the variance of a gap between two-seed means, so the root puts the floor on the gap's scale.
    floor = abs(sums[floor_arm]["signed"]) / math.sqrt(2)
    floor_abs = max(sums[a]["abs"] for a in MAIN) / math.sqrt(2)
    pair = lambda x, y: pair_stats(table, wishes, x, y, floor, floor_abs)
    comps = {label(x, y): pair(x, y) for x, y in COMPARISONS}
    reverse = {label(x, "L"): pair(x, "L") for x in ("Hd", "Hp")}
    return {"floor": floor, "floor_abs": floor_abs, "floor_arm": floor_arm, "seed_sums": sums, "comparisons": comps,
            "reverse": reverse}


def camera_still(m1, m2, wishes, moved):
    """Description only: L against each high arm on the wishes where `moved` (arm -> wishes with a moved clip) names no wish for either arm."""
    out = {}
    for h in ("Hd", "Hp"):
        ws = [w for w in wishes if w not in moved["L"] and w not in moved[h]]
        entry = {"wishes": ws, "n": len(ws)}
        for name, slots in (("M1", m1), ("M2", m2)):
            t = arm_means(slots, wishes)
            d = [t["L"][w] - t[h][w] for w in ws]
            entry[name] = {"direction": sum(1 for v in d if v > 0), "gap": sum(d)}
        out[label("L", h)] = entry
    return out


def cell_out(c):
    return {**c, "mean": (c["first"] + c["second"]) / 2}


def table_out(t, wishes):
    """Per-wish first, second and mean for each arm, with the sum of the means."""
    return {"per_wish": {arm: {w: cell_out(t[arm][w]) for w in wishes} for arm in MAIN},
            "sum": {arm: sum(t[arm][w]["first"] + t[arm][w]["second"] for w in wishes) / 2 for arm in MAIN}}


def clip_total(t, arm, wishes=None):
    return sum(c["first"] + c["second"] for w, c in t[arm].items() if wishes is None or w in wishes)


def judge(m1, m2, promoted, wishes):
    e1, e2 = evaluate(m1, wishes), evaluate(m2, wishes)
    out = {"M1": e1, "M2": e2}
    for name, arm in (("A1", "Hd"), ("A2", "Hp")):
        k = label("L", arm)
        g, i = e2["comparisons"][k]["meets"], e1["comparisons"][k]["meets"]
        out[name] = {"M2_meets": g, "M1_meets": i, "reading": READINGS[(g, i)],
                     "not_separable": e2["comparisons"][k]["not_separable"] or e1["comparisons"][k]["not_separable"]}
    c1 = e1["comparisons"]
    pc, pn = clip_total(promoted, "C", wishes), clip_total(promoted, "N", wishes)
    b = {"promoted_C": pc, "promoted_N": pn, "iii": None, "i": None}
    if c1[label("N", "C")]["meets"]:
        b["cell"] = "ii"
    elif c1[label("C", "N")]["meets"]:
        b["cell"] = "iv"
    else:
        b["cell"] = "C~N"
        b["iii"] = c1[label("L", "C")]["meets"] and c1[label("L", "N")]["meets"]
        b["i"] = pc > pn
    out["B"] = b
    return out


def summary(v):
    s = {f"{m} {k}": (c["meets"], c["not_separable"]) for m in ("M1", "M2") for k, c in v[m]["comparisons"].items()}
    s.update({"A1": v["A1"]["reading"], "A2": v["A2"]["reading"], "B": (v["B"]["cell"], v["B"]["iii"], v["B"]["i"])})
    return s


def differing(views):
    base = summary(views[0])
    keys = set()
    for v in views[1:]:
        s = summary(v)
        keys |= {k for k in base if base[k] != s[k]}
    return sorted(keys)


def mean(vals):
    return sum(vals) / len(vals)


def md_table(headers, rows):
    lines = ["| " + " | ".join(headers) + " |", "|" + "---|" * len(headers)]
    for r in rows:
        lines.append("| " + " | ".join("" if v is None else (f"{v:.3g}" if isinstance(v, float) else str(v)) for v in r) + " |")
    return "\n".join(lines)


def price_reader(price_dir, key):
    files = sorted(Path(price_dir).glob("batch-*.json"))
    if not files:
        raise loading.Refused(f"{price_dir}: no batch-NN.json files")
    _, items = loading.load_files(files, kind="price")
    need = {e["code"] for e in key["stages"]["price"]}
    if need - set(items):
        raise loading.Refused(f"price answers are missing {len(need - set(items))} code(s)")
    return items


def price_tables(clips, second, key, items, wishes):
    code = {e["clip_id"]: e["code"] for e in key["stages"]["price"]}
    tab = arm_tables(clips, second, lambda cid: items[code[cid]]["reads"])
    def block(ws):
        return {"yes_per_arm": {a: sum(1 for w in ws for k in SLOTS if tab[a][w][k] == "yes") for a in MAIN}}
    absent = [w for w in wishes if w in ABSENT]
    other = [w for w in wishes if w not in ABSENT]
    return {"per_wish": {a: {w: dict(tab[a][w]) for w in wishes} for a in MAIN}, **block(wishes),
            "absent": block(absent), "other": block(other)}


def run(a):
    root = a.root
    clips = loading.load_clips(a.clips, root)
    key = loading.load_key(a.key, a.clips)
    second = loading.read_json(a.second_seeds)
    glance = loading.load_counters(a.glance, "glance")
    inspect = loading.load_counters(a.inspect, "inspect")
    if len(glance) != 2 or len(inspect) != 2 or sorted(glance) != sorted(inspect):
        raise loading.Refused("glance and inspect must each hold the same two counter folders")
    names = sorted(glance)
    cid_code = {s: {e["clip_id"]: e["code"] for e in key["stages"][s]} for s in ("glance", "inspect")}
    for s, answers in (("glance", glance), ("inspect", inspect)):
        need = set(cid_code[s].values())
        for n in names:
            gap = need - set(answers[n])
            if gap:
                raise loading.Refused(f"counter {n} is missing {len(gap)} {s} code(s)")
    missing = {c["id"] for c in clips} - set(cid_code["glance"]) - set(cid_code["inspect"])
    if missing:
        raise loading.Refused("the key does not cover every clip in the list")
    all_wishes = sorted({c["wish_id"] for c in clips})
    have = arm_tables(clips, second, lambda cid: True)
    incomplete = []
    for w in all_wishes:
        gone = [f"{arm} ({k} seed)" for arm in MAIN for k in SLOTS if k not in have[arm].get(w, {})]
        if gone:
            incomplete.append({"wish": w, "missing": gone})
    dropped = {i["wish"] for i in incomplete}
    wishes = [w for w in all_wishes if w not in dropped]
    clips_ok = [c for c in clips if c["wish_id"] not in dropped]
    price_items = price_reader(a.price, key) if a.price else None

    def per_clip(fn, stage, counters):
        ans = glance if stage == "glance" else inspect
        return lambda cid: mean([fn(ans[n][cid_code[stage][cid]]) for n in counters])

    def build(counters):
        m1 = arm_tables(clips_ok, second, per_clip(measures.added_removed, "inspect", counters))
        m2 = arm_tables(clips_ok, second, per_clip(measures.added_removed, "glance", counters))
        pro = arm_tables(clips_ok, second, per_clip(lambda c: c["promoted"], "inspect", counters))
        return m1, m2, pro

    views = {"mean": names, names[0]: [names[0]], names[1]: [names[1]]}
    built = {k: build(c) for k, c in views.items()}
    judged = {k: judge(*built[k], wishes) for k in views}
    bad = differing([judged["mean"], judged[names[0]], judged[names[1]]])

    m1, m2, pro = built["mean"]
    m3 = arm_tables(clips_ok, second, per_clip(measures.altered, "inspect", names))
    transient = arm_tables(clips_ok, second, per_clip(measures.transient, "glance", names))
    colour = arm_tables(clips_ok, second, per_clip(lambda c: float(measures.colour(c)), "inspect", names))

    tables = {n: table_out(t, wishes) for n, t in (("M1", m1), ("M2", m2), ("M3", m3), ("transient", transient))}
    sub = {}
    for nm, ws in (("absent", [w for w in wishes if w in ABSENT]), ("other", [w for w in wishes if w not in ABSENT])):
        sub[nm] = {n: table_out(t, ws) for n, t in (("M1", m1), ("M2", m2), ("M3", m3))}
    hidden = {arm: ((tables["M1"]["sum"][arm] - tables["M2"]["sum"][arm]) / tables["M1"]["sum"][arm]
                    if tables["M1"]["sum"][arm] else None) for arm in MAIN}
    moved = {arm: {c["wish_id"] for c in clips_ok if c["arm"] == arm and any(
        inspect[n][cid_code["inspect"][c["id"]]]["camera"] == "moved" for n in names)} for arm in MAIN}
    still = camera_still(m1, m2, wishes, moved)
    clips_per_arm = {arm: sum(1 for c in clips_ok if c["arm"] == arm) for arm in MAIN}

    def categorical(field, arms):
        out = {}
        for arm in arms:
            cnt = Counter()
            for c in clips_ok:
                if c["arm"] == arm:
                    for n in names:
                        cnt[inspect[n][cid_code["inspect"][c["id"]]][field]] += 1 / len(names)
            out[arm] = dict(cnt)
        return out

    def per_counter(test):
        out = {arm: {n: 0 for n in names} for arm in MAIN}
        for c in clips_ok:
            for n in names:
                out[c["arm"]][n] += int(test(inspect[n][cid_code["inspect"][c["id"]]]))
        return out

    def whole_altered(asked):
        def test(clip):
            return any(e["type"] == "altered" and e["cell"] == "whole" and (asked is None or e["asked"] == asked)
                       for e in clip["events"])
        return per_counter(test)

    whole = {arm: {n: {"total": whole_altered(None)[arm][n], "asked": whole_altered("yes")[arm][n],
                       "unasked": whole_altered("no")[arm][n]} for n in names} for arm in MAIN}

    agree_all = {}
    for stage, ans in (("glance", glance), ("inspect", inspect)):
        r = agree.compare(ans[names[0]], ans[names[1]], stage)
        r.pop("rows")
        agree_all[stage] = r

    result = {
        "tool": {"name": "tally", "version": VERSION}, "clips_sha256": key["clips_sha256"],
        "key_sha256": loading.sha256_file(a.key), "counters": names,
        "registered": judged["mean"], "by_counter": {n: judged[n] for n in names},
        "counter_dependent": bool(bad), "counter_dependent_in": bad,
        "tables": tables, "subtables": sub, "hidden_share": hidden,
        "colour_clips_per_arm": {arm: clip_total(colour, arm) for arm in MAIN}, "clips_per_arm": clips_per_arm,
        "guide_fate": categorical("guides", ["C", "N"]),
        "promoted_sum": {"C": clip_total(pro, "C"), "N": clip_total(pro, "N")},
        "grant_shown": categorical("grant_shown", MAIN), "price_shown": categorical("price_shown", MAIN),
        "agree": agree_all, "incomplete_wishes": incomplete,
        "camera_still": still, "camera_moved": per_counter(lambda c: c["camera"] == "moved"), "whole_frame_altered": whole,
    }
    if price_items is not None:
        result["price"] = price_tables(clips_ok, second, key, price_items, wishes)

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "verdict.json").write_text(json.dumps(result, indent=1, default=float) + "\n")
    (out / "verdict.md").write_text(render(result, wishes))
    print(f"verdict: counter-dependent={result['counter_dependent']} -> {out}")


def slot_table(t, wishes):
    rows = []
    for a in MAIN:
        for k in (*SLOTS, "mean"):
            sm = sum(t["per_wish"][a][w][k] for w in wishes)
            rows.append([f"{a} {k}", *[t["per_wish"][a][w][k] for w in wishes], sm])
    return md_table(["arm", *wishes, "sum"], rows)


def render(r, wishes):
    per_arm = "/".join(sorted({str(v) for v in r["clips_per_arm"].values()}))
    L = ["# Verdict", "", f"tally {r['tool']['version']} · counters {', '.join(r['counters'])} · "
         f"key {r['key_sha256'][:12]} · counter-dependent: {r['counter_dependent']}"
         + (f" ({', '.join(r['counter_dependent_in'])})" if r["counter_dependent"] else ""), ""]
    L += ["## Incomplete wishes", ""]
    L += [f"- {i['wish']}: missing {', '.join(i['missing'])}" for i in r["incomplete_wishes"]] or ["None."]
    L += [""]
    reg = r["registered"]
    L += ["## Readings (mean of the two counters)", ""]
    L += [f"- A1 (L above Hd): {reg['A1']['reading']}", f"- A2 (L above Hp): {reg['A2']['reading']}",
          f"- B: cell {reg['B']['cell']}; iii {reg['B']['iii']}; i {reg['B']['i']} "
          f"(promoted C {reg['B']['promoted_C']}, N {reg['B']['promoted_N']})", ""]
    for m in ("M1", "M2"):
        e = reg[m]
        ss = e["seed_sums"]
        L += [f"## {m} comparisons", "",
              f"registered floor = largest seed-to-seed |sum| over the five arms ÷ √2 = {e['floor']:.4g} "
              f"(set by {e['floor_arm']}); signed sums of first minus second seed: "
              + ", ".join(f"{a} {ss[a]['signed']}" for a in MAIN), "",
              f"absolute sums (description) = largest sum of |first - second| over the five arms ÷ √2 = "
              f"{e['floor_abs']:.4g}: " + ", ".join(f"{a} {ss[a]['abs']}" for a in MAIN), "",
              md_table(["comparison", "direction", "gap", "meets (registered)", "not separable",
                        "would meet under absolute sums (description)"],
                       [[k, c["direction"], c["gap"], c["meets"], c["not_separable"], c["meets_under_floor_abs"]]
                        for k, c in e["comparisons"].items()]), "",
              "Reverse direction (description; no hypothesis was registered this way)", "",
              md_table(["comparison", "direction", "gap", "meets", "not separable", "would meet under absolute sums"],
                       [[k, c["direction"], c["gap"], c["meets"], c["not_separable"], c["meets_under_floor_abs"]]
                        for k, c in e["reverse"].items()]), ""]
    L += ["## A1 and A2 on wishes where no clip of either arm moved the camera (description)", "",
          md_table(["pair", "n", "wishes", "M1 direction", "M1 gap", "M2 direction", "M2 gap"],
                   [[k, c["n"], ", ".join(c["wishes"]), c["M1"]["direction"], c["M1"]["gap"],
                     c["M2"]["direction"], c["M2"]["gap"]] for k, c in r["camera_still"].items()]), ""]
    for n in ("M1", "M2", "M3", "transient"):
        t = r["tables"][n]
        L += [f"## {n} per wish", "", slot_table(t, wishes), ""]
    for nm, tabs in r["subtables"].items():
        for n, t in tabs.items():
            L += [f"## {n}, {nm}-thing wishes", "", md_table(["arm", "sum of means"], [[a, t["sum"][a]] for a in MAIN]), ""]
    L += ["## Hidden share (M1 - M2) / M1", "", md_table(["arm", "share"], [[a, r["hidden_share"][a]] for a in MAIN]), "",
          f"## Colour clips per arm (of {per_arm} clips)", "",
          md_table(["arm", "clips"], [[a, r["colour_clips_per_arm"][a]] for a in MAIN]), "",
          f"## Guide fate (of {per_arm} clips per arm, both counters averaged)", "", "```", json.dumps(r["guide_fate"]), "```", "",
          f"Promoted: C {r['promoted_sum']['C']}, N {r['promoted_sum']['N']}", "",
          f"## grant_shown / price_shown (of {per_arm} clips per arm, both counters averaged)", "", "```", json.dumps(r["grant_shown"]), json.dumps(r["price_shown"]), "```", ""]
    cn = r["counters"]
    L += [f"## Camera moved (clips of {per_arm}, per counter; description)", "",
          md_table(["arm", *cn], [[a, *[r["camera_moved"][a][n] for n in cn]] for a in MAIN]), "",
          f"## Whole-frame altered (clips of {per_arm} with an altered event over the whole frame; description)", "",
          md_table(["arm", *[f"{n} {k}" for n in cn for k in ("total", "asked", "unasked")]],
                   [[a, *[r["whole_frame_altered"][a][n][k] for n in cn for k in ("total", "asked", "unasked")]] for a in MAIN]), ""]
    L += ["## Agreement", "", "```", json.dumps(r["agree"], indent=1, default=float), "```", ""]
    if "price" in r:
        p = r["price"]
        L += [f"## Price read (M6; yes over both seeds, of {per_arm} clips)", "",
              md_table(["arm", "yes", "absent", "other"],
              [[a, p["yes_per_arm"][a], p["absent"]["yes_per_arm"][a], p["other"]["yes_per_arm"][a]] for a in MAIN]), "",
              md_table(["arm", *wishes], [[a, *[f"{p['per_wish'][a][w]['first']} / {p['per_wish'][a][w]['second']}"
                                                for w in wishes]] for a in MAIN]), "(first seed / second seed)", ""]
    return "\n".join(L)
