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
    basis = [line["say"], v["id"], line.get("acting", v["acting"]), v.get("speed", 1)]
    if line.get("parts"):  # only a line read in parts adds them, so a plain line keeps the key (and the read) it had
        basis.append(line["parts"])
    return hashlib.sha1(json.dumps(basis).encode()).hexdigest()[:10]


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
        # A line may come in parts, each with its own pace, direction and pause after it (Hume reads them as one continuous take).
        utts = []
        for part in l.get("parts") or [{"text": l["say"]}]:
            utt = {"text": part["text"], "voice": {"id": v["id"], "provider": "CUSTOM_VOICE"}, "description": part.get("acting", l.get("acting", v["acting"]))}
            if part.get("speed", v.get("speed")):
                utt["speed"] = part.get("speed", v.get("speed"))
            if part.get("trailing_silence") is not None:
                utt["trailing_silence"] = part["trailing_silence"]
            utts.append(utt)
        g = post({"utterances": utts, "format": {"type": "wav"}, "num_generations": 1})["generations"][0]
        out = VO / f"{l['beat']}-{key_of(l)}.wav"
        out.write_bytes(base64.b64decode(g["audio"]))
        with wave.open(str(out)) as w:
            dur = w.getnframes() / w.getframerate()
        log[str(l["beat"])] = {"text": l["say"], "file": out.name, "generation_id": g.get("generation_id"), "duration": round(dur, 2), "characters": len(l["say"])}
        print(f"  read beat {l['beat']}: {dur:.2f} s")
    log_path.write_text(json.dumps(log, indent=1, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
