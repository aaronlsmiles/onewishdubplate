#!/usr/bin/env python3
"""Build the P62 film from p62/film/edl.json: both aspects, captions burned in, voice only (stdlib + ffmpeg; Playwright for the PNG text).

    python3 p62/film/capture_pages.py                  # once: the page captures -> p62/film/capture/
    python3 p62/film/edit.py                           # both aspects: silent cut, then the voiced film if vo/manifest.json exists
    python3 p62/film/edit.py --aspect 16x9             # or 9x16
    python3 p62/film/edit.py --placeholder             # lengths from words / 2.48 s even if the narration exists (silent cut only)
    python3 p62/film/edit.py --deliverables-only       # the poster, the loop and the contact sheets, from what is built

Each beat is as long as its narration line plus a little air (lead before it, tail after it). With vo/manifest.json (tools/house-voice/read.py)
the line lengths are the WAVs' own; without it they are words / 2.48 s. Picture is held to fit the voice (the last frame is cloned) and
the voice is never sped up. A beat is never shorter than its capture's scripted action.

Outputs (gitignored, p62/film/out/): cut-silent-{16x9,9x16}.mp4, film-{16x9,9x16}.mp4 (voice only, -14 LUFS integrated, true peak under -1 dBTP),
film.srt, film.vtt, poster.jpg (1280x720), loop.mp4 (silent) and loop-poster.jpg, contact.png and contact-1/2.png. Intermediates: p62/film/build/.
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys

import overlays

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "out"
BUILD = HERE / "build"
CAP = HERE / "capture"
VO = HERE / "vo"
FPS = 30
ENC = ["-c:v", "libx264", "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p", "-r", str(FPS), "-an"]
LAB = {"16x9": (1920, 1080), "9x16": (1080, 1920)}


def run(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"ffmpeg failed: {' '.join(map(str, cmd))}\n{r.stderr[-1500:]}")
    return r


def probe_s(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    return float(r.stdout.strip())


def ts(t, sep=","):
    ms = round(t * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02}{sep}{ms % 1000:03}"


def line_lengths(edl, placeholder):
    """{beat id: (seconds of speech, wav path or None)} from vo/manifest.json, or from the word count when there is none (or --placeholder)."""
    lines = json.loads((HERE / "vo-lines.json").read_text())
    man = VO / "manifest.json"
    if man.exists() and not placeholder:
        by = {x["id"]: x for x in json.loads(man.read_text())["lines"]}
        return {x["id"]: (by[x["id"]]["duration"], VO / by[x["id"]]["file"]) for x in lines}
    return {x["id"]: (len(x["say"].split()) / edl["words_per_s"], None) for x in lines}


def plan(edl, caps, lengths):
    """Absolute start, length, voice start and caption window per beat; the end card follows the last beat."""
    t = 0.0
    out = []
    for i, b in enumerate(edl["beats"]):
        d, wav = lengths[b["id"]]
        tail = edl["last_tail"] if i == len(edl["beats"]) - 1 else edl["tail"]
        want = edl["lead"] + d + tail
        act = caps[b["capture"]]["length"] if b.get("capture") else 0.0
        length = max(want, act)
        out.append(dict(b, start=t, length=length, voice_at=t + edl["lead"], voice_len=d, wav=wav,
                        cap=(t + edl["lead"], t + edl["lead"] + d + edl["caption_hold"])))
        t += length
    return out, t


def crop_expr(x, dur_scale=1.0):
    """ffmpeg expression for a crop x: a number, or piecewise-linear keyframes [[t, x], ...] on the segment clock."""
    if not isinstance(x, list):
        return str(x)
    e = str(x[-1][1])
    for (t0, x0), (t1, x1) in reversed(list(zip(x, x[1:]))):
        e = f"if(lt(t,{t1}),{x0}+({x1}-{x0})*(t-{t0})/({t1}-{t0}),{e})"
    return f"if(lt(t,{x[0][0]}),{x[0][1]},{e})"


def geometry(b, caps):
    """9:16 page window for a beat: crop (x, y, w, h) out of its capture, and where its 1080-wide scaled window sits.
    crop.fig frames the capture's recorded figure box instead (capture_pages.py saves it as "fig"), with crop.pad px around it."""
    c = dict(b["crop"])
    if c.get("fig"):
        fx, fy, fw, fh = caps[b.get("capture") or b["freeze"]]["fig"]
        c.update(w=fw + 2 * c["pad"], x=fx - c["pad"], y=fy - c["pad"])
    w = c["w"]
    win_h = c.get("win_h", min(1200, round(1080 * 1080 / w)) if w > 1080 else 1200)
    win_h = win_h // 2 * 2
    h = round(w * win_h / 1080)
    win_y = c.get("win_y", 150 + (1200 - win_h) // 2)
    return dict(x=c["x"], y=c.get("y", 0), w=w, h=h, win_h=win_h, win_y=win_y)


def picture(b, aspect, caps, d):
    """Picture-only filter input for a beat: (input args, filter chain ending in [p]) of exactly b['length'] seconds."""
    L = b["length"]
    if b.get("freeze"):
        src = CAP / f"{b['freeze']}.webm"
        c = caps[b["freeze"]]
        png = d / f"freeze-{b['id']}.png"
        # The last frame the capture holds: -update 1 keeps overwriting one file, so what is left is the final frame.
        run(["ffmpeg", "-v", "error", "-y", "-ss", c["t0"] + c["length"] - 1.0, "-i", src, "-update", 1, png])
        ins = ["-loop", "1", "-framerate", FPS, "-t", L, "-i", png]
        pre = f"[1:v]fps={FPS}"
    else:
        c = caps[b["capture"]]
        ins = ["-ss", c["t0"], "-t", c["length"], "-i", CAP / f"{b['capture']}.webm"]
        pre = f"[1:v]fps={FPS}"
    if aspect == "16x9" and b.get("punch"):
        # A 1:1 cut out of a higher-resolution capture, so the figure fills the frame without being scaled up. Centred on the figure; where
        # that runs past the capture's right edge (the page's own margin), the window is filled out with the page's paper colour.
        fx, fy, fw, fh = c["fig"]
        W, H = c["size"]
        x = max(fx + fw // 2 - 960, 0)
        w = min(1920, W - x)
        y = min(max(fy - b["punch"]["above"], 0), H - 1080)
        padf = f",pad=1920:1080:0:0:color={b['punch']['paper']}" if w < 1920 else ""
        return ins, (f"{pre},crop={w}:1080:{x}:{y}{padf},tpad=stop_mode=clone:stop_duration={L},trim=duration={L},setpts=PTS-STARTPTS,format=yuv420p[p]")
    if aspect == "16x9":
        return ins, f"{pre},scale=1920:1080:flags=lanczos,tpad=stop_mode=clone:stop_duration={L},trim=duration={L},setpts=PTS-STARTPTS,format=yuv420p[p]"
    g = geometry(b, caps)
    cx = crop_expr(g["x"])
    return ins, (f"{pre},crop={g['w']}:{g['h']}:x='{cx}':y={g['y']},scale=1080:{g['win_h']}:flags=lanczos,"
                 f"tpad=stop_mode=clone:stop_duration={L},trim=duration={L},setpts=PTS-STARTPTS,format=yuv420p[p]")


def build_segment(i, b, aspect, caps, edl, d):
    out = d / f"seg{i:02}.mp4"
    L = b["length"]
    ins, chain = picture(b, aspect, caps, d)
    fc = [chain]
    cmd = ["ffmpeg", "-v", "error", "-y"]
    if aspect == "16x9":
        cmd += ["-f", "lavfi", "-t", L, "-i", f"color=c=0x1c1915:s=1920x1080:r={FPS}"]
        cmd += ins
        last = "p"
        if b.get("title"):
            tp = d / "title.png"
            overlays.render([(tp.name, overlays.title_card(aspect, edl["title"]["title"], edl["title"]["sub"]))], d)
            cmd += ["-loop", "1", "-framerate", FPS, "-t", L, "-i", tp]
            fc.append("[p][2:v]overlay=0:0[o]")
            last = "o"
    else:
        gp = d / "ground.png"
        overlays.render([(gp.name, overlays.ground(aspect, edl["label"]))], d)
        cmd += ["-loop", "1", "-framerate", FPS, "-t", L, "-i", gp]
        cmd += ins
        g = geometry(b, caps)
        fc.append(f"[0:v][p]overlay=0:{g['win_y']}[o]")
        last = "o"
        if b.get("title"):
            tp = d / "title.png"
            overlays.render([(tp.name, overlays.title_card(aspect, edl["title"]["title"], edl["title"]["sub"]))], d)
            cmd += ["-loop", "1", "-framerate", FPS, "-t", L, "-i", tp]
            fc.append(f"[o][2:v]overlay=0:130[o2]")
            last = "o2"
    cmd += ["-filter_complex", ";".join(fc), "-map", f"[{last}]", *ENC, "-t", L, out]
    run(cmd)
    return out


def build_picture(aspect, edl, caps, beats, total):
    d = BUILD / aspect
    d.mkdir(parents=True, exist_ok=True)
    parts = []
    for i, b in enumerate(beats):
        print(f"[{aspect}] {b['id']} {b['start']:6.2f}-{b['start'] + b['length']:6.2f} s")
        parts.append(build_segment(i, b, aspect, caps, edl, d))
    ec = edl["end_card"]
    png = d / "endcard.png"
    overlays.render([(png.name, overlays.end_card(aspect, ec["title"], ec["address"], ec["credits"]))], d)
    card = d / "segend.mp4"
    run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", FPS, "-t", ec["dur"], "-i", png, *ENC, card])
    parts.append(card)
    lst = d / "concat.txt"
    lst.write_text("".join(f"file '{p.name}'\n" for p in parts))
    nocap = d / "cut-nocap.mp4"
    run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", nocap])
    # Captions in one pass: an ink band along the foot (16:9) or an ink block under the page window (9:16).
    items = [(f"cap{k:02}.png", overlays.caption(aspect, b["caption"])) for k, b in enumerate(beats)]
    overlays.render(items, d)
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", nocap]
    chain, last = [], "0:v"
    for k, b in enumerate(beats):
        a, z = b["cap"]
        cmd += ["-loop", "1", "-framerate", FPS, "-t", total + ec["dur"], "-i", d / f"cap{k:02}.png"]
        pos = "0:main_h-overlay_h" if aspect == "16x9" else f"0:{overlays.G['9x16']['cap_y']}"
        chain.append(f"[{last}][{k + 1}:v]overlay={pos}:enable='between(t,{a:.3f},{z:.3f})'[v{k}]")
        last = f"v{k}"
    OUT.mkdir(exist_ok=True)
    final = OUT / f"cut-silent-{aspect}.mp4"
    cmd += ["-filter_complex", ";".join(chain), "-map", f"[{last}]", *ENC, "-t", total + ec["dur"], "-movflags", "+faststart", final]
    run(cmd)
    return final


def measure(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)[-1]
    tp = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", r.stderr)[-1]
    return float(i), float(tp)


def mix(cut, aspect, beats):
    """Voice lines at their beats, nothing else (no music), normalised to -14 LUFS with the true peak held under -1.5 dBTP (measured after AAC)."""
    total = probe_s(cut)
    ins, fc, labels = ["-i", cut], [], []
    for k, b in enumerate(beats):
        ms = int(round(b["voice_at"] * 1000))
        ins += ["-i", b["wav"]]
        fc.append(f"[{k + 1}:a]aformat=sample_rates=48000:channel_layouts=stereo,adelay={ms}|{ms}[v{k}]")
        labels.append(f"[v{k}]")
    fc.append("".join(labels) + f"amix=inputs={len(labels)}:normalize=0,apad=whole_dur={total:.3f},atrim=0:{total:.3f}[vo]")
    first = BUILD / f"mix1-{aspect}.m4a"
    run(["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", ";".join(fc), "-map", "[vo]", "-c:a", "pcm_s16le", first.with_suffix(".wav")])
    wav = first.with_suffix(".wav")
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(wav), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
    ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:"
          f"measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    final = OUT / f"film-{aspect}.mp4"
    run(["ffmpeg", "-v", "error", "-y", "-i", cut, "-i", wav, "-af", ln, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
         "-ar", "48000", "-movflags", "+faststart", "-shortest", final])
    lufs, tp = measure(final)
    print(f"[{aspect}] {final.name}: {probe_s(final):.2f} s, {lufs} LUFS integrated, true peak {tp} dBTP")
    if tp > -1.0 or abs(lufs + 14) > 0.7:
        sys.exit(f"{final.name}: loudness out of range (I {lufs}, TP {tp})")
    return final


def write_srt(beats, edl, total):
    cues = [{"text": b["caption"], "start": b["cap"][0], "end": b["cap"][1]} for b in beats]
    ec = edl["end_card"]
    cues.append({"text": f"{ec['title']}\n{ec['address']}\n" + "\n".join(ec["credits"]), "start": total + 0.2, "end": total + ec["dur"] - 0.05})
    OUT.mkdir(exist_ok=True)
    (OUT / "film.srt").write_text("".join(f"{i}\n{ts(c['start'])} --> {ts(c['end'])}\n{c['text']}\n\n" for i, c in enumerate(cues, 1)))
    srt = (OUT / "film.srt").read_text()
    (OUT / "film.vtt").write_text("WEBVTT\n\n" + re.sub(r"(\d\d:\d\d:\d\d),(\d{3})", r"\1.\2", srt))


def contact(film, beats, total, aspect="16x9"):
    """One frame per beat plus the end card, each sheet at most 1568 px on its long side.
    16:9: contact.png (3 x 4 overview) and contact-1/2.png (2 x 3, for reading detail). 9:16: contact-9x16-1/2/3.png (4 across)."""
    fr = BUILD / "frames" / aspect
    fr.mkdir(parents=True, exist_ok=True)
    wide = aspect == "16x9"
    pngs = []
    times = [b["voice_at"] + 0.6 * b["voice_len"] for b in beats] + [total + 2.0]
    for k, t in enumerate(times):
        png = fr / f"{k:02}.png"
        run(["ffmpeg", "-v", "error", "-y", "-ss", t, "-i", film, "-frames:v", 1, "-vf", "scale=780:-1" if wide else "scale=385:-1", png])
        pngs.append(png)

    def sheet(files, cols, w, dest):
        h = int(w * 9 / 16) if wide else int(w * 16 / 9)
        cmd = ["ffmpeg", "-v", "error", "-y"]
        for f in files:
            cmd += ["-i", f]
        inputs = "".join(f"[{i}:v]scale={w}:{h}[s{i}];" for i in range(len(files)))
        stack = "".join(f"[s{i}]" for i in range(len(files)))
        layout = "|".join(f"{(i % cols) * (w + 6)}_{(i // cols) * (h + 6)}" for i in range(len(files)))
        run(cmd + ["-filter_complex", f"{inputs}{stack}xstack=inputs={len(files)}:layout={layout}:fill=0x808080", dest])
    if wide:
        sheet(pngs, 3, 516, OUT / "contact.png")
        sheet(pngs[:6], 2, 780, OUT / "contact-1.png")
        sheet(pngs[6:], 2, 780, OUT / "contact-2.png")
    else:
        for n in range(3):
            sheet(pngs[n * 4:(n + 1) * 4], 4, 385, OUT / f"contact-9x16-{n + 1}.png")


def deliverables(edl, beats, total):
    """poster.jpg (1280x720, a frame without captions), loop.mp4 (silent; a stretch that ends where it begins) and loop-poster.jpg, from the 16:9 picture."""
    nocap = BUILD / "16x9" / "cut-nocap.mp4"
    if not nocap.exists():
        sys.exit("build the 16:9 film first (python3 p62/film/edit.py --aspect 16x9)")
    dl = edl["deliverables"]
    by = {b["id"]: b for b in beats}
    scale = "scale=1280:720:flags=lanczos"
    still = ["-frames:v", 1, "-q:v", 2]
    run(["ffmpeg", "-v", "error", "-y", "-ss", by[dl["poster_beat"]]["start"] + dl["poster_at"], "-i", nocap, "-vf", scale, *still, OUT / "poster.jpg"])
    lp = dl["loop"]
    d, x = lp["dur"], lp["blend"]
    t0 = by[lp["beat"]]["start"] + lp["from"]
    fc = (f"[0:v]{scale},fps={FPS},format=yuv420p,split=3[a][b][c];"
          f"[a]trim=start={x}:end={d},setpts=PTS-STARTPTS[m];"
          f"[b]trim=start={d}:end={round(d + x, 3)},setpts=PTS-STARTPTS[t];"
          f"[c]trim=start=0:end={x},setpts=PTS-STARTPTS[h];"
          f"[t][h]blend=all_expr='A*(1-T/{x})+B*T/{x}'[f];[m][f]concat=n=2:v=1:a=0[o]")
    loop = OUT / "loop.mp4"
    run(["ffmpeg", "-v", "error", "-y", "-ss", t0, "-t", round(d + x, 3), "-i", nocap, "-filter_complex", fc, "-map", "[o]",
         "-c:v", "libx264", "-crf", "23", "-preset", "slow", "-pix_fmt", "yuv420p", "-r", FPS, "-an", "-movflags", "+faststart", loop])
    run(["ffmpeg", "-v", "error", "-y", "-i", loop, *still, OUT / "loop-poster.jpg"])
    print(f"poster.jpg, loop.mp4 {probe_s(loop):.2f} s ({loop.stat().st_size / 1e6:.2f} MB)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--aspect", choices=["16x9", "9x16", "both"], default="both")
    ap.add_argument("--placeholder", action="store_true", help="beat lengths from word counts even if vo/manifest.json exists; silent cut only")
    ap.add_argument("--deliverables-only", action="store_true")
    a = ap.parse_args()
    edl = json.loads((HERE / "edl.json").read_text())
    caps = json.loads((CAP / "captures.json").read_text())
    lengths = line_lengths(edl, a.placeholder)
    beats, total = plan(edl, caps, lengths)
    voiced = all(l[1] for l in lengths.values())
    OUT.mkdir(exist_ok=True)
    BUILD.mkdir(exist_ok=True)
    film = OUT / "film-16x9.mp4"
    if a.deliverables_only:
        deliverables(edl, beats, total)
        for asp in ("16x9", "9x16"):
            if (OUT / f"film-{asp}.mp4").exists():
                contact(OUT / f"film-{asp}.mp4", beats, total, asp)
        return
    for asp in (["16x9", "9x16"] if a.aspect == "both" else [a.aspect]):
        cut = build_picture(asp, edl, caps, beats, total)
        print(f"{cut.name}: {probe_s(cut):.2f} s ({'narration' if voiced else 'placeholder'} lengths)")
        if voiced:
            mix(cut, asp, beats)
    write_srt(beats, edl, total)
    if voiced:
        if a.aspect in ("both", "16x9"):
            deliverables(edl, beats, total)
        for asp in (["16x9", "9x16"] if a.aspect == "both" else [a.aspect]):
            contact(OUT / f"film-{asp}.mp4", beats, total, asp)
    for b in beats:
        print(f"{b['id']}: {b['start']:6.2f} - {b['start'] + b['length']:6.2f} s  voice {b['voice_len']:.2f} s  {b['name']}")


if __name__ == "__main__":
    main()
