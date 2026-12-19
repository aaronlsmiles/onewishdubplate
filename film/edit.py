#!/usr/bin/env python3
"""Build the silent first cut from film/edl.json (stdlib + ffmpeg + Playwright for the PNG text).

    python3 film/capture_pages.py --serve      # once: the page inserts -> film/capture/ (needs the web build)
    python3 film/edit.py                       # both aspects, into film/out/
    python3 film/edit.py --aspect 16x9         # or 9x16
    python3 film/edit.py --deliverables-only   # just the poster, loop and description, from the built 16:9 film
    python3 film/edit.py --voice house         # the house narrator (after film/voice.py --house): both aspects, captions and the description,
                                               # into film/out/house-voice/, leaving the Hume-era masters in film/out/ alone
    python3 -m unittest discover -s film       # the facts the captions quote

Outputs (gitignored, film/out/): cut-v0-16x9.mp4, cut-v0-9x16.mp4 (silent, 30 fps, H.264), film-16x9.mp4, film-9x16.mp4 (with the\nscore and the voice, -14 LUFS; see mix()), film.srt, film.vtt, contact-v0.png
(one frame per beat) and contact-dense-v0.png (a frame every 3 s); with 16x9, the portfolio card's poster.jpg, loop.mp4 (silent), loop-poster.jpg and
poster-candidates.png (see deliverables()), plus the tracked film/description.md. Intermediates are in film/build/.

Every caption figure and quoted wish/price comes from facts.py (world/world.json). The split screen composes the two
lanes of the replay page's own clips (finals), synced from 0, with the one gold mark, the price tick, at price.at_seconds.
"""
import argparse
import json
import pathlib
import re
import subprocess
import sys

import facts
import overlays

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
OUT = HERE / "out"
BUILD = HERE / "build"
CAP = HERE / "capture"
FPS = 30
ENC = ["-c:v", "libx264", "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p", "-r", str(FPS), "-an"]


def run(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"ffmpeg failed: {' '.join(map(str, cmd))}\n{r.stderr[-1500:]}")


