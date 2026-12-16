"""The film's narration with Hume's Octave TTS, in the studio's saved voice ("Studio Nephele narrator", the explorer's
film/build/films.json). Run under op run so the key never sits in a file:
    op run --env-file=$HOME/projects/studio/tools/hume.env.op -- python3 film/voice.py [--yes]
Without --yes it prints each line and the characters it would send (what Hume bills) and stops. Lines come from
film/vo-lines.json; each read goes to film/vo/<beat>-<hash>.wav (gitignored) and film/vo/lines.json records text,
generation id, duration and characters. A line already read with the same text, voice and direction is skipped.

The studio's house narrator (ElevenLabs) replaced the Hume voice, which is retired:
    cd ~/projects/studio && op run --env-file=tools/elevenlabs.env.op -- python3 prototypes/onewishdubplate/film/voice.py --house [--yes]
reads the same words through the shared reader (tools/house-voice/read.py) into film/vo/house/ and writes
film/vo/house/lines.json in the same shape as lines.json, which edit.py --voice house mixes.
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


def house():
    """The same words in the house voice, through the shared reader (which checks every line word for word and logs the spend)."""
    import subprocess
    out = VO / "house"
    out.mkdir(parents=True, exist_ok=True)
    script = out / "script.json"
    script.write_text(json.dumps([{"id": f"b{l['beat']:02}", "say": l["say"]} for l in CFG["lines"]], indent=1, ensure_ascii=False) + "\n")
    reader = HERE.parents[2] / "tools" / "house-voice" / "read.py"
    cmd = [sys.executable, str(reader), str(script), str(out), "--card", "P02"] + (["--yes"] if "--yes" in sys.argv else [])
    if subprocess.run(cmd).returncode:
        sys.exit("the house-voice reader failed")
    man = json.loads((out / "manifest.json").read_text()) if (out / "manifest.json").exists() else None
    if not man:
        return
    log = {}
    for row in man["lines"]:
        beat = str(int(row["id"][1:]))
        log[beat] = {"text": row["say"], "file": f"house/{row['file']}", "duration": row["duration"], "characters": len(row["say"]), "word_for_word": row["match"]}
    (out / "lines.json").write_text(json.dumps(log, indent=1, ensure_ascii=False) + "\n")
    print(f"{sum(1 for r in man['lines'] if not r['match'])} lines not word for word; wrote {out / 'lines.json'}")


def main():
    if "--house" in sys.argv:
        return house()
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
