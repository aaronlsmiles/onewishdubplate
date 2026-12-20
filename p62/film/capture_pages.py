#!/usr/bin/env python3
"""Capture the page inserts for the P62 film: the live line art test page, driven by script, a visible cursor drawn over it.

    python3 p62/film/capture_pages.py                  # every beat, against the public page
    python3 p62/film/capture_pages.py --only b03       # one beat
    python3 p62/film/capture_pages.py --url http://localhost:4321/does-line-art-hide-less

Output (gitignored): p62/film/capture/<beat>.webm and captures.json ({beat: {"t0": seconds into the video where the scripted
action starts, "length": seconds of action}}). The window is 1920x1080 with the page zoomed 1.5, so it is laid out at its
designed ~1280 CSS px wide and the video is a sharp 1920x1080 (the viewer's svh-based sizes are pinned to the 720 px window height). The "P02 as shipped" column is hidden in the capture: its counts are from a superseded
take (n010-billed-final-0) and the film has no room to say so.
"""
import argparse
import json
import math
import os
import pathlib
import sys
import time

from playwright.sync_api import sync_playwright

OUT = pathlib.Path(__file__).resolve().parent / "capture"
URL = "https://onewishdubplate.studionephele.com/does-line-art-hide-less"
VIEW = {"width": 1920, "height": 1080}
GOLD = "#8f6410"

# The cursor is a popover so it stays above the viewer's modal dialog (both live in the top layer; the later one wins, so it is
# raised again whenever the dialog opens).
INIT_JS = """
(() => {
  const css = document.createElement('style');
  css.textContent = 'body { zoom: 1.5; } .lat-ship, .lat-gap { display: none !important; } ' +
    '.lat-viewer { height: min(calc(720px - 2 * var(--margin)), 920px) !important; } ' +
    '.lat-viewer .lat-vid, .lat-viewer .lat-frames { width: min(100%, 600px) !important; }';
  const mk = () => {
    document.head.appendChild(css);
    const d = document.createElement('div');
    d.id = '__cursor';
    d.setAttribute('popover', 'manual');
    d.style.cssText = 'position:fixed;inset:auto;left:0;top:0;margin:0;padding:0;border:0;background:none;overflow:visible;width:36px;height:36px;pointer-events:none;transform:translate(-100px,-100px);';
    d.innerHTML = '<svg width="36" height="36" viewBox="0 0 30 30" style="overflow:visible"><circle id="__ring" cx="3" cy="2" r="0" fill="none" stroke="__GOLD__" stroke-width="3" opacity="0"/><path d="M3 2 L3 23 L9 18 L13.3 27 L17 25.4 L12.8 16.6 L20.6 16.6 Z" fill="#1c1915" stroke="#e2e2de" stroke-width="1.8" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(d);
    const raise = () => { try { d.hidePopover(); d.showPopover(); } catch (e) {} };
    raise();
    new MutationObserver(raise).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });
    addEventListener('mousemove', (e) => { d.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
    addEventListener('mousedown', () => {
      const r = d.querySelector('#__ring');
      r.animate([{ r: 4, opacity: 0.95 }, { r: 26, opacity: 0 }], { duration: 520, easing: 'ease-out' });
    }, true);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', mk); else mk();
})();
""".replace("__GOLD__", GOLD)