def probe_s(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    return float(r.stdout.strip())


def ts(t):
    ms = round(t * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"


def resolve(edl, world, F, caps):
    """Absolute start per segment; checks each beat's segments fill it exactly and sit on the planned grid."""
    segs, captions = [], []
    for beat in edl["beats"]:
        t = beat["start"]
        for s in beat["segments"]:
            s = dict(s, beat=beat["n"], abs=t)
            t += s["dur"]
            segs.append(s)
        if abs(t - beat["end"]) > 1e-6:
            sys.exit(f"beat {beat['n']}: segments end at {t}, beat ends at {beat['end']}")
        for c in beat.get("captions", []):
            text = c["text"].format_map(F)
            captions.append({"text": text, "start": beat["start"] + c["at"], "end": beat["start"] + c["to"], "beat": beat["n"]})
    for a, b in zip(segs, segs[1:]):
        assert abs(a["abs"] + a["dur"] - b["abs"]) < 1e-6
    return segs, captions


def lane_files(s, world):
    if s["source"] == "final":
        return facts.final_path(world, s["node"], "wished"), facts.final_path(world, s["node"], "billed")
    return facts.CLIPS / s["left"], facts.CLIPS / s["right"]


def lane_chain(idx, g, speed, dur):
    return (f"[{idx}:v]setpts=PTS/{speed},fps={FPS},scale={g['lane_w']}:{g['lane_h']}:flags=lanczos,"
            f"tpad=stop_mode=clone:stop_duration={dur},trim=duration={dur},setpts=PTS-STARTPTS,format=yuv420p")


def build_segment(i, s, aspect, world, F, caps, d):
    g = overlays.G[aspect]
    out = d / f"seg{i:02}.mp4"
    dur = s["dur"]
    px, py, pw = g["prog"]
    kind = s["kind"]
    if kind in ("slate", "card", "still"):
        pass
    if kind == "slate":
        png = d / f"seg{i:02}.png"
        overlays.render([(png.name, overlays.slate(aspect, s["title"], s["lines"]), True)], d)
        run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", FPS, "-t", dur, "-i", png, *ENC, out])
        return out
    if kind == "card":
        png = d / f"seg{i:02}.png"
        overlays.render([(png.name, overlays.end_card(aspect, s["title"], s["address"], s["credit"]), True)], d)
        run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", FPS, "-t", dur, "-i", png, *ENC, out])
        return out
    if kind == "page":
        t0 = caps[s["capture"]]["t0"] + s.get("trim", 0)
        src = CAP / f"{s['capture']}.webm"
        if aspect == "16x9":
            vf = f"scale=1920:1080:flags=lanczos,fps={FPS},tpad=stop_mode=clone:stop_duration={dur},trim=duration={dur},setpts=PTS-STARTPTS,format=yuv420p"
            run(["ffmpeg", "-v", "error", "-y", "-ss", t0, "-i", src, "-vf", vf, *ENC, out])
        else:
            gp = d / "ground.png"
            overlays.render([(gp.name, overlays.ground(aspect), True)], d)
            x, y, w, h = g["page"]
            fc = (f"[1:v]scale={w}:{h}:flags=lanczos,fps={FPS},tpad=stop_mode=clone:stop_duration={dur},trim=duration={dur},setpts=PTS-STARTPTS[p];"
                  f"[0:v][p]overlay={x}:{y},format=yuv420p[o]")
            run(["ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", FPS, "-t", dur, "-i", gp, "-ss", t0, "-i", src, "-filter_complex", fc, "-map", "[o]", *ENC, "-t", dur, out])
        return out
    # split screen
    is_still = kind == "still"
    speed = s.get("speed", 1)
    node = s.get("node")
    spec = {}
    tick_t = None
    inputs = []
    if is_still:
        img = ROOT / s["image"]
        left = right = img
        axis = None
    else:
        left, right = lane_files(s, world)
        play_clip_s = max(probe_s(left), probe_s(right))
        n = F[node]
        spec.update(node=node, wish=n["wish"], tag=s.get("tag"))
        if s.get("bill"):
            spec["chip"] = f"Wishes <b class='mono'>{n['wishes']}</b> &nbsp;·&nbsp; Standing prices <b class='mono'>{n['standing']}</b>"
        axis = max(world_seconds(world, node, s), 1)
        if s.get("tick"):
            at = n["price_at"]
            tick_t = at / speed
            spec.update(tick_x=px + pw * at / axis, tick_s=float(at))
    base = d / f"seg{i:02}-base.png"
    items = [(base.name, overlays.base_split(aspect, spec), True)]
    taken = None
    if s.get("taken") and tick_t is not None:
        taken = d / f"seg{i:02}-taken.png"
        items.append((taken.name, overlays.chip_taken(aspect, F[node]["taken_from"]), False))
    overlays.render(items, d)
    cmd = ["ffmpeg", "-v", "error", "-y", "-loop", "1", "-framerate", FPS, "-t", dur, "-i", base]
    if is_still:
        cmd += ["-loop", "1", "-framerate", FPS, "-t", dur, "-i", left, "-loop", "1", "-framerate", FPS, "-t", dur, "-i", right]
        lc = f"[1:v]fps={FPS},scale={g['lane_w']}:{g['lane_h']}:flags=lanczos,format=yuv420p[l]"
        rc = f"[2:v]fps={FPS},scale={g['lane_w']}:{g['lane_h']}:flags=lanczos,format=yuv420p[r]"
    else:
        cmd += ["-i", left, "-i", right]
        lc = lane_chain(1, g, speed, dur) + "[l]"
        rc = lane_chain(2, g, speed, dur) + "[r]"
    (lx, ly), (rx, ry) = g["lanes"]
    chain = [lc, rc, f"[0:v][l]overlay={lx}:{ly}[a]", f"[a][r]overlay={rx}:{ry}[b]"]
    last = "b"
    nxt = 3
    if not is_still:
        fill_end = play_clip_s
        cmd += ["-f", "lavfi", "-t", dur, "-i", f"color=c=0xe2e2de:s={pw}x4:r={FPS}"]
        chain.append(f"[{nxt}:v]format=yuva420p,geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='if(lt(X,W*min(T*{speed},{fill_end})/{axis}),255,0)'[f]")
        chain.append(f"[{last}][f]overlay={px}:{py}:format=auto[c]")
        last, nxt = "c", nxt + 1
    if tick_t is not None:
        tx = int(round(px + pw * s_tick(F, node) / axis))
        chain.append(f"[{last}]drawbox=x={tx - 3}:y={py - 20}:w=6:h=44:color=0xd6a43c:t=fill:enable='gte(t,{tick_t})'[d]")
        last = "d"
    if taken:
        cmd += ["-loop", "1", "-framerate", FPS, "-t", dur, "-i", taken]
        chain.append(f"[{last}][{nxt}:v]overlay=0:0:enable='gte(t,{tick_t})'[e]")
        last = "e"
    cmd += ["-filter_complex", ";".join(chain), "-map", f"[{last}]", *ENC, "-t", dur, out]
    run(cmd)
    return out


def s_tick(F, node):
    return F[node]["price_at"]


def world_seconds(world, node, s):
    """The progress axis in clip seconds: the longer lane's nominal length (probes 2 s / 3 s, finals 5 s)."""
    n = facts.node(world, node)
    if s["source"] == "final":
        return max(n["lanes"][l]["final"]["seconds"] for l in ("wished", "billed"))
    return max(n["lanes"][l]["probe"]["seconds"] for l in ("wished", "billed")) if s["source"] == "explicit" else 5


def build(aspect, edl, world, F, caps):
    d = BUILD / aspect
    d.mkdir(parents=True, exist_ok=True)
    segs, captions = resolve(edl, world, F, caps)
    parts = []
    for i, s in enumerate(segs):
        print(f"[{aspect}] beat {s['beat']} seg {i:02} {s['kind']:6} {s['abs']:6.1f}-{s['abs'] + s['dur']:6.1f} s")
        parts.append(build_segment(i, s, aspect, world, F, caps, d))
    lst = d / "concat.txt"
    lst.write_text("".join(f"file '{p.name}'\n" for p in parts))
    nocap = d / "cut-nocap.mp4"
    run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", nocap])
    # captions: ink band, paper text, bottom, windowed in time
    g = overlays.G[aspect]
    items, inputs, chain = [], [], []
    for k, c in enumerate(captions):
        name = f"cap{k:02}.png"
        items.append((name, overlays.band(aspect, c["text"]), True))
    overlays.render(items, d)
    cmd = ["ffmpeg", "-v", "error", "-y", "-i", nocap]
    last = "0:v"
    for k, c in enumerate(captions):
        cmd += ["-loop", "1", "-framerate", FPS, "-t", edl["beats"][-1]["end"], "-i", d / f"cap{k:02}.png"]
        chain.append(f"[{last}][{k + 1}:v]overlay=0:main_h-overlay_h:enable='between(t,{c['start']},{c['end']})'[v{k}]")
        last = f"v{k}"
    OUT.mkdir(exist_ok=True)
    final = OUT / f"cut-v0-{aspect}.mp4"
    cmd += ["-filter_complex", ";".join(chain), "-map", f"[{last}]", *ENC, "-t", edl["beats"][-1]["end"], "-movflags", "+faststart", final]
    run(cmd)
    return final, segs, captions


def write_vtt():
    """out/film.vtt from out/film.srt, for the site's <track> (WebVTT: a header, and a dot before the milliseconds)."""
    srt = (OUT / "film.srt").read_text()
    (OUT / "film.vtt").write_text("WEBVTT\n\n" + re.sub(r"(\d\d:\d\d:\d\d),(\d{3})", r"\1.\2", srt))


def write_srt(captions, edl):
    cues = list(captions)
    card = next(s for b in edl["beats"] for s in b["segments"] if s["kind"] == "card")
    start = next(b["start"] for b in edl["beats"] if any(s is card for s in b["segments"]))
    cues.append({"text": f"{card['title']}\n{card['address']}\n{card['credit']}", "start": start + 0.2, "end": start + card["dur"] - 0.05})
    cues.sort(key=lambda c: c["start"])
    (OUT / "film.srt").write_text("".join(f"{i}\n{ts(c['start'])} --> {ts(c['end'])}\n{c['text']}\n\n" for i, c in enumerate(cues, 1)))
    write_vtt()


def contact(final, edl):
    """One frame per beat (labelled), and a dense sheet every 3 s."""
    fr = BUILD / "frames"
    fr.mkdir(exist_ok=True)
    cells = []
    for b in edl["beats"]:
        t = b["start"] + min(b["end"] - b["start"] - 0.6, 0.62 * (b["end"] - b["start"]))
        png = fr / f"beat{b['n']}.png"
        run(["ffmpeg", "-v", "error", "-y", "-ss", t, "-i", final, "-frames:v", 1, "-vf", "scale=640:-1", png])
        cells.append((f"{b['n']} · {b['name']} · {t:.1f} s", png))
    html = ("<style>body{margin:0;background:#1c1915;color:#e2e2de;font:14px system-ui}.g{display:grid;grid-template-columns:repeat(3,640px);gap:10px;padding:10px;width:1970px}"
            "figure{margin:0}img{display:block;width:640px}figcaption{padding:4px 0}</style><div class=g>"
            + "".join(f"<figure><img src='{p.as_uri()}'><figcaption>{c}</figcaption></figure>" for c, p in cells) + "</div>")
    page = BUILD / "_contact.html"
    page.write_text(html)
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1990, "height": 1200})
        pg.goto(page.as_uri())
        pg.wait_for_timeout(200)
        pg.screenshot(path=str(OUT / "contact-v0.png"), full_page=True)
        b.close()
    run(["ffmpeg", "-v", "error", "-y", "-i", final, "-vf", "fps=1/3,scale=480:-1,tile=6x6:padding=6:color=0x1c1915", "-frames:v", 1, OUT / "contact-dense-v0.png"])


