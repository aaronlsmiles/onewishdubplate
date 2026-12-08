"""Build Aaron's blind sample page.

    cd p62/tools
    ~/tools/ComfyUI/.venv/bin/python -m sample.build build --clips LIST --seed 62 --brief BRIEF --keydir KEYDIR --out OUT
"""
import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path

from pack import frames, streams
from pack.build import Refused as PackRefused
from pack.build import dump, load_clips, sha256_file

from . import VERSION, page
from . import selection as select

Refused = (select.Refused, PackRefused)


def cmd_build(a):
    kd, out = Path(a.keydir), Path(a.out)
    if (kd / "sample-key.json").exists() or (kd / "sample-key.sha256").exists():
        raise select.Refused(f"{kd} already holds a sample key; it is never overwritten")
    if out.exists() and any(out.iterdir()):
        raise select.Refused(f"{out} is not empty")
    clips = load_clips(a.clips)
    clips_sha = sha256_file(a.clips)
    first = json.loads(Path(a.first_seeds).read_text()) if a.first_seeds else None
    chosen = select.choose(clips, a.seed, arms=a.arms, count=a.count, first_seeds=first)
    for c in chosen:
        if sha256_file(c["path"]) != c["sha256"]:
            raise select.Refused(f"clip file changed since it was listed: {c['id']}")
    used = set()
    coded = [(streams.draw_code(a.seed, "s", k, used), c) for k, c in enumerate(chosen)]
    sample_id = "smp-" + hashlib.sha256(f"{a.seed}:{clips_sha}:{VERSION}:{a.arms}:{a.count}".encode()).hexdigest()[:10]
    codes = [code for code, _ in coded]
    doc = {"tool": "sample", "version": VERSION, "sample_id": sample_id,
           "clips": [{"code": code, "wish": c["wish"], "grant": c["grant"], "price": c["price"]} for code, c in coded],
           "orders": {f"pass{n}": streams.shuffled(codes, a.seed, f"pass{n}") for n in (1, 2, 3)}}
    media = out / "media"
    media.mkdir(parents=True)
    for code, c in coded:
        shutil.copyfile(c["path"], media / f"{code}.mp4")
        n, _ = frames.probe(c["path"])
        got = frames.frames_at(c["path"], [0, n - 1])
        from PIL import Image
        frames.save_png(Image.fromarray(got[0]), media / f"{code}-start.png")
        frames.save_png(Image.fromarray(got[n - 1]), media / f"{code}-end.png")
    (out / "sample.json").write_text(dump(doc))
    (out / "index.html").write_text(page.render(doc, Path(a.brief).read_text()))
    key = {"seed": a.seed, "tool": "sample", "version": VERSION, "sample_id": sample_id, "clips_sha256": clips_sha,
           "entries": [{"code": code, "clip_id": c["id"], "arm": c["arm"], "wish_id": c["wish_id"], "seed": c["seed"]}
                       for code, c in coded]}
    kd.mkdir(parents=True, exist_ok=True)
    text = dump(key)
    (kd / "sample-key.json").write_text(text)
    (kd / "sample-key.sha256").write_text(f"{hashlib.sha256(text.encode()).hexdigest()}  sample-key.json\n")
    print(f"sample {sample_id}: {len(coded)} clips in {out}")
    print(f"serve with: python3 -m http.server 8062 --directory {out}")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="sample")
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build")
    b.add_argument("--clips", required=True)
    b.add_argument("--seed", type=int, required=True)
    b.add_argument("--brief", required=True)
    b.add_argument("--keydir", required=True)
    b.add_argument("--out", required=True)
    b.add_argument("--first-seeds", help="JSON map of wish id to its first seed")
    b.add_argument("--arms", default="main", choices=["main", "cal"])
    b.add_argument("--count", type=int)
    a = ap.parse_args(argv)
    try:
        cmd_build(a)
    except Refused as e:
        print(f"refused: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
