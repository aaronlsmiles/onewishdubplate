"""Every number and quoted wish, price or law title the film's captions and the thesis use, read from world/world.json, laws.md,
the Gates table in STATUS.md and the Runway spend log.

The ledger is a port of engine/src/ledger.ts (reading B: a contradicted standing charge stops ticking at the fork wish),
cross-checked in test_facts.py against the branch totals the world itself records and the finding line on the page.
Captions in edl.json are templates over `facts()`; edit.py refuses a caption with an unresolved field.
THESIS.md's figures are mapped to these functions, and held, in test_thesis_facts.py.
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORLD = ROOT / "world" / "world.json"
LAWS = ROOT / "laws.md"
STATUS = ROOT / "STATUS.md"
SPEND_LOG = ROOT / "runs" / "runway-calls.jsonl"
CLIPS = ROOT / "world" / "clips"


def load_world(path=WORLD):
    return json.loads(pathlib.Path(path).read_text())


def node(world, nid):
    return next(n for n in world["nodes"] if n["id"] == nid)


def history(world, nid):
    """The chain from the first wish to `nid`, following parents."""
    chain = []
    cur = node(world, nid)
    while cur:
        chain.append(cur)
        cur = node(world, cur["parent"]) if cur.get("parent") else None
    return chain[::-1]


def ledger_at(world, nid):
    """Wishes, standing prices and charge-wishes on the branch's history up to and including `nid`."""
    hist = history(world, nid)
    stop = {}
    for i, n in enumerate(hist):
        c = n["arbiter"]["contradicts"]
        if c is not None and c not in stop:
            stop[c] = i
    standing = charge = 0
    for i, n in enumerate(hist):
        if n["arbiter"]["debt"]["kind"] != "standing":
            continue
        s = stop.get(n["id"])
        if s is None:
            standing += 1
        charge += max(0, (s if s is not None else len(hist)) - i - 1)
    return {"wishes": len(hist), "standing": standing, "charge_wishes": charge}


def trunk_head(world):
    """The last wish on the trunk."""
    return max((n for n in world["nodes"] if n["branch"] == "trunk"), key=lambda n: n["order"])


def laws(path=LAWS):
    """The four law titles, as laws.md gives them ('Witness', 'Nearest', ...)."""
    return re.findall(r"^\d\. (.+?)\.\s", pathlib.Path(path).read_text(), re.M)


def _uniform(values, what):
    vals = set(values)
    if len(vals) != 1:
        raise ValueError(f"{what} is not the same for every wish: {sorted(vals)}")
    return vals.pop()


def counts(world):
    """How many wishes, of which kind, and how many clips, as the thesis states them.

    `blank` is the wishes whose payer the arbiter read as "nearest": the wish itself named none (wish.paid_by is null on
    every node, so the arbiter's fields.paid_by is the record of who was named).
    """
    nodes = world["nodes"]
    return {
        "wishes": len(nodes),
        "seed": sum(n["source"] == "seed" for n in nodes),
        "visitor": sum(n["source"] == "visitor" for n in nodes),
        "blank": sum(n["arbiter"]["fields"]["paid_by"] == "nearest" for n in nodes),
        "forks": sum(n["arbiter"]["verdict"] == "fork" for n in nodes),
        "lanes_per_wish": _uniform((len(n["lanes"]) for n in nodes), "the number of lanes"),
        "clips": sum(1 for n in nodes for lane in n["lanes"].values() if lane.get("final")),
        "clips_per_wish": _uniform((sum(1 for lane in n["lanes"].values() if lane.get("final")) for n in nodes), "the number of final clips"),
    }


def credits(world):
    """Render credits the world records: every lane's probe and final (Clip.credits is cumulative per slot, regenerations included)."""
    out = {"probe": 0, "final": 0}
    for n in world["nodes"]:
        for lane in n["lanes"].values():
            for kind in out:
                if lane.get(kind):
                    out[kind] += lane[kind]["credits"]
    out["total"] = out["probe"] + out["final"]
    return out