def house_s_lift():
    """The studio's S-sound lift filter for the voice track, or "" while it is off (tools/house-voice/read.py --s-lift)."""
    r = subprocess.run([sys.executable, str(ROOT.parent.parent / "tools" / "house-voice" / "read.py"), "--s-lift"], capture_output=True, text=True)
    return r.stdout.strip()


def mix(cut, aspect, edl, voice="hume"):
    """The sound: the score from its in-point (faded in, out before the laws), the voice lines at their beats with the score ducked under them,
    the whole normalised to -14 LUFS (web). Writes film-<aspect>.mp4. Lines come from vo/lines.json (voice.py); the score from score/."""
    a = edl.get("audio")
    if not a:
        return None
    # The house read has its own timings (its pace and pauses differ from the retired voice's), so edl audio.house overrides vo_at and vo_trim.
    a = {**a, **a.get("house", {})} if voice == "house" else a
    total = probe_s(cut)
    score = HERE / a["score"]
    lines_json = HERE / "vo" / ("house/lines.json" if voice == "house" else "lines.json")
    lines = json.loads(lines_json.read_text()) if lines_json.exists() else {}
    lift = house_s_lift() if voice == "house" else ""
    beats = {b["n"]: b for b in edl["beats"]}
    ins = ["-i", cut, "-ss", str(a["score_in"]), "-t", f"{total:.3f}", "-i", score]
    vo = []
    for n, line in sorted(lines.items(), key=lambda kv: int(kv[0])):
        at = a.get("vo_at", {}).get(str(n), beats[int(n)]["start"] + a.get("vo_lead", 0.8))
        ins += ["-i", HERE / "vo" / line["file"]]
        vo.append((len(vo) + 2, int(at * 1000)))
    out_s = a["score_out"]
    # The fade out falls a steady number of dB each second (to -48 dB, then silence), so it is heard from its first moment; a linear gain fade
    # hardly moves at first and then drops away at the end.
    f0, fd = out_s - a.get("fade_out", 2.0), a.get("fade_out", 2.0)
    fc = [f"[1:a]aformat=sample_rates=48000:channel_layouts=stereo,afade=t=in:st=0:d={a.get('fade_in', 1.5)},"
          f"volume='if(lt(t,{f0}),1,if(lt(t,{out_s}),pow(10,-(t-{f0})*{48 / fd:.4f}/20),0))':eval=frame,volume={a.get('score_gain', 0.6)}[sc]"]
    if vo:
        # A read can be cut short (vo_trim, seconds into the read: an end-of-take sound after the last word), with a 0.15 s fade.
        trims = {str(n): t for n, t in a.get("vo_trim", {}).items()}
        cut_of = {k: trims.get(n) for (k, _), (n, _) in zip(vo, sorted(lines.items(), key=lambda kv: int(kv[0])))}
        fc += [f"[{k}:a]aformat=sample_rates=48000:channel_layouts=stereo" + (f",{lift}" if lift else "")
               + (f",atrim=0:{cut_of[k]},afade=t=out:st={cut_of[k] - 0.15}:d=0.15" if cut_of[k] else "")
               + f",adelay={ms}|{ms}[v{k}]" for k, ms in vo]
        # The voice is levelled (a soft phrase keeps its words up) before it keys the duck, and the duck lets go slowly, so the music
        # doesn't swell back into the pauses between phrases.
        fc += ["".join(f"[v{k}]" for k, _ in vo) + f"amix=inputs={len(vo)}:normalize=0,apad=whole_dur={total:.3f},dynaudnorm=f=200:g=11:p=0.9:m=8[vo]",
               "[vo]asplit=2[vo1][key]",
               "[sc][key]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=1200[duck]",
               "[duck][vo1]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,atrim=0:" + f"{total:.3f}" + "[a]"]
    else:
        fc += [f"[sc]apad=whole_dur={total:.3f},loudnorm=I=-14:TP=-1.5:LRA=11,atrim=0:{total:.3f}[a]"]
    final = OUT / f"film-{aspect}.mp4"
    first = OUT / f".mix1-{aspect}.mp4"
    run(["ffmpeg", "-v", "error", "-y", *ins, "-filter_complex", ";".join(fc), "-map", "0:v", "-map", "[a]",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", first])
    # One loudnorm pass lands about 1 LU off on a mix with long quiet stretches: measure it, then normalise again with the measurements
    # (linear), so the film is -14 LUFS with the true peak under -1.5 dBTP.
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(first), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
                        "-f", "null", "-"], capture_output=True, text=True)
    m = json.loads(r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1])
    ln = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}:"
          f"measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    run(["ffmpeg", "-v", "error", "-y", "-i", first, "-af", ln, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", final])
    first.unlink()
    return final


