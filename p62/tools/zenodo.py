"""P62's Zenodo record: one draft, its files, its metadata, then the publish.

    op run --env-file=<zenodo env> -- python3 p62/tools/zenodo.py draft
    op run --env-file=<zenodo env> -- python3 p62/tools/zenodo.py upload <file>...
    op run --env-file=<zenodo env> -- python3 p62/tools/zenodo.py meta
    op run --env-file=<zenodo env> -- python3 p62/tools/zenodo.py check
    op run --env-file=<zenodo env> -- python3 p62/tools/zenodo.py publish

    op run --env-file=<zenodo env> -- python3 p62/tools/zenodo.py newversion   # a draft from the published record, its old files taken off

The draft's id and reserved DOI are kept in p62/zenodo/deposit.json, so the README can carry the DOI before anything is
published. `upload` refuses a file whose md5 on Zenodo differs from the local one; `publish` runs `check` first and refuses
unless every local file is on the draft with the same md5 and nothing else is.
"""
import hashlib
import json
import os
import sys
import urllib.request
from pathlib import Path

API = "https://zenodo.org/api/deposit/depositions"
HERE = Path(__file__).resolve().parents[1] / "zenodo"
STATE = HERE / "deposit.json"
META = HERE / "metadata.json"


def call(method, url, body=None, data=None, ctype="application/json"):
    headers = {"Authorization": f"Bearer {os.environ['ZENODO_TOKEN']}"}
    if body is not None:
        data, headers["Content-Type"] = json.dumps(body).encode(), ctype
    elif data is not None:
        headers["Content-Type"] = "application/octet-stream"
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {url.split('?')[0]} -> {e.code}: {e.read().decode()[:600]}")


def md5(p: Path) -> str:
    h = hashlib.md5()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def state():
    if not STATE.exists():
        sys.exit("no draft yet: run `draft` first")
    return json.loads(STATE.read_text())


def cmd_draft():
    if STATE.exists():
        sys.exit(f"a draft is already recorded in {STATE}; not making another")
    d = call("POST", API, body={"metadata": {"prereserve_doi": True}})
    s = {"id": d["id"], "doi": d["metadata"]["prereserve_doi"]["doi"], "bucket": d["links"]["bucket"], "files": {}}
    STATE.write_text(json.dumps(s, indent=1) + "\n")
    print(f"draft {s['id']}, reserved DOI {s['doi']}")


def cmd_newversion():
    s = state()
    if "published" not in s:
        sys.exit("the recorded draft is not published yet: finish it first")
    d = call("POST", f"{API}/{s['id']}/actions/newversion")
    new = call("GET", d["links"]["latest_draft"])
    if new["id"] == s["id"] or new.get("submitted"):
        sys.exit("STOP: Zenodo gave no new draft")
    for f in new.get("files", []):
        call("DELETE", f"{API}/{new['id']}/files/{f['id']}")
    n = {"id": new["id"], "doi": new["metadata"]["prereserve_doi"]["doi"], "bucket": new["links"]["bucket"], "files": {},
         "previous": s.get("previous", []) + [s["published"]]}
    STATE.write_text(json.dumps(n, indent=1) + "\n")
    print(f"draft {n['id']}, reserved DOI {n['doi']}, after {s['doi']}")


def cmd_upload(paths):
    s = state()
    for a in paths:
        p = Path(a)
        with open(p, "rb") as f:
            r = call("PUT", f"{s['bucket']}/{p.name}", data=f.read())
        remote, local = r.get("checksum", "").removeprefix("md5:"), md5(p)
        if remote != local:
            sys.exit(f"STOP: {p.name} md5 on Zenodo {remote} differs from local {local}")
        s["files"][p.name] = {"path": str(p), "bytes": p.stat().st_size, "md5": local}
        STATE.write_text(json.dumps(s, indent=1) + "\n")
        print(f"uploaded {p.name} {p.stat().st_size} bytes md5 {local}")


def cmd_meta():
    s = state()
    meta = json.loads(META.read_text())
    meta["doi"] = s["doi"]
    call("PUT", f"{API}/{s['id']}", body={"metadata": meta})
    print(f"metadata set on draft {s['id']}: {meta['title']}")


def cmd_check() -> bool:
    s = state()
    d = call("GET", f"{API}/{s['id']}")
    remote = {f["filename"]: f["checksum"] for f in d.get("files", [])}
    ok = set(remote) == set(s["files"])
    for name, f in s["files"].items():
        local = md5(Path(f["path"]))
        good = remote.get(name) == local == f["md5"]
        ok &= good
        print(f"{'PASS' if good else 'FAIL'} {name} local {local} zenodo {remote.get(name)}")
    for extra in set(remote) - set(s["files"]):
        print(f"FAIL {extra} is on the draft but not in the record list")
    print(f"title: {d['metadata'].get('title')}; doi: {d['metadata'].get('doi') or s['doi']}; licence: {d['metadata'].get('license')}")
    return ok


def cmd_publish():
    if not cmd_check():
        sys.exit("STOP: the draft does not match the local files; nothing published")
    s = state()
    d = call("POST", f"{API}/{s['id']}/actions/publish")
    s["published"] = {"doi": d["doi"], "record": d["links"].get("record_html") or d["links"].get("html"), "date": d["metadata"]["publication_date"]}
    STATE.write_text(json.dumps(s, indent=1) + "\n")
    print(f"published {d['doi']}")


if __name__ == "__main__":
    cmd, rest = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    if cmd == "draft":
        cmd_draft()
    elif cmd == "newversion":
        cmd_newversion()
    elif cmd == "upload" and rest:
        cmd_upload(rest)
    elif cmd == "meta":
        cmd_meta()
    elif cmd == "check":
        sys.exit(0 if cmd_check() else 1)
    elif cmd == "publish":
        cmd_publish()
    else:
        sys.exit(__doc__)
