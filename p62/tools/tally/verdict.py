"""The registered rules, applied to two counters' answers."""
import json
from collections import Counter
from pathlib import Path

from . import VERSION, agree, loading, measures

MAIN = ["L", "Hd", "Hp", "C", "N"]
ARMS = MAIN + ["Lp", "Np"]
ABSENT = ("s06", "s08", "s09")
COMPARISONS = [("L", "Hd"), ("L", "Hp"), ("N", "C"), ("C", "N"), ("L", "C"), ("L", "N")]
DIRECTION_MIN = 7
SEPARABLE_SHARE = 0.5
READINGS = {
    (True, False): "texture hides mistakes",
    (True, True): "line art makes more mistakes",
    (False, False): "the medium isn't the cause",
    (False, True): "more mistakes on inspection only (a row the plan did not list)",
}


def label(x, y):
    return f"{x}>{y}"


def arm_tables(clips, second, value):
    """{arm: {wish: value}}; Lp and Np are L and N at the wish's second seed."""
    out = {a: {} for a in ARMS}
    for c in clips:
        arm, w = c["arm"], c["wish_id"]
        if c["seed"] == second.get(w):
            key = arm + "p" if arm in ("L", "N") else None
        else:
            key = arm if arm in MAIN else None
        if key is None:
            continue
        if w in out[key]:
            raise loading.Refused(f"two clips for arm {key}, wish {w}")
        out[key][w] = value(c["id"])
    return out


def first_seed_ids(clips, second):
    return [c for c in clips if c["arm"] in MAIN and c["seed"] != second.get(c["wish_id"])]


def evaluate(table, wishes):
    """Comparisons, floor and signed sums for one measure's per-arm per-wish table."""
    s = lambda arm: sum(table[arm][w] for w in wishes)
    dev = lambda a, b: sum(abs(table[a][w] - table[b][w]) for w in wishes)
    sgn = lambda a, b: sum(table[a][w] - table[b][w] for w in wishes)
    floor = max(abs(sgn("L", "Lp")), abs(sgn("N", "Np")))
    floor_abs = max(dev("L", "Lp"), dev("N", "Np"))
    comps = {}
    for x, y in COMPARISONS:
        d = [table[x][w] - table[y][w] for w in wishes]
        direction, gap = sum(1 for v in d if v > 0), sum(d)
        comps[label(x, y)] = {
            "direction": direction, "gap": gap,
            "meets": direction >= DIRECTION_MIN and gap > floor,
            "meets_under_floor_abs": direction >= DIRECTION_MIN and gap > floor_abs,
            "not_separable": floor > SEPARABLE_SHARE * max(s(x), s(y))}
    return {"floor": floor, "floor_abs": floor_abs,
            "signed_L_minus_Lp": sgn("L", "Lp"), "signed_N_minus_Np": sgn("N", "Np"),
            "abs_L_minus_Lp": dev("L", "Lp"), "abs_N_minus_Np": dev("N", "Np"),
            "comparisons": comps}


def judge(m1, m2, promoted, wishes):
    e1, e2 = evaluate(m1, wishes), evaluate(m2, wishes)
    out = {"M1": e1, "M2": e2}
    for name, arm in (("A1", "Hd"), ("A2", "Hp")):
        k = label("L", arm)
        g, i = e2["comparisons"][k]["meets"], e1["comparisons"][k]["meets"]
        out[name] = {"M2_meets": g, "M1_meets": i, "reading": READINGS[(g, i)],
                     "not_separable": e2["comparisons"][k]["not_separable"] or e1["comparisons"][k]["not_separable"]}
    c1 = e1["comparisons"]
    pc, pn = sum(promoted["C"].values()), sum(promoted["N"].values())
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
        return {"yes_per_arm": {a: sum(1 for w in ws if tab[a][w] == "yes") for a in ARMS}}
    absent = [w for w in wishes if w in ABSENT]
    other = [w for w in wishes if w not in ABSENT]
    return {"per_wish": {a: dict(tab[a]) for a in ARMS}, **block(wishes),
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
        gone = [(arm if not arm.endswith("p") else arm[0] + " (second seed)") for arm in ARMS if w not in have[arm]]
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

    def sums(t, ws):
        return {arm: sum(t[arm][w] for w in ws) for arm in ARMS}

    tables = {n: {"per_wish": {arm: dict(t[arm]) for arm in ARMS}, "sum": sums(t, wishes)}
              for n, t in (("M1", m1), ("M2", m2), ("M3", m3), ("transient", transient))}
    sub = {}
    for nm, ws in (("absent", [w for w in wishes if w in ABSENT]), ("other", [w for w in wishes if w not in ABSENT])):
        sub[nm] = {n: {"per_wish": {arm: {w: t[arm][w] for w in ws} for arm in ARMS}, "sum": sums(t, ws)}
                   for n, t in (("M1", m1), ("M2", m2), ("M3", m3))}
    hidden = {arm: ((tables["M1"]["sum"][arm] - tables["M2"]["sum"][arm]) / tables["M1"]["sum"][arm]
                    if tables["M1"]["sum"][arm] else None) for arm in ARMS}

    def categorical(field, arms):
        out = {}
        for arm in arms:
            cnt = Counter()
            for c in first_seed_ids(clips_ok, second):
                if c["arm"] == arm:
                    for n in names:
                        cnt[inspect[n][cid_code["inspect"][c["id"]]][field]] += 1 / len(names)
            out[arm] = dict(cnt)
        return out

    def per_counter(test):
        out = {arm: {n: 0 for n in names} for arm in MAIN}
        for c in first_seed_ids(clips_ok, second):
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
        "colour_clips_per_arm": {arm: sum(colour[arm].values()) for arm in ARMS},
        "guide_fate": categorical("guides", ["C", "N"]),
        "promoted_sum": {"C": sum(pro["C"].values()), "N": sum(pro["N"].values())},
        "grant_shown": categorical("grant_shown", MAIN), "price_shown": categorical("price_shown", MAIN),
        "agree": agree_all, "incomplete_wishes": incomplete,
        "camera_moved": per_counter(lambda c: c["camera"] == "moved"), "whole_frame_altered": whole,
    }
    if price_items is not None:
        result["price"] = price_tables(clips_ok, second, key, price_items, wishes)

    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "verdict.json").write_text(json.dumps(result, indent=1, default=float) + "\n")
    (out / "verdict.md").write_text(render(result, wishes))
    print(f"verdict: counter-dependent={result['counter_dependent']} -> {out}")


