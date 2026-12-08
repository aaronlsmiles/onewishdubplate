"""Reading answer files, keys and clip lists, and the refusals that guard them."""
import hashlib
import json
from pathlib import Path

from . import schema


class Refused(Exception):
    pass


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_json(path):
    return json.loads(Path(path).read_text())


def load_files(files, kind="counter"):
    """-> (mode or None, {code: entry}) merged over one counter's batch files; refuses a bad shape."""
    mode, out = None, {}
    for f in files:
        doc = read_json(f)
        faults = schema.check_doc(doc)
        if faults or schema.kind(doc) != kind:
            raise Refused(f"{f}: " + ("; ".join(faults) if faults else f"not a {kind} answer"))
        if kind == "counter":
            if mode not in (None, doc["mode"]):
                raise Refused(f"{f}: mixes glance and inspect answers")
            mode = doc["mode"]
        for e in doc["clips" if kind == "counter" else "items"]:
            if e["code"] in out:
                raise Refused(f"{f}: code {e['code']} answered twice")
            out[e["code"]] = e
    return mode, out


def load_counters(root, mode):
    """root holds one folder per counter, each with batch-NN.json files. -> {counter: {code: clip}}"""
    root = Path(root)
    folders = sorted(p for p in root.iterdir() if p.is_dir())
    out = {}
    for p in folders:
        files = sorted(p.glob("batch-*.json"))
        if not files:
            raise Refused(f"{p}: no batch-NN.json files")
        m, clips = load_files(files)
        if m != mode:
            raise Refused(f"{p}: holds {m} answers, expected {mode}")
        out[p.name] = clips
    return out


def load_key(key_path, clips_path):
    key_path = Path(key_path)
    text = key_path.read_text()
    sums = key_path.parent / "key.sha256"
    if not sums.exists() or sums.read_text().split()[0] != hashlib.sha256(text.encode()).hexdigest():
        raise Refused("key.json does not match key.sha256")
    key = json.loads(text)
    if key.get("clips_sha256") != sha256_file(clips_path):
        raise Refused("the clip list is not the one the key was made from")
    return key


def load_clips(clips_path, root=None, check_files=True):
    lst = read_json(clips_path)
    clips = lst["clips"]
    if check_files:
        for c in clips:
            p = Path(c["path"])
            if not p.is_absolute():
                p = Path(root or Path.cwd()) / p
            if not p.exists() or sha256_file(p) != c["sha256"]:
                raise Refused(f"clip {c['id']} no longer matches the list's sha256")
    return clips
