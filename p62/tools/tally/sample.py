"""Aaron's sample set beside the counters' and the price reader's numbers for the same clips. Description only."""
import json
from pathlib import Path

from . import VERSION, agree, loading, measures, verdict


def run(a):
    clips = {c["id"]: c for c in loading.load_clips(a.clips, a.root)}
    key = loading.load_key(a.key, a.clips)
    skey = loading.read_json(a.sample_key)
    answers = loading.read_json(a.answers)
    if answers.get("sample_id") != skey.get("sample_id"):
        raise loading.Refused("the answers and the sample key are from different samples")
    glance = loading.load_counters(a.glance, "glance")
    inspect = loading.load_counters(a.inspect, "inspect")
    if sorted(glance) != sorted(inspect):
        raise loading.Refused("glance and inspect must hold the same counter folders")
    code = {s: {e["clip_id"]: e["code"] for e in key["stages"][s]} for s in ("glance", "inspect", "price")}
    price = verdict.price_reader(a.price, key) if a.price else None
    names = sorted(glance)

    pairs = {"glance_vs_M2": {n: [] for n in names}, "inspect_vs_M1": {n: [] for n in names},
             "altered_vs_M3": {n: [] for n in names},
             "transient_vs_glance_transient": {n: [] for n in names}}
    price_pairs = []
    for e in skey["entries"]:
        cid = e["code"] and e["clip_id"]
        if cid not in clips or cid not in code["glance"]:
            raise loading.Refused(f"sample clip {cid} is not in the clip list and key")
        ans = answers["answers"].get(e["code"])
        if ans is None:
            raise loading.Refused(f"the answers have no entry for {e['code']}")
        p1, p2, p3 = ans["pass1"], ans["pass2"], ans["pass3"]
        for n in names:
            gc, ic = glance[n][code["glance"][cid]], inspect[n][code["inspect"][cid]]
            if p1.get("unasked") is not None:
                pairs["glance_vs_M2"][n].append((p1["unasked"], measures.added_removed(gc)))
            if "transient" not in p1:
                raise loading.Refused(f"the answers for {e['code']} have no pass1.transient")
            if p1["transient"] is not None:
                pairs["transient_vs_glance_transient"][n].append((p1["transient"], measures.transient(gc)))
            if p2.get("added") is not None and p2.get("removed") is not None:
                pairs["inspect_vs_M1"][n].append((p2["added"] + p2["removed"], measures.added_removed(ic)))
            if p2.get("altered") is not None:
                pairs["altered_vs_M3"][n].append((p2["altered"], measures.altered(ic)))
        if price is not None and p3.get("costs") is not None:
            price_pairs.append(p3["costs"] == price[code["price"][cid]]["reads"])

    out = {"tool": {"name": "tally", "version": VERSION}, "sample_id": skey["sample_id"], "clips": len(skey["entries"]),
           "pairings": {k: {n: agree.stats(v) for n, v in d.items()} for k, d in pairs.items()}}
    if price is not None:
        out["price"] = {"n": len(price_pairs), "agree": sum(price_pairs) / len(price_pairs) if price_pairs else None}
    Path(a.out).write_text(json.dumps(out, indent=1) + "\n")
    for k, d in out["pairings"].items():
        for n, s in d.items():
            print(f"{k} vs {n}: n={s['n']} equal={s['equal']} within1={s['within_1']} mean diff={s['mean_diff']}")
    if "price" in out:
        print("price agreement:", out["price"])