NUMBER_WORDS = "zero one two three four five six seven eight nine ten".split()


def media_field(name):
    """A line of the genesis panel's credit in MEDIA.md ('Credit', 'Licence'), verbatim."""
    m = re.search(rf"^- \*\*{name}:\*\* (.+)$", (ROOT / "MEDIA.md").read_text(), re.M)
    if not m:
        sys.exit(f"MEDIA.md has no '{name}' line for the genesis panel")
    return m.group(1).strip()


CC_BY = "https://creativecommons.org/licenses/by/4.0/"


def describe(edl, world, F, secs):
    """The text of film/description.md: title, what the film shows, running time, the end card's address and credit as they are on the card, and the
    drawing's CC BY credit (MEDIA.md's own words). Every figure is read from facts (the bill is the ledger at the last billed split) or counted."""
    card = next(s for b in edl["beats"] for s in b["segments"] if s["kind"] == "card")
    bill = F[[s for b in edl["beats"] for s in b["segments"] if s.get("bill")][-1]["node"]]
    about = ("A machine grants wishes inside a single ink drawing of a railway yard, and each wish is shown twice, side by side: "
             "\"If it were free\" and \"What it cost\". "
             f"The bill builds as the wishes stack up ({bill['wishes']} wishes in, {bill['standing']} prices still standing), "
             "and a wish that contradicts an earlier one forks a new world, which opens owing the old one's debts. "
             "The first test failed until the witness, which judges each wish, was made to look at the picture; then a wish is made in the room. "
             f"The film closes on the {NUMBER_WORDS[len(F['laws'])]} laws: {'; '.join(F['laws'])}.")
    secs = round(secs)
    # CC BY 4.0 §3(a)(1): a link to the licence and a note that the work was changed (cropped, then animated by the video model).
    drawing = (f"Start frame: panel {world['genesis']['panel']}, {media_field('Credit')}, {media_field('Licence')} ({CC_BY}); "
               "cropped and animated.")
    return (f"# {card['title']}\n\n{about}\n\nRunning time: {secs // 60} min {secs % 60} s.\n\nAddress: {card['address']}\n\n"
            f"{card['credit']}\n\n{drawing}\n")


