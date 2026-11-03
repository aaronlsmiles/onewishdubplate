"""Mirror world/clips/*.mp4 to Cloudflare R2 (immutable, versioned prefix).

    uv run --with boto3 python tools/media.py plan|verify|manifest
    op run --env-file=<r2 env> -- uv run --with boto3 python tools/media.py upload
    uv run python tools/media.py frame-plan world/frames/n010-billed-last.jpg
    op run --env-file=<r2 env> -- uv run --with boto3 python tools/media.py frame world/frames/n010-billed-last.jpg

    op run --env-file=<r2 env> -- uv run --with boto3 python tools/media.py room-delete <key>...
    op run --env-file=<r2 env> -- uv run --with boto3 python tools/media.py room-delete --row v003 --stage staging

`frame` uploads the room's start frame (sub-plan D) to onewishdubplate/v1/frames/<name>, immutable like the clips.
`room-delete` takes a visitor's drafts down after `engine room hide` printed their keys (README, "Taking a wish down"):
it deletes only keys under the room's two prefixes, and refuses the whole list if any key is not one of them.
`room-delete --row <vid> --stage <staging|production>` deletes every object under `<that stage's prefix><vid>-` instead: run
it a few minutes after hiding a row that was rendering, to catch a late draft the Worker's own delete missed.

Ported from the StillDrawn explorer's pipeline/stilldrawn_web/media.py.
"""
import hashlib
import json
import os
import re
import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLIPS = ROOT / "world" / "clips"
PREFIX = "onewishdubplate/v1/"
PUBLIC = "https://media.studionephele.com/"
CACHE = "public, max-age=31536000, immutable"
VERIFY_ALWAYS = ("n006-billed-final-1.mp4", "n010-billed-final-1.mp4")
NAME = re.compile(r"^(n\d+)-(wished|billed)-(probe|final)-(\d+)\.mp4$")
BEGIN, END = "<!-- r2-manifest:begin -->", "<!-- r2-manifest:end -->"


@dataclass
class Item:
    path: Path
    size: int
    sha256: str

    @property
    def key(self) -> str:
        return key_for(self.path.name)


def key_for(filename: str) -> str:
    return f"{PREFIX}clips/{filename}"


FRAME = re.compile(r"^n\d+-billed-last\.jpg$")


def frame_key(filename: str) -> str:
    return f"{PREFIX}frames/{filename}"


def frame_item(arg: str) -> Item:
    """The start frame to upload: a JPEG named <node>-billed-last.jpg (FF D8 FF first), or a stop naming what is wrong."""
    path = Path(arg).resolve()
    if not FRAME.match(path.name):
        sys.exit(f"STOP: {path.name} is not named <node>-billed-last.jpg")
    if not path.is_file():
        sys.exit(f"STOP: {arg} does not exist")
    with open(path, "rb") as f:
        if f.read(3) != b"\xff\xd8\xff":
            sys.exit(f"STOP: {path.name} is not a JPEG")
    return Item(path, path.stat().st_size, sha(path))


def cmd_frame_plan(it: Item):
    print(f"{it.size:>10}  {it.sha256}  {frame_key(it.path.name)}")
    print(f"MEDIA.md row: | `{frame_key(it.path.name)}` | {it.size} | `{it.sha256}` |")


def cmd_frame(it: Item):
    """One object, as cmd_upload writes a clip: skipped if the same bytes are there, a stop if different ones are."""
    client, bucket, key = r2_client(), os.environ.get("R2_BUCKET", "stilldrawn-media"), frame_key(it.path.name)
    assert key.startswith(PREFIX)
    try:
        head = client.head_object(Bucket=bucket, Key=key)
    except Exception as e:
        if getattr(e, "response", {}).get("Error", {}).get("Code") not in ("404", "NoSuchKey", "NotFound"):
            raise
        head = None
    if head is not None:
        if head["ContentLength"] == it.size and head.get("Metadata", {}).get("sha256") == it.sha256:
            print(f"skipped {key} (already there, same sha256)")
            return
        sys.exit(f"STOP: {key} exists and differs; objects are immutable, nothing overwritten")
    with open(it.path, "rb") as body:
        client.put_object(Bucket=bucket, Key=key, Body=body, ContentType="image/jpeg", CacheControl=CACHE, Metadata={"sha256": it.sha256})
    print(f"uploaded {key} ({it.size} bytes, sha256 {it.sha256})")


