"""Every number and quoted wish, price or law title the film's captions use, read from world/world.json and laws.md.

The ledger is a port of engine/src/ledger.ts (reading B: a contradicted standing charge stops ticking at the fork wish),
cross-checked in test_facts.py against the branch totals the world itself records and the finding line on the page.
Captions in edl.json are templates over `facts()`; edit.py refuses a caption with an unresolved field.
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORLD = ROOT / "world" / "world.json"
LAWS = ROOT / "laws.md"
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