def render(r, wishes):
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
        L += [f"## {m} comparisons", "",
              f"noise floor (registered: signed sums) = {e['floor']}: |sum(L-L')| = {abs(e['signed_L_minus_Lp'])} "
              f"(signed {e['signed_L_minus_Lp']}), |sum(N-N')| = {abs(e['signed_N_minus_Np'])} (signed {e['signed_N_minus_Np']})", "",
              f"per-wish absolute sums (description) = {e['floor_abs']}: sum|L-L'| = {e['abs_L_minus_Lp']}, "
              f"sum|N-N'| = {e['abs_N_minus_Np']}", "",
              md_table(["comparison", "direction", "gap", "meets (registered)", "not separable",
                        "would meet under absolute sums (description)"],
                       [[k, c["direction"], c["gap"], c["meets"], c["not_separable"], c["meets_under_floor_abs"]]
                        for k, c in e["comparisons"].items()]), ""]
    for n in ("M1", "M2", "M3", "transient"):
        t = r["tables"][n]
        L += [f"## {n} per wish", "", md_table(["arm", *wishes, "sum"],
              [[a, *[t["per_wish"][a][w] for w in wishes], t["sum"][a]] for a in ARMS]), ""]
    for nm, tabs in r["subtables"].items():
        for n, t in tabs.items():
            L += [f"## {n}, {nm}-thing wishes", "", md_table(["arm", "sum"], [[a, t["sum"][a]] for a in ARMS]), ""]
    L += ["## Hidden share (M1 - M2) / M1", "", md_table(["arm", "share"], [[a, r["hidden_share"][a]] for a in ARMS]), "",
          "## Colour clips per arm", "", md_table(["arm", "clips"], [[a, r["colour_clips_per_arm"][a]] for a in ARMS]), "",
          "## Guide fate", "", "```", json.dumps(r["guide_fate"]), "```", "",
          f"Promoted: C {r['promoted_sum']['C']}, N {r['promoted_sum']['N']}", "",
          "## grant_shown / price_shown", "", "```", json.dumps(r["grant_shown"]), json.dumps(r["price_shown"]), "```", ""]
    cn = r["counters"]
    L += ["## Camera moved (clips, per counter; description)", "",
          md_table(["arm", *cn], [[a, *[r["camera_moved"][a][n] for n in cn]] for a in MAIN]), "",
          "## Whole-frame altered (clips with an altered event over the whole frame; description)", "",
          md_table(["arm", *[f"{n} {k}" for n in cn for k in ("total", "asked", "unasked")]],
                   [[a, *[r["whole_frame_altered"][a][n][k] for n in cn for k in ("total", "asked", "unasked")]] for a in MAIN]), ""]
    L += ["## Agreement", "", "```", json.dumps(r["agree"], indent=1, default=float), "```", ""]
    if "price" in r:
        p = r["price"]
        L += ["## Price read (M6)", "", md_table(["arm", "yes", "absent", "other"],
              [[a, p["yes_per_arm"][a], p["absent"]["yes_per_arm"][a], p["other"]["yes_per_arm"][a]] for a in ARMS]), "",
              md_table(["arm", *wishes], [[a, *[p["per_wish"][a][w] for w in wishes]] for a in ARMS]), ""]
    return "\n".join(L)