ROOM_PREFIXES = ("onewishdubplate/room/", "onewishdubplate/room-staging/")
STAGE_PREFIXES = {"production": ROOM_PREFIXES[0], "staging": ROOM_PREFIXES[1]}
VISITOR_ID = re.compile(r"^v\d{3,9}$")
ROOM_NAME = re.compile(r"^[A-Za-z0-9_-][A-Za-z0-9._-]*$")


def room_keys(args: list) -> list:
    """The room clips to delete, checked before anything is called: every key must be one name directly under a room
    prefix (no deeper path, no dot segment). One key that is not stops the whole list, so nothing else is touched."""
    if not args:
        sys.exit("usage: media.py room-delete <onewishdubplate/room[-staging]/<name>>...")
    for k in args:
        prefix = next((p for p in ROOM_PREFIXES if k.startswith(p)), None)
        if prefix is None or not ROOM_NAME.match(k[len(prefix):]):
            sys.exit(f"STOP: {k!r} is not a key under {' or '.join(ROOM_PREFIXES)}; nothing deleted")
    return list(dict.fromkeys(args))


def row_prefix(args: list) -> str:
    """The prefix of one row's drafts for `room-delete --row <vid> --stage <stage>`: the stage's own room prefix, then the
    row's id and a hyphen (so v001 never reaches v0010). Anything else stops the command before a call is made."""
    usage = "usage: media.py room-delete --row <v001> --stage <staging|production>"
    if len(args) != 4 or args[0] != "--row" or args[2] != "--stage":
        sys.exit(usage)
    vid, stage = args[1], args[3]
    if not VISITOR_ID.match(vid) or stage not in STAGE_PREFIXES:
        sys.exit(usage)
    return f"{STAGE_PREFIXES[stage]}{vid}-"


def keys_under(prefix: str, client=None) -> list:
    """Every key in the bucket under `prefix`, listed page by page. The prefix must be a room prefix plus a row's id and a
    hyphen, and every key it returns is checked against the same guard as a hand-typed key before it is handed on."""
    assert prefix.startswith(ROOM_PREFIXES) and prefix.endswith("-")
    client = client or r2_client()
    bucket = os.environ.get("R2_BUCKET", "stilldrawn-media")
    keys, token = [], None
    while True:
        page = client.list_objects_v2(Bucket=bucket, Prefix=prefix, **({"ContinuationToken": token} if token else {}))
        keys += [o["Key"] for o in page.get("Contents", [])]
        token = page.get("NextContinuationToken")
        if not page.get("IsTruncated") or not token:
            break
    return room_keys(keys) if keys else []


def cmd_room_delete_row(prefix: str, client=None):
    """Deletes every object under one row's prefix (the late draft a failed Worker delete left behind, among others)."""
    client = client or r2_client()
    keys = keys_under(prefix, client)
    if not keys:
        print(f"nothing under {prefix}")
        return
    cmd_room_delete(keys, client=client)


def cmd_room_delete(keys: list, client=None):
    """Deletes each room clip from the bucket. Deleting a key that is already gone is not an error (R2, like S3)."""
    client = client or r2_client()
    bucket = os.environ.get("R2_BUCKET", "stilldrawn-media")
    for k in keys:
        assert k.startswith(ROOM_PREFIXES)
        client.delete_object(Bucket=bucket, Key=k)
        print(f"deleted {k}")
    print(f"{len(keys)} deleted. The media host may still serve a cached copy for up to an hour (max-age=3600).")


def parse_name(filename: str) -> dict:
    m = NAME.match(filename)
    if not m:
        return {"node": "-", "lane": "-", "kind": "eval", "regen": "-"}
    return {"node": m[1], "lane": m[2], "kind": m[3], "regen": m[4]}


def current_paths(world: dict) -> set:
    out = set()
    for n in world["nodes"]:
        for lane in n.get("lanes", {}).values():
            for kind in ("probe", "final"):
                if lane.get(kind, {}).get("path"):
                    out.add(Path(lane[kind]["path"]).name)
    return out


def status_for(filename: str, current: set) -> str:
    return "current" if filename in current else "superseded"


def sha(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def items() -> list:
    return [Item(p, p.stat().st_size, sha(p)) for p in sorted(CLIPS.glob("*.mp4"))]


def cmd_plan(its):
    for i in its:
        print(f"{i.size:>10}  {i.sha256}  {i.key}")
    print(f"{len(its)} clips, {sum(i.size for i in its)} bytes ({sum(i.size for i in its)/1e6:.1f} MB)")


def r2_client():
    import boto3
    from botocore.config import Config
    return boto3.client(
        "s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
        aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"], aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"],
        region_name="auto", config=Config(retries={"max_attempts": 5, "mode": "standard"}))


