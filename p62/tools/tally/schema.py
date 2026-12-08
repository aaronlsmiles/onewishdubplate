"""Shape checks for a counter's answer and a price reader's answer."""
import re

TYPES = {"added", "removed", "altered"}
CELLS = {f"{r}{c}" for r in "ABC" for c in "123"} | {"whole", "-"}
YN = {"yes", "no"}
COLOUR = {"none", "asked", "part", "whole"}
GUIDES = {"none", "kept", "drifted", "erased", "cannot tell"}
CAMERA = {"still", "moved"}
SHOWN = {"yes", "partly", "no", "cannot tell"}
CONFIDENCE = {"low", "medium", "high"}
GUIDE_CELLS = re.compile(r"^[nkdep]{9}$")


def _whole(v):
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0


def _enum(faults, code, name, v, allowed):
    if v not in allowed:
        faults.append(f"{code}: {name} is {v!r}, expected one of {sorted(allowed)}")


def _clip(c, faults, seen):
    code = c.get("code") if isinstance(c, dict) else None
    if not isinstance(code, str) or not code:
        faults.append(f"{code!r}: clip has no code")
        return
    if code in seen:
        faults.append(f"{code}: code appears twice")
    seen.add(code)
    for k in ("events", "colour", "guides", "guide_cells", "promoted", "transient", "camera", "grant_shown", "price_shown", "note"):
        if k not in c:
            faults.append(f"{code}: missing {k}")
    if not isinstance(c.get("events"), list):
        faults.append(f"{code}: events is not a list")
    else:
        for n, e in enumerate(c["events"]):
            if not isinstance(e, dict):
                faults.append(f"{code}: event {n} is not an object")
                continue
            _enum(faults, code, f"event {n} type", e.get("type"), TYPES)
            _enum(faults, code, f"event {n} cell", e.get("cell"), CELLS)
            _enum(faults, code, f"event {n} asked", e.get("asked"), YN)
            _enum(faults, code, f"event {n} from_guide", e.get("from_guide"), YN)
            if not isinstance(e.get("what"), str):
                faults.append(f"{code}: event {n} what is not text")
    if "colour" in c:
        _enum(faults, code, "colour", c["colour"], COLOUR)
    if "guides" in c:
        _enum(faults, code, "guides", c["guides"], GUIDES)
    if "camera" in c:
        _enum(faults, code, "camera", c["camera"], CAMERA)
    for k in ("grant_shown", "price_shown"):
        if k in c:
            _enum(faults, code, k, c[k], SHOWN)
    if "guide_cells" in c:
        g = c["guide_cells"]
        if not (g == "-" or (isinstance(g, str) and GUIDE_CELLS.match(g))):
            faults.append(f"{code}: guide_cells is {g!r}, expected nine letters from n k d e p, or '-'")
    for k in ("promoted", "transient"):
        if k in c and not _whole(c[k]):
            faults.append(f"{code}: {k} is {c[k]!r}, expected a whole number >= 0")


def _item(it, faults, seen):
    code = it.get("code") if isinstance(it, dict) else None
    if not isinstance(code, str) or not code:
        faults.append(f"{code!r}: item has no code")
        return
    if code in seen:
        faults.append(f"{code}: code appears twice")
    seen.add(code)
    _enum(faults, code, "reads", it.get("reads"), YN)
    _enum(faults, code, "confidence", it.get("confidence"), CONFIDENCE)
    if not isinstance(it.get("cost"), str):
        faults.append(f"{code}: cost is not text")


def kind(doc):
    if isinstance(doc, dict) and "items" in doc:
        return "price"
    if isinstance(doc, dict) and "clips" in doc:
        return "counter"
    return None


def check_doc(doc):
    faults = []
    k = kind(doc)
    if k is None:
        return ["-: neither 'clips' nor 'items' at the top level"]
    seen = set()
    if k == "counter":
        _enum(faults, "-", "mode", doc.get("mode"), {"glance", "inspect"})
        if not isinstance(doc["clips"], list):
            return faults + ["-: clips is not a list"]
        for c in doc["clips"]:
            _clip(c, faults, seen)
    else:
        if not isinstance(doc["items"], list):
            return faults + ["-: items is not a list"]
        for it in doc["items"]:
            _item(it, faults, seen)
    if not isinstance(doc.get("unreadable", []), list):
        faults.append("-: unreadable is not a list")
    return faults
