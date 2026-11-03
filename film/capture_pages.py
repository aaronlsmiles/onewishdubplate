#!/usr/bin/env python3
"""Capture the page inserts for the film: the real replay page, driven by script, a visible cursor drawn over it.

    python3 film/capture_pages.py --serve            # builds web/, previews it on a free port, captures, kills the server
    python3 film/capture_pages.py --url http://localhost:4390   # against a server you already run

Output (gitignored): film/capture/<name>.webm and film/capture/captures.json ({name: {"t0": seconds into the video where
the scripted action starts, "length": seconds of action}}). The page's clip host is answered from world/clips, so nothing
leaves the machine. The viewport is 1440x810 recorded at 1920x1080 (the page is designed for 1440 wide; this reads larger).
"""
import argparse
import json
import math
import os
import pathlib
import re
import signal
import socket
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(__file__).resolve().parent / "capture"
CLIPS = ROOT / "world" / "clips"
VIEW = {"width": 1440, "height": 810}

CURSOR_JS = """
(() => {
  const mk = () => {
    const d = document.createElement('div');
    d.id = '__cursor';
    d.style.cssText = 'position:fixed;left:0;top:0;width:28px;height:28px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);';
    d.innerHTML = '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M3 2 L3 22 L8.5 17 L12.5 25.5 L16 24 L12 15.5 L19.5 15.5 Z" fill="#1c1915" stroke="#e2e2de" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(d);
    addEventListener('mousemove', (e) => { d.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', mk); else mk();
})();
"""


def media_route(route):
    name = route.request.url.rsplit("/", 1)[1].split("?")[0]
    f = CLIPS / name
    if not f.exists():
        return route.abort()
    body = f.read_bytes()
    m = re.match(r"bytes=(\d+)-(\d*)", route.request.headers.get("range") or "")
    h = {"content-type": "video/mp4", "accept-ranges": "bytes"}
    if not m:
        return route.fulfill(status=200, body=body, headers=h)
    s = int(m[1])
    e = int(m[2]) if m[2] else len(body) - 1
    route.fulfill(status=206, body=body[s : e + 1], headers={**h, "content-range": f"bytes {s}-{e}/{len(body)}"})


class Driver:
    def __init__(self, page):
        self.page = page
        self.x, self.y = 1100, 700

    def glide(self, x, y, dur=0.9):
        n = max(2, int(dur * 30))
        x0, y0 = self.x, self.y
        for i in range(1, n + 1):
            e = 0.5 - 0.5 * math.cos(math.pi * i / n)
            self.page.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e)
            time.sleep(dur / n)
        self.x, self.y = x, y

    def node_center(self, nid):
        b = self.page.locator(f'svg.tab-svg:visible [data-node="{nid}"]').bounding_box()
        return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2

    def pick(self, nid, dur=0.9):
        x, y = self.node_center(nid)
        self.glide(x, y, dur)
        time.sleep(0.15)
        self.page.mouse.click(x, y)

    def scroll_to(self, selector_js, offset=16, dur=1.2):
        y = self.page.evaluate(f"(() => {{ const e = {selector_js}; return window.scrollY + e.getBoundingClientRect().top - {offset}; }})()")
        y0 = self.page.evaluate("window.scrollY")
        n = max(2, int(dur * 30))
        for i in range(1, n + 1):
            k = 0.5 - 0.5 * math.cos(math.pi * i / n)
            self.page.evaluate(f"window.scrollTo(0, {y0 + (y - y0) * k})")
            time.sleep(dur / n)

    def hold(self, s):
        time.sleep(s)


def shot(browser, base, name, start_query, script, meta):
    ctx = browser.new_context(viewport=VIEW, record_video_dir=str(OUT / "_raw"), record_video_size={"width": 1920, "height": 1080})
    ctx.add_init_script(CURSOR_JS)
    ctx.route("https://media.studionephele.com/**", media_route)
    page = ctx.new_page()
    born = time.time()
    page.goto(f"{base}/{start_query}")
    page.wait_for_selector("svg.tab-svg", state="visible")
    page.mouse.move(1100, 700)
    time.sleep(1.2)
    t0 = time.time() - born
    d = Driver(page)
    script(d)
    d.hold(0.5)
    t1 = time.time() - born
    page.close()
    vid = page.video.path()
    ctx.close()
    os.replace(vid, OUT / f"{name}.webm")
    meta[name] = {"t0": round(t0, 2), "length": round(t1 - t0, 2)}
    print(f"{name}: t0 {t0:.2f}s, {t1 - t0:.1f}s of action")


def beat3(d):
    # The replay page's own pick: the cursor picks n001 and its reading is on the page.
    d.glide(900, 380, 0.6)
    d.pick("n001", 1.0)
    d.hold(1.2)
    d.scroll_to("document.querySelector('.wish-head')", 14, 1.4)
    d.hold(4.8)


def beat4(d):
    d.scroll_to("document.querySelector('[data-tab]')", 30, 0.3)
    for nid in ("n002", "n004", "n005"):
        d.pick(nid, 0.8)
        d.hold(1.15)


def beat5(d):
    d.scroll_to("document.querySelector('[data-tab]')", 30, 0.3)
    d.pick("n007", 0.7)
    d.hold(0.8)
    d.pick("n008", 1.0)
    d.hold(4.5)
    d.glide(d.x - 60, d.y + 50, 1.2)
    d.hold(1.0)


def beat8(d):
    d.pick("n010", 1.0)
    d.glide(1000, 640, 1.6)
    d.hold(7.8)


SHOTS = [
    ("ins-b3", "?w=n010", beat3),
    ("ins-b4", "?w=n010", beat4),
    ("ins-b5", "?w=n010", beat5),
    ("ins-b8", "?w=n010", beat8),
]


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url")
    ap.add_argument("--serve", action="store_true")
    ap.add_argument("--only")
    a = ap.parse_args()
    OUT.mkdir(exist_ok=True)
    server = None
    base = a.url
    try:
        if a.serve:
            web = ROOT / "web"
            subprocess.run(["npm", "run", "build"], cwd=web, check=True, stdout=subprocess.DEVNULL)
            port = free_port()
            server = subprocess.Popen(["npm", "run", "preview", "--", "--port", str(port)], cwd=web, start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            base = f"http://localhost:{port}"
            for _ in range(60):
                try:
                    socket.create_connection(("127.0.0.1", port), 1).close()
                    break
                except OSError:
                    time.sleep(1)
        if not base:
            sys.exit("give --serve or --url")
        meta_path = OUT / "captures.json"
        meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
        with sync_playwright() as p:
            browser = p.chromium.launch()
            for name, q, fn in SHOTS:
                if a.only and a.only != name:
                    continue
                shot(browser, base, name, q, fn, meta)
            browser.close()
        meta_path.write_text(json.dumps(meta, indent=1))
    finally:
        if server:
            os.killpg(server.pid, signal.SIGTERM)


if __name__ == "__main__":
    main()