def cmd_upload(its):
    client, bucket = r2_client(), os.environ.get("R2_BUCKET", "stilldrawn-media")
    stats = {"uploaded": 0, "skipped": 0}
    for n, i in enumerate(its, 1):
        assert i.key.startswith(PREFIX)
        try:
            head = client.head_object(Bucket=bucket, Key=i.key)
        except Exception as e:
            if getattr(e, "response", {}).get("Error", {}).get("Code") not in ("404", "NoSuchKey", "NotFound"):
                raise
            head = None
        if head is not None:
            if head["ContentLength"] == i.size and head.get("Metadata", {}).get("sha256") == i.sha256:
                stats["skipped"] += 1
                continue
            sys.exit(f"STOP: {i.key} exists and differs; objects are immutable, nothing overwritten")
        with open(i.path, "rb") as body:
            client.put_object(Bucket=bucket, Key=i.key, Body=body, ContentType="video/mp4",
                              CacheControl=CACHE, Metadata={"sha256": i.sha256})
        stats["uploaded"] += 1
        if n % 10 == 0 or n == len(its):
            print(f"{n}/{len(its)} {stats}", flush=True)
    print(stats)


def cmd_verify(its):
    by = {i.path.name: i for i in its}
    names = sorted(by)
    pick = [n for n in VERIFY_ALWAYS if n in by]
    for n in names[:: max(1, len(names) // 6)]:
        if len(pick) >= 6:
            break
        if n not in pick:
            pick.append(n)
    bad = 0
    for n in pick:
        url = PUBLIC + key_for(n)
        req = urllib.request.Request(url, headers={"Range": "bytes=0-1023", "User-Agent": "owd-verify"})
        with urllib.request.urlopen(req) as r:
            ranged, cache = r.status, r.headers.get("Cache-Control")
        req = urllib.request.Request(url, headers={"User-Agent": "owd-verify"})
        with urllib.request.urlopen(req) as r:
            ok = hashlib.sha256(r.read()).hexdigest() == by[n].sha256
            ctype = r.headers.get("Content-Type")
        good = ranged == 206 and ok
        bad += not good
        print(f"{'PASS' if good else 'FAIL'} {n} range={ranged} sha256={'match' if ok else 'DIFFERS'} {ctype} | {cache}")
    sys.exit(1 if bad else 0)


def cmd_manifest(its):
    current = current_paths(json.load(open(ROOT / "world" / "world.json")))
    rows = ["| key | bytes | sha256 | node | lane | kind | regen | status |", "|---|---|---|---|---|---|---|---|"]
    for i in its:
        p = parse_name(i.path.name)
        rows.append(f"| `{i.key}` | {i.size} | `{i.sha256}` | {p['node']} | {p['lane']} | {p['kind']} | {p['regen']} | "
                    f"{status_for(i.path.name, current)} |")
    block = "\n".join([
        BEGIN, "## R2 mirror", "",
        f"- **Prefix:** `{PREFIX}` in the shared media bucket",
        f"- **Public base URL:** `{PUBLIC}{PREFIX}`",
        f"- **Cache policy:** `{CACHE}`",
        "- **Immutable:** objects are never overwritten; a changed clip gets a new filename or a new version prefix.", "",
        *rows, "",
        "The clips are generated with Runway Gen-4.5 and carry a C2PA provenance manifest.",
        "Generated by `tools/media.py manifest`; edit the script, not this block.", END, ""])
    md = ROOT / "MEDIA.md"
    text = md.read_text() if md.exists() else "# Media and credits\n"
    if BEGIN in text:
        text = re.sub(re.escape(BEGIN) + ".*?" + re.escape(END) + "\n?", lambda _: block, text, flags=re.S)
    else:
        text = text.rstrip("\n") + "\n\n" + block
    md.write_text(text)
    print(f"wrote MEDIA.md ({len(its)} rows)")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "plan"
    if cmd == "room-delete" and sys.argv[2:3] == ["--row"]:
        cmd_room_delete_row(row_prefix(sys.argv[2:]))
    elif cmd == "room-delete":
        cmd_room_delete(room_keys(sys.argv[2:]))
    elif cmd in ("frame", "frame-plan"):
        if len(sys.argv) != 3:
            sys.exit(f"usage: media.py {cmd} <world/frames/<node>-billed-last.jpg>")
        {"frame": cmd_frame, "frame-plan": cmd_frame_plan}[cmd](frame_item(sys.argv[2]))
    else:
        {"plan": cmd_plan, "upload": cmd_upload, "verify": cmd_verify, "manifest": cmd_manifest}[cmd](items())