class Driver:
    def __init__(self, page):
        self.page = page
        self.x, self.y = 1250, 600

    def park(self, x, y):
        self.page.mouse.move(x, y)
        self.x, self.y = x, y

    def glide(self, x, y, dur=0.9):
        # Progress follows the wall clock, not a step count: each CDP call takes a few ms, so a fixed number of sleeps overruns.
        x0, y0 = self.x, self.y
        t0 = time.time()
        while True:
            k = min(1.0, (time.time() - t0) / dur)
            e = 0.5 - 0.5 * math.cos(math.pi * k)
            self.page.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e)
            if k >= 1.0:
                break
            time.sleep(0.008)
        self.x, self.y = x, y

    def center(self, sel, nth=0, fx=0.5, fy=0.5):
        b = self.page.locator(sel).nth(nth).bounding_box()
        return b["x"] + b["width"] * fx, b["y"] + b["height"] * fy

    def to(self, sel, dur=0.9, nth=0, fx=0.5, fy=0.5):
        x, y = self.center(sel, nth, fx, fy)
        self.glide(x, y, dur)

    def click(self, sel, dur=0.9, nth=0):
        self.to(sel, dur, nth)
        time.sleep(0.15)
        self.page.mouse.down()
        self.page.mouse.up()

    def doc_y(self, sel, offset):
        return self.page.evaluate("([s, o]) => scrollY + document.querySelector(s).getBoundingClientRect().top - o", [sel, offset])

    def jump(self, sel, offset):
        self.page.evaluate(f"window.scrollTo(0, {self.doc_y(sel, offset)})")
        time.sleep(0.25)

    def scroll_by(self, dy, dur):
        y0 = self.page.evaluate("scrollY")
        t0 = time.time()
        while True:
            k = min(1.0, (time.time() - t0) / dur)
            self.page.evaluate(f"window.scrollTo(0, {y0 + dy * (0.5 - 0.5 * math.cos(math.pi * k))})")
            if k >= 1.0:
                break
            time.sleep(0.008)

    def scroll_to(self, sel, offset, dur):
        self.scroll_by(self.doc_y(sel, offset) - self.page.evaluate("scrollY"), dur)

    def hold(self, s):
        time.sleep(s)


ROW = "tr:has(.lat-id)"


def b01(d):
    d.jump(".lat-bar", 74)
    return lambda: (d.glide(*d.center(".lat-heads th:nth-of-type(2) .lat-look"), 0.9), d.hold(0.7),
                    d.click('.lat-bar [data-seed-switch] button:has-text("2")', 0.8), d.hold(2.2))


def b02(d):
    d.jump(".lat-first", 480)
    return lambda: (d.park(1180, 700), d.hold(1.0), d.scroll_by(-60, 5.0), d.hold(0.4))


def b03(d):
    d.jump(".lat-heads", 70)

    def act():
        d.hold(0.3)
        for i in range(1, 6):
            d.glide(*d.center(f".lat-heads th:nth-of-type({i}) .lat-look"), 0.45)
            d.hold(0.1)
        d.glide(1240, 560, 0.4)
        d.scroll_to(f"{ROW}:nth-of-type(8)", 100, 4.2)
        d.hold(0.3)
    return act


def b04(d):
    d.jump(f"{ROW}:nth-of-type(2)", 120)

    def act():
        d.hold(0.5)
        d.click("[data-play]", 0.9, nth=1)
        d.hold(4.2)
    return act


def b05(d):
    d.jump(f"{ROW}:nth-of-type(2)", 120)

    def act():
        d.park(*d.center('a[data-clip="s02-L-1"]'))
        d.hold(0.1)
        d.click('a[data-clip="s02-Hd-1"]', 0.6)
        d.hold(1.7)
    return act


def b06(d):
    d.jump("#said-h", 36)

    def act():
        d.hold(0.6)
        d.glide(*d.center(".verdict:visible tbody tr:nth-of-type(1) td:nth-of-type(1)", 0, 0.3), 0.9)
        d.glide(*d.center(".verdict:visible tbody tr:nth-of-type(8) td:nth-of-type(1)", 0, 0.3), 3.6)
        d.hold(1.0)
    return act


def b07(d):
    # Captured at 3840x2160 with the page zoomed 3 (the same 1280 px layout), so the edit can cut a 1:1 punch-in on the figure.
    d.jump("#learned-h", 90)
    # The list beside the figure is made invisible (its space stays), so the punch-in holds the figure on paper with no half-cut words.
    d.page.add_style_tag(content=".lat-items { visibility: hidden; }")
    b = d.page.locator(".lat-swing").bounding_box()
    d.meta["fig"] = [round(b["x"]), round(b["y"]), round(b["width"]), round(b["height"])]

    def act():
        d.hold(0.3)
        d.park(b["x"] + b["width"] * 0.3, b["y"] + b["height"] + 200)
        for k in range(3):
            d.glide(*d.center(".lat-swing .sw-row", k, 0.55), 0.9)
            d.hold(1.7)
    return act