def poster_sheet(cells, chosen):
    """out/poster-candidates.png: the candidate frames labelled with their film time, the chosen one outlined in gold."""
    html = ("<style>body{margin:0;background:#1c1915;color:#e2e2de;font:14px system-ui}.g{display:grid;grid-template-columns:repeat(3,640px);gap:10px;padding:10px;width:1970px}"
            "figure{margin:0}img{display:block;width:640px;box-sizing:border-box;border:3px solid transparent}.on img{border-color:#d6a43c}figcaption{padding:4px 0}</style><div class=g>"
            + "".join(f"<figure class='{'on' if t == chosen else ''}'><img src='{p.as_uri()}'><figcaption>{t:.1f} s{' · poster_at' if t == chosen else ''}</figcaption></figure>"
                      for t, p in cells) + "</div>")
    page = BUILD / "_poster-sheet.html"
    page.write_text(html)
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1990, "height": 800})
        pg.goto(page.as_uri())
        pg.wait_for_timeout(200)
        pg.screenshot(path=str(OUT / "poster-candidates.png"), full_page=True)
        b.close()


def deliverables(edl, world, F):
    """The portfolio card's poster, silent loop and the film description, from the built 16:9 picture without captions (build/16x9/cut-nocap.mp4);
    the film itself is only read (its length). edl["deliverables"]: poster_at (film seconds, the one knob), poster_candidates (the sheet to re-pick
    from) and loop {from, dur, blend}: the loop starts `blend` s after `from`, plays on, holds the last frame, and its final `blend` s dissolve that
    hold into the first `blend` s from `from`, so the end meets the start. Writes out/poster.jpg (1280x720), out/loop.mp4 (H.264, no audio, 30 fps,
    small), out/loop-poster.jpg (the loop's first frame), out/poster-candidates.png, out/film.vtt (from film.srt) and film/description.md."""
    nocap, film = BUILD / "16x9" / "cut-nocap.mp4", OUT / "film-16x9.mp4"
    for p in (nocap, film):
        if not p.exists():
            sys.exit(f"{p.relative_to(ROOT)} is missing: build the 16:9 film first (python3 film/edit.py --aspect 16x9)")
    dl = edl["deliverables"]
    scale = "scale=1280:720:flags=lanczos"
    still = ["-frames:v", 1, "-q:v", 2]
    cdir = BUILD / "poster-candidates"
    cdir.mkdir(exist_ok=True)
    cells = []
    for t in sorted({*dl["poster_candidates"], dl["poster_at"]}):
        png = cdir / f"t{t:.2f}.png"
        run(["ffmpeg", "-v", "error", "-y", "-ss", t, "-i", nocap, "-frames:v", 1, "-vf", scale, png])
        cells.append((t, png))
    OUT.mkdir(exist_ok=True)
    poster_sheet(cells, dl["poster_at"])
    run(["ffmpeg", "-v", "error", "-y", "-ss", dl["poster_at"], "-i", nocap, "-vf", scale, *still, OUT / "poster.jpg"])
    lp = dl["loop"]
    d, x = lp["dur"], lp["blend"]
    fc = (f"[0:v]{scale},fps={FPS},format=yuv420p,split=3[a][b][c];"
          f"[a]trim=start={x}:end={d},setpts=PTS-STARTPTS[m];"
          f"[b]trim=start={d}:end={round(d + x, 3)},setpts=PTS-STARTPTS[t];"
          f"[c]trim=start=0:end={x},setpts=PTS-STARTPTS[h];"
          f"[t][h]blend=all_expr='A*(1-T/{x})+B*T/{x}'[f];[m][f]concat=n=2:v=1:a=0[o]")
    loop = OUT / "loop.mp4"
    run(["ffmpeg", "-v", "error", "-y", "-ss", lp["from"], "-t", round(d + x, 3), "-i", nocap, "-filter_complex", fc, "-map", "[o]",
         "-c:v", "libx264", "-crf", "23", "-preset", "slow", "-pix_fmt", "yuv420p", "-r", FPS, "-an", "-movflags", "+faststart", loop])
    run(["ffmpeg", "-v", "error", "-y", "-i", loop, *still, OUT / "loop-poster.jpg"])
    (HERE / "description.md").write_text(describe(edl, world, F, probe_s(film)))
    write_vtt()
    print(f"poster {dl['poster_at']} s, loop {probe_s(loop):.2f} s ({loop.stat().st_size / 1e6:.2f} MB), description.md written")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--aspect", choices=["16x9", "9x16", "both"], default="both")
    ap.add_argument("--voice", choices=["hume", "house"], default="hume", help="house: the studio narrator, into film/out/house-voice/")
    ap.add_argument("--deliverables-only", action="store_true", help="only the poster, loop and description, from the built 16:9 film")
    a = ap.parse_args()
    if a.voice == "house":
        global OUT
        OUT = OUT / "house-voice"
        OUT.mkdir(parents=True, exist_ok=True)
    edl = json.loads((HERE / "edl.json").read_text())
    world = facts.load_world()
    F = facts.facts(world)
    if a.deliverables_only:
        deliverables(edl, world, F)
        return
    meta = HERE / "capture" / "captures.json"
    if not meta.exists():
        sys.exit("no page captures: run python3 film/capture_pages.py --serve first")
    caps = json.loads(meta.read_text())
    finals = {}
    for asp in (["16x9", "9x16"] if a.aspect == "both" else [a.aspect]):
        finals[asp], segs, captions = build(asp, edl, world, F, caps)
        print(f"{finals[asp]}: {probe_s(finals[asp]):.2f} s")
        mixed = mix(finals[asp], asp, edl, a.voice)
        if mixed:
            print(f"{mixed}: with the score and the voice")
    write_srt(captions, edl)
    if a.voice == "house":
        # The picture is unchanged, so the poster and the loop stay as they are; the description carries the new credit.
        if "16x9" in finals:
            (HERE / "description.md").write_text(describe(edl, world, F, probe_s(OUT / "film-16x9.mp4")))
    elif "16x9" in finals:
        contact(finals["16x9"], edl)
        deliverables(edl, world, F)
    for b in edl["beats"]:
        print(f"beat {b['n']}: {b['start']:5.1f} - {b['end']:5.1f} s  {b['name']}")


if __name__ == "__main__":
    main()
