"""The film's narration with Hume's Octave TTS, in the studio's saved voice ("Studio Nephele narrator", the explorer's
film/build/films.json). Run under op run so the key never sits in a file:
    op run --env-file=$HOME/projects/studio/tools/hume.env.op -- python3 film/voice.py [--yes]
Without --yes it prints each line and the characters it would send (what Hume bills) and stops. Lines come from
film/vo-lines.json; each read goes to film/vo/<beat>-<hash>.wav (gitignored) and film/vo/lines.json records text,
generation id, duration and characters. A line already read with the same text, voice and direction is skipped.
"""
import base64
import hashlib
import json
import os
import sys
import urllib.error
import urllib.request
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
VO = HERE / "vo"
API = "https://api.hume.ai/v0/tts"
CFG = json.loads((HERE / "vo-lines.json").read_text())


def post(body):
    key = os.environ.get("HUME_API_KEY")
    if not key:
        sys.exit("HUME_API_KEY is not set: run under op run with the studio's tools/hume.env.op")
    req = urllib.request.Request(API, data=json.dumps(body).encode(), method="POST",
                                 headers={"X-Hume-Api-Key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        sys.exit(f"Hume {e.code}: {e.read().decode(errors='replace')[:300]}")


def key_of(line):
    v = CFG["voice"]
    return hashlib.sha1(json.dumps([line["say"], v["id"], line.get("acting", v["acting"]), v.get("speed", 1)]).encode()).hexdigest()[:10]


def main():
    VO.mkdir(exist_ok=True)
    log_path = VO / "lines.json"
    log = json.loads(log_path.read_text()) if log_path.exists() else {}
    todo = [l for l in CFG["lines"] if not (VO / f"{l['beat']}-{key_of(l)}.wav").exists()]
    chars = sum(len(l["say"]) for l in todo)
    for l in todo:
        print(f"  beat {l['beat']}: {len(l['say'])} chars  {l['say']}")
    print(f"{len(todo)} lines, {chars} characters to send")
    if "--yes" not in sys.argv or not todo:
        return
    v = CFG["voice"]
    for l in todo:
        utt = {"text": l["say"], "voice": {"id": v["id"], "provider": "CUSTOM_VOICE"}, "description": l.get("acting", v["acting"])}
        if v.get("speed"):
            utt["speed"] = v["speed"]
        g = post({"utterances": [utt], "format": {"type": "wav"}, "num_generations": 1})["generations"][0]
        out = VO / f"{l['beat']}-{key_of(l)}.wav"
        out.write_bytes(base64.b64decode(g["audio"]))
        with wave.open(str(out)) as w:
            dur = w.getnframes() / w.getframerate()
        log[str(l["beat"])] = {"text": l["say"], "file": out.name, "generation_id": g.get("generation_id"), "duration": round(dur, 2), "characters": len(l["say"])}
        print(f"  read beat {l['beat']}: {dur:.2f} s")
    log_path.write_text(json.dumps(log, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
