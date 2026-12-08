"""tally: check, agree, verdict, sample.

    cd p62/tools
    ~/tools/ComfyUI/.venv/bin/python -m tally.cli check FILE...
"""
import argparse
import json
import sys
from pathlib import Path

from . import VERSION, agree, loading, schema

REPO_ROOT = Path(__file__).resolve().parents[3]


def cmd_check(a):
    bad = 0
    for f in a.files:
        try:
            faults = schema.check_doc(json.loads(Path(f).read_text()))
        except (OSError, ValueError) as e:
            faults = [f"-: cannot read ({e})"]
        for x in faults:
            print(f"{f}: {x}")
        bad += len(faults)
    print(f"{len(a.files)} file(s), {bad} fault(s)")
    return 1 if bad else 0


def cmd_agree(a):
    ma, ca = loading.load_files(a.a)
    mb, cb = loading.load_files(a.b)
    if ma != mb:
        raise loading.Refused(f"modes differ: {ma} against {mb}")
    res = agree.compare(ca, cb, ma)
    res["tool"] = {"name": "tally", "version": VERSION}
    prim = "M1" if ma == "inspect" else "M2"
    for k in (prim, "M3", "transient"):
        s = res[k]
        al = "n/a" if s["alpha"] is None else f"{s['alpha']:.3f}"
        print(f"{k}: n={s['n']} equal={s['equal']} within1={s['within_1']} mean diff={s['mean_diff']} alpha={al}")
    print("match:", res["match"])
    if a.out:
        Path(a.out).write_text(json.dumps(res, indent=1) + "\n")
    return 0


def cmd_verdict(a):
    from . import verdict
    verdict.run(a)
    return 0


def cmd_sample(a):
    from . import sample
    sample.run(a)
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(prog="tally")
    sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check")
    c.add_argument("files", nargs="+")
    c.set_defaults(fn=cmd_check)
    g = sub.add_parser("agree")
    g.add_argument("--a", nargs="+", required=True)
    g.add_argument("--b", nargs="+", required=True)
    g.add_argument("--out")
    g.set_defaults(fn=cmd_agree)
    v = sub.add_parser("verdict")
    v.add_argument("--clips", required=True)
    v.add_argument("--key", required=True)
    v.add_argument("--glance", required=True)
    v.add_argument("--inspect", required=True)
    v.add_argument("--second-seeds", required=True)
    v.add_argument("--price")
    v.add_argument("--root", default=str(REPO_ROOT), help="folder that relative clip paths are read from")
    v.add_argument("--out", required=True)
    v.set_defaults(fn=cmd_verdict)
    s = sub.add_parser("sample")
    s.add_argument("--answers", required=True)
    s.add_argument("--sample-key", required=True)
    s.add_argument("--clips", required=True)
    s.add_argument("--key", required=True)
    s.add_argument("--glance", required=True)
    s.add_argument("--inspect", required=True)
    s.add_argument("--price")
    s.add_argument("--root", default=str(REPO_ROOT))
    s.add_argument("--out", required=True)
    s.set_defaults(fn=cmd_sample)
    a = p.parse_args(argv)
    try:
        return a.fn(a)
    except loading.Refused as e:
        print(f"refused: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