def spend_log(path=SPEND_LOG):
    """Render credits by clip kind, from the spend log: `cost_credits` on each `final` row whose `pre` row (same call_id) is labelled `render:`.

    The eval clip and anything else not labelled `render:` are left out: the thesis counts the world's own clips.
    """
    rows = [json.loads(line) for line in pathlib.Path(path).read_text().splitlines() if line.strip()]
    pre = {r["call_id"]: r for r in rows if r["event"] == "pre"}
    out = {"probe": 0, "final": 0}
    for r in rows:
        if r["event"] != "final":
            continue
        p = pre[r["call_id"]]
        if p["label"].startswith("render:"):
            out[p["meta"]["kind"]] += r["cost_credits"] or 0
    out["total"] = out["probe"] + out["final"]
    return out


def gates(path=STATUS):
    """The `## Gates` table in STATUS.md: {gate: {"date", "result", + "author"/"rater"/"gate_f" as (marks, out_of) where the result gives them}}.

    The marks are the author's and the blind rater's reads at Gate P ("author 5 of 10, blind Claude rater 7 of 10") and Gate F's
    headline ("**Gate F: 9 of 10**"). A gate named twice is an error: the key is the first cell as written ("P", "P (last)").
    """
    text = pathlib.Path(path).read_text()
    m = re.search(r"^## Gates\n(.*?)(?=^## |\Z)", text, re.M | re.S)
    if not m:
        raise ValueError("STATUS.md has no '## Gates' section")
    out = {}
    for line in m.group(1).splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if not line.startswith("|") or len(cells) != 3 or cells[0] == "Gate" or set(cells[0]) <= set("-: "):
            continue
        gate, date, result = cells
        if gate in out:
            raise ValueError(f"Gate {gate} appears twice in STATUS.md")
        row = {"date": date, "result": result}
        for key, pat in (("author", r"author (\d+) of (\d+)"), ("rater", r"rater (\d+) of (\d+)"), ("gate_f", r"Gate F: (\d+) of (\d+)")):
            hit = re.search(pat, result, re.I)
            if hit:
                row[key] = (int(hit.group(1)), int(hit.group(2)))
        out[gate] = row
    return out


def kill_rule(path=STATUS):
    """Gate P's kill rule from the frozen criteria: "fewer than 6 of 10 ..." -> (6, 10)."""
    m = re.search(r"\*\*Kill rule:\*\* at Gate P, fewer than (\d+) of (\d+)", pathlib.Path(path).read_text())
    if not m:
        raise ValueError("STATUS.md has no kill rule ('fewer than N of M')")
    return int(m.group(1)), int(m.group(2))


def final_path(world, nid, lane):
    return ROOT / node(world, nid)["lanes"][lane]["final"]["path"]


def facts(world=None):
    """Flat dict the caption templates format against, e.g. "{n002[wishes]}" or "{trunk[standing]}"."""
    w = world or load_world()
    out = {}
    head = trunk_head(w)
    out["trunk"] = ledger_at(w, head["id"])
    # billed N times on the page = charge-wishes of the trunk
    out["trunk"]["billed"] = out["trunk"]["charge_wishes"]
    for n in w["nodes"]:
        a = n["arbiter"]
        out[n["id"]] = {
            **ledger_at(w, n["id"]),
            "wish": n["wish"]["text"],
            "price_at": a["price"]["at_seconds"],
            "price_text": a["price"]["text"],
            "taken_from": a["price"]["taken_from"],
            "verdict": a["verdict"],
            "debt": a["debt"]["kind"],
            "contradicts": a["contradicts"],
        }
    out["laws"] = laws()
    out["laws_line"] = " ".join(t + "." for t in out["laws"])
    return out


if __name__ == "__main__":
    print(json.dumps(facts(), indent=1))
