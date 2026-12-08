"""Build P62's counting packs.

    cd p62/tools
    ~/tools/ComfyUI/.venv/bin/python -m pack.build key --clips LIST --seed 62 --out KEYDIR
    ~/tools/ComfyUI/.venv/bin/python -m pack.build glance --clips LIST --key KEYDIR/key.json --brief BRIEF --out OUT
"""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

from . import VERSION, frames, streams

STAGES = ("glance", "inspect", "price")
PREFIX = {"glance": "g", "inspect": "i", "price": "p"}
ROWS = "ABC"


class Refused(Exception):
    pass


def sha256_file(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def dump(obj):
    return json.dumps(obj, indent=1, sort_keys=True, ensure_ascii=False) + "\n"


REPO = Path(__file__).resolve().parents[3]


def resolve(path):
    """Listed paths are absolute (calibration) or relative to the repo root (the real run)."""
    p = Path(path)
    return p if p.is_absolute() else REPO / p


def load_clips(path):
    doc = json.loads(Path(path).read_text())
    for c in doc["clips"]:
        c["listed_path"] = c["path"]
        c["path"] = str(resolve(c["path"]))
    ids = [c["id"] for c in doc["clips"]]
    if len(set(ids)) != len(ids):
        raise Refused("clip ids are not unique")
    return doc["clips"]


def make_key(clips, clips_sha, seed, sizes):
    used = set()
    stages = {}
    for stage in STAGES:
        order = streams.shuffled([c["id"] for c in clips], seed, stage)
        stages[stage] = [{"code": streams.draw_code(seed, PREFIX[stage], k, used), "clip_id": cid,
                          "batch": k // sizes[stage] + 1} for k, cid in enumerate(order)]
    return {"seed": seed, "tool": "pack", "version": VERSION, "clips_sha256": clips_sha,
            "batch_sizes": sizes, "stages": stages}


def cmd_key(a):
    out = Path(a.out)
    if (out / "key.json").exists() or (out / "key.sha256").exists():
        raise Refused(f"{out} already holds a key; it is never overwritten")
    clips = load_clips(a.clips)
    key = make_key(clips, sha256_file(a.clips), a.seed,
                   {"glance": a.glance_batch, "inspect": a.inspect_batch, "price": a.price_batch})
    out.mkdir(parents=True, exist_ok=True)
    text = dump(key)
    (out / "key.json").write_text(text)
    (out / "key.sha256").write_text(f"{hashlib.sha256(text.encode()).hexdigest()}  key.json\n")
    print(f"key: {sum(len(v) for v in key['stages'].values())} codes in {out}")


def load_key(path, clips_path):
    path = Path(path)
    text = path.read_text()
    recorded = (path.parent / "key.sha256").read_text().split()[0] if (path.parent / "key.sha256").exists() else None
    if recorded != hashlib.sha256(text.encode()).hexdigest():
        raise Refused("key.json does not match key.sha256")
    key = json.loads(text)
    if key["clips_sha256"] != sha256_file(clips_path):
        raise Refused("the clip list is not the one the key was made from")
    return key


def batches_of(key, stage):
    out = {}
    for e in key["stages"][stage]:
        out.setdefault(e["batch"], []).append(e)
    return dict(sorted(out.items()))


def check_clip_files(by_id):
    for c in by_id.values():
        if sha256_file(c["path"]) != c["sha256"]:
            raise Refused(f"clip file changed since it was listed: {c['id']}")


def one_line(text):
    return " ".join(str(text).split())


def start_batch(out, no, brief, examples):
    d = Path(out) / f"batch-{no:02d}"
    d.mkdir(parents=True)
    shutil.copyfile(brief, d / "brief.md")
    if examples:
        shutil.copytree(examples, d / "examples")
    return d


def refuse_if_built(out):
    if Path(out).exists() and any(Path(out).glob("batch-*")):
        raise Refused(f"{out} already holds batches; build into an empty folder")


def pack_context(a):
    clips = load_clips(a.clips)
    by_id = {c["id"]: c for c in clips}
    key = load_key(a.key, a.clips)
    check_clip_files(by_id)
    refuse_if_built(a.out)
    return by_id, key


def cmd_glance(a):
    by_id, key = pack_context(a)
    for no, entries in batches_of(key, "glance").items():
        d = start_batch(a.out, no, a.brief, a.examples)
        blocks = []
        for e in entries:
            c = by_id[e["clip_id"]]
            n, _ = frames.probe(c["path"])
            got = frames.frames_at(c["path"], frames.strip_indices(n))
            frames.save_png(frames.glance_strip([got[i] for i in frames.strip_indices(n)]), d / f"{e['code']}.png")
            blocks.append(f"## {e['code']}\n\nStrip: {e['code']}.png\n\nWish: {one_line(c['wish'])}\n"
                          f"Grant: {one_line(c['grant'])}\nPrice: {one_line(c['price'])}\n")
        (d / "items.md").write_text("\n".join(blocks))
    print(f"glance: {len(key['stages']['glance'])} strips in {a.out}")


def check_glance_results(results, key):
    """Inspect starts only from glance counts that are complete for two counters and committed."""
    results = Path(results)
    counters = sorted(p for p in results.iterdir() if p.is_dir() and not p.name.startswith(".")) if results.is_dir() else []
    if len(counters) < 2:
        raise Refused("inspect needs the glance results of at least two counters")
    need = {e["code"] for e in key["stages"]["glance"]}
    for cdir in counters:
        seen = set()
        for f in sorted(cdir.glob("batch-*.json")):
            doc = json.loads(f.read_text())
            seen |= {c["code"] for c in doc.get("clips", [])} | set(doc.get("unreadable", []))
        if need - seen:
            raise Refused(f"{cdir.name} has not answered every glance code ({len(need - seen)} missing)")
    git = lambda *args: subprocess.run(["git", *args], cwd=results, capture_output=True, text=True)
    st = git("status", "--porcelain", "--", ".")
    if st.returncode != 0:
        raise Refused("the glance results are not in a git repository")
    if st.stdout.strip():
        raise Refused("the glance results are not committed")
    for cdir in counters:
        for f in cdir.glob("batch-*.json"):
            if git("ls-files", "--error-unmatch", "--", str(f)).returncode != 0:
                raise Refused(f"{f.name} in {cdir.name} is not tracked by git")


def cmd_inspect(a):
    by_id, key = pack_context(a)
    check_glance_results(a.glance_results, key)
    for no, entries in batches_of(key, "inspect").items():
        d = start_batch(a.out, no, a.brief, a.examples)
        blocks = []
        for e in entries:
            c = by_id[e["clip_id"]]
            n, _ = frames.probe(c["path"])
            got = frames.frames_at(c["path"], [0, n - 1])
            names = []
            for row in range(3):
                name = f"{e['code']}-row{ROWS[row]}.png"
                frames.save_png(frames.row_image(got[0], got[n - 1], row), d / name)
                names.append(name)
            blocks.append(f"## {e['code']}\n\nRows: {', '.join(names)}\n\nWish: {one_line(c['wish'])}\n"
                          f"Grant: {one_line(c['grant'])}\nPrice: {one_line(c['price'])}\n")
        (d / "items.md").write_text("\n".join(blocks))
    print(f"inspect: {len(key['stages']['inspect'])} clips in {a.out}")


def cmd_price(a):
    by_id, key = pack_context(a)
    for no, entries in batches_of(key, "price").items():
        d = start_batch(a.out, no, a.brief, None)
        blocks = []
        for e in entries:
            c = by_id[e["clip_id"]]
            n, fps = frames.probe(c["path"])
            idx = frames.price_indices(n, fps)
            got = frames.frames_at(c["path"], idx)
            frames.save_png(frames.price_grid([got[i] for i in idx]), d / f"{e['code']}.png")
            blocks.append(f"## {e['code']}\n\nGrid: {e['code']}.png\n\nWish: {one_line(c['wish'])}\n")
        (d / "items.md").write_text("\n".join(blocks))
    print(f"price: {len(key['stages']['price'])} grids in {a.out}")


def leak_patterns(clips):
    """What a counter must never see: arm names as words, clip ids, seeds, source paths."""
    arms = sorted({c["arm"] for c in clips})
    pats = [("arm name", re.compile(r"(?<![A-Za-z0-9])(" + "|".join(re.escape(x) for x in arms) + r")(?![A-Za-z0-9])"))]
    pats.append(("seed", re.compile(r"seed[ _=-]?\d", re.I)))
    for c in clips:
        for label, needle in (("clip id", c["id"]), ("source path", c["path"]), ("source path", c["listed_path"]), ("source file", Path(c["path"]).name)):
            pats.append((label, re.compile(re.escape(needle))))
        if c.get("seed"):
            pats.append(("seed", re.compile(r"(?<!\d)" + re.escape(str(c["seed"])) + r"(?!\d)")))
    return pats


def cmd_verify(a):
    clips = load_clips(a.clips)
    key = load_key(a.key, a.clips)
    pats = leak_patterns(clips)
    brief_hashes = {sha256_file(b) for b in a.brief}
    out = Path(a.out)
    problems = []
    seen = {}
    for bdir in sorted(p for p in out.rglob("batch-*") if p.is_dir()):
        items = bdir / "items.md"
        codes = re.findall(r"^## (\S+)$", items.read_text(), re.M) if items.exists() else []
        if not codes:
            problems.append(f"{bdir}: no items.md codes")
            continue
        stage = next(s for s, p in PREFIX.items() if codes[0].startswith(p + "-"))
        batch_no = int(bdir.name.split("-")[1])
        expect = {e["code"] for e in batches_of(key, stage).get(batch_no, [])}
        if set(codes) != expect:
            problems.append(f"{bdir}: codes do not match the key's batch")
        for code in codes:
            files = {"glance": [f"{code}.png"], "inspect": [f"{code}-row{r}.png" for r in ROWS], "price": [f"{code}.png"]}[stage]
            for f in files:
                if not (bdir / f).exists():
                    problems.append(f"{bdir}: missing {f}")
        seen.setdefault(stage, set()).update(codes)
        if not (bdir / "brief.md").exists() or sha256_file(bdir / "brief.md") not in brief_hashes:
            problems.append(f"{bdir}: brief.md does not match the brief")
        for p in sorted(bdir.rglob("*")):
            texts = [str(p.relative_to(bdir))]
            if p.is_file() and p.suffix in (".md", ".json", ".txt"):
                texts.append(p.read_text(errors="replace"))
            for label, rx in pats:
                for t in texts:
                    if rx.search(t):
                        problems.append(f"{p}: leaks a {label}")
                        break
    for stage, codes in seen.items():
        missing = {e["code"] for e in key["stages"][stage]} - codes
        if missing:
            problems.append(f"{stage}: {len(missing)} key codes have no files")
    if problems:
        print("verify FAILED")
        for line in dict.fromkeys(problems):
            print(" ", line)
        return 1
    print(f"verify ok: {', '.join(f'{s} {len(c)} codes' for s, c in sorted(seen.items()))}")
    return 0


def cmd_clips(a):
    root = Path(a.root)
    doc = json.loads(Path(a.answers).read_text())
    clips = []
    for ans in doc["answers"]:
        for arm_dir in sorted(p for p in (root / a.clips_dir).iterdir() if p.is_dir()):
            for f in sorted(arm_dir.glob(f"{ans['seed']}-seed*.mp4")):
                seed = int(re.search(r"-seed(\d+)\.mp4$", f.name).group(1))
                clips.append({"id": f"{arm_dir.name}-{ans['seed']}-seed{seed}", "arm": arm_dir.name,
                              "wish_id": ans["seed"], "seed": seed, "path": str(f.relative_to(root)),
                              "sha256": sha256_file(f), "wish": ans["wish"]["text"],
                              "grant": ans["answer"]["grant"]["text"], "price": ans["answer"]["price"]["text"],
                              "price_at_seconds": ans["price_at_seconds"]})
    Path(a.out).write_text(dump({"version": 1, "clips": clips}))
    print(f"clips: {len(clips)} listed in {a.out}")


def main(argv=None):
    here = REPO
    ap = argparse.ArgumentParser(prog="pack")
    sub = ap.add_subparsers(dest="cmd", required=True)
    k = sub.add_parser("key")
    k.add_argument("--clips", required=True)
    k.add_argument("--seed", type=int, required=True)
    k.add_argument("--out", required=True)
    k.add_argument("--glance-batch", type=int, default=14)
    k.add_argument("--inspect-batch", type=int, default=7)
    k.add_argument("--price-batch", type=int, default=14)
    for name in ("glance", "inspect", "price"):
        p = sub.add_parser(name)
        p.add_argument("--clips", required=True)
        p.add_argument("--key", required=True)
        p.add_argument("--brief", required=True)
        p.add_argument("--out", required=True)
        if name != "price":
            p.add_argument("--examples")
        if name == "inspect":
            p.add_argument("--glance-results", required=True)
    v = sub.add_parser("verify")
    v.add_argument("--clips", required=True)
    v.add_argument("--key", required=True)
    v.add_argument("--out", required=True)
    v.add_argument("--brief", action="append", required=True)
    c = sub.add_parser("clips")
    c.add_argument("--answers", default=str(here / "p62/runs/swap/swap-answers.json"))
    c.add_argument("--clips-dir", default="p62/runs/clips")
    c.add_argument("--root", default=str(here))
    c.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    try:
        if a.cmd == "verify":
            return cmd_verify(a)
        {"key": cmd_key, "glance": cmd_glance, "inspect": cmd_inspect, "price": cmd_price, "clips": cmd_clips}[a.cmd](a)
    except Refused as e:
        print(f"refused: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
