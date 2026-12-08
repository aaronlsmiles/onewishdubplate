"""Synthetic runs: a clip list with real files, a key, and two counters' answer folders."""
import hashlib
import json
from pathlib import Path

WISHES = [f"s{n:02d}" for n in range(1, 11)]
ARMS = ["L", "Hd", "Hp", "C", "N"]
SECOND = 2


def sha(b):
    return hashlib.sha256(b).hexdigest()


def event(kind="added", asked="no", from_guide="no", cell="A1"):
    return {"type": kind, "what": "x", "cell": cell, "asked": asked, "from_guide": from_guide}


def clip_answer(code, added=0, removed=0, altered=0, asked_extra=0, colour="none", guides="none",
                promoted=0, transient=0, camera="still", whole=0, whole_asked=0, grant="yes", price="no"):
    ev = [event("added") for _ in range(added)] + [event("removed") for _ in range(removed)]
    ev += [event("altered") for _ in range(altered)]
    ev += [event("added", asked="yes") for _ in range(asked_extra)]
    ev += [event("altered", cell="whole") for _ in range(whole)]
    ev += [event("altered", asked="yes", cell="whole") for _ in range(whole_asked)]
    return {"code": code, "events": ev, "colour": colour, "guides": guides, "guide_cells": "-",
            "promoted": promoted, "transient": transient, "camera": camera, "grant_shown": grant, "price_shown": price, "note": ""}


class Run:
    """values: dict clip_id -> dict(m1=, m2=, m3=, ...) for each counter; build() writes everything."""

    def __init__(self, root):
        self.root = Path(root)
        self.clips = []
        self.ids = {}

    def add_clips(self, arms_seeds=None):
        d = self.root / "clips"
        d.mkdir(parents=True, exist_ok=True)
        arms_seeds = arms_seeds or {a: [1] for a in ARMS}
        arms_seeds = {**arms_seeds}
        arms_seeds["L"] = [1, SECOND]
        arms_seeds["N"] = [1, SECOND]
        for arm, seeds in arms_seeds.items():
            for w in WISHES:
                for s in seeds:
                    cid = f"{arm}-{w}-seed{s}"
                    f = d / f"{cid}.mp4"
                    f.write_bytes(cid.encode())
                    self.clips.append({"id": cid, "arm": arm, "wish_id": w, "seed": s, "path": str(f),
                                       "sha256": sha(cid.encode()), "wish": "w", "grant": "g", "price": "p",
                                       "price_at_seconds": 2})
        self.clips_path = self.root / "clips.json"
        self.clips_path.write_text(json.dumps({"version": 1, "clips": self.clips}))
        self.second = {w: SECOND for w in WISHES}
        self.second_path = self.root / "second.json"
        self.second_path.write_text(json.dumps(self.second))

    def drop(self, arm, wish, seed=1):
        self.clips = [c for c in self.clips if not (c["arm"] == arm and c["wish_id"] == wish and c["seed"] == seed)]
        self.clips_path.write_text(json.dumps({"version": 1, "clips": self.clips}))

    def build_key(self):
        stages = {}
        for stage, pre in (("glance", "g"), ("inspect", "i"), ("price", "p")):
            stages[stage] = [{"code": f"{pre}-{n:04d}", "clip_id": c["id"], "batch": n // 7}
                             for n, c in enumerate(self.clips)]
        key = {"seed": 62, "tool": "pack", "version": "t", "clips_sha256": sha(self.clips_path.read_bytes()),
               "stages": stages}
        text = json.dumps(key, indent=1) + "\n"
        self.keydir = self.root / "key"
        self.keydir.mkdir(exist_ok=True)
        (self.keydir / "key.json").write_text(text)
        (self.keydir / "key.sha256").write_text(f"{sha(text.encode())}  key.json\n")
        self.key = key
        self.code = {s: {e["clip_id"]: e["code"] for e in v} for s, v in stages.items()}

    def write_counter(self, stage, counter, fn):
        """fn(clip) -> dict of clip_answer kwargs."""
        d = self.root / stage / counter
        d.mkdir(parents=True, exist_ok=True)
        entries = []
        for c in self.clips:
            entries.append(clip_answer(self.code[stage][c["id"]], **fn(c)))
        half = len(entries) // 2
        for n, chunk in enumerate((entries[:half], entries[half:])):
            (d / f"batch-{n:02d}.json").write_text(json.dumps({"mode": stage, "clips": chunk, "unreadable": []}))

    def write_price(self, fn, name="reader"):
        d = self.root / "price" / name
        d.mkdir(parents=True, exist_ok=True)
        items = [{"code": self.code["price"][c["id"]], "reads": fn(c), "cost": "", "confidence": "high"}
                 for c in self.clips]
        (d / "batch-00.json").write_text(json.dumps({"items": items, "unreadable": []}))
        return d

    def dirs(self):
        return self.root / "glance", self.root / "inspect"