def b09(d):
    d.jump("#blue-h", 24)

    # Timed to the line (Aaron, 20 Dec): the cursor stays with the guides until the voice reaches "When the same lines were
    # scrambled" (6.2 s into the read, 6.5 s into the beat after the 0.3 s lead), and never points at the Scrambled bar, which
    # counts clips kept (8.0), not the 11 erased that the voice names.
    def act():
        d.hold(0.3)
        d.park(800, 640)
        d.hold(1.3)
        d.glide(*d.center(".lat-bdetail", 0, 0.55, 0.5), 0.9)
        d.hold(1.2)
        # To the Guides bar the long way round, under both pictures and up the paper on the right, so the cursor never
        # crosses the scrambled picture before its sentence.
        below = d.center(".lat-bdetail", 0, 0.55, 1.0)[1] + 18
        right = d.center(".lat-bstrip", 0, 0.92, 0.5)[0]
        d.glide(d.center(".lat-bdetail", 0, 0.55, 0.5)[0], below, 0.35)
        d.glide(right, below, 0.6)
        d.glide(*d.center(".lat-bstrip .sw-row", 0, 0.7), 0.45)
        d.hold(1.4)
        d.glide(*d.center(".lat-bdetail", 1, 0.55, 0.5), 0.8)
        d.hold(3.9)
    return act


def b10(d):
    # The bookend to b01: the same framing, the seed flipped there and back.
    d.jump(".lat-bar", 74)

    def act():
        d.park(*d.center(".lat-heads th:nth-of-type(3) .lat-look"))
        d.hold(0.3)
        d.click('.lat-bar [data-seed-switch] button:has-text("2")', 0.8)
        d.hold(1.3)
        d.click('.lat-bar [data-seed-switch] button:has-text("1")', 0.6)
        d.hold(1.6)
    return act


HIRES = {"b07": ({"width": 3840, "height": 2160}, 3.0)}
SHOTS = [("b01", b01), ("b02", b02), ("b03", b03), ("b04", b04), ("b05", b05), ("b06", b06), ("b07", b07), ("b09", b09), ("b10", b10)]


def shot(browser, url, name, setup, meta):
    view, zoom = HIRES.get(name, (VIEW, 1.5))
    ctx = browser.new_context(viewport=view, record_video_dir=str(OUT / "_raw"), record_video_size=view)
    ctx.add_init_script(INIT_JS.replace("zoom: 1.5", f"zoom: {zoom}"))
    page = ctx.new_page()
    born = time.time()
    page.goto(url, wait_until="networkidle")
    page.wait_for_selector("[data-seed-switch]:not([data-pending])", state="attached", timeout=15000)
    page.wait_for_selector("[data-play]:visible", timeout=15000)
    page.wait_for_timeout(1500)
    page.mouse.move(1250, 600)
    d = Driver(page)
    d.meta = {}
    act = setup(d)
    d.hold(0.8)
    t0 = time.time() - born
    act()
    d.hold(0.2)
    t1 = time.time() - born
    page.close()
    vid = page.video.path()
    ctx.close()
    os.replace(vid, OUT / f"{name}.webm")
    meta[name] = {"t0": round(t0, 2), "length": round(t1 - t0, 2), "size": [view["width"], view["height"]], **d.meta}
    print(f"{name}: t0 {t0:.2f}s, {t1 - t0:.1f}s of action")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=URL)
    ap.add_argument("--only")
    a = ap.parse_args()
    OUT.mkdir(exist_ok=True)
    meta_path = OUT / "captures.json"
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for name, fn in SHOTS:
            if a.only and a.only != name:
                continue
            shot(browser, a.url, name, fn, meta)
        browser.close()
    meta_path.write_text(json.dumps(meta, indent=1))


if __name__ == "__main__":
    sys.exit(main())
