"""Overlay PNGs for the film: ground, captions, chips, slate and end card, set in Geist and Geist Mono.

Homebrew's ffmpeg has no libass or freetype, so every piece of text is an HTML element screenshotted with Playwright
(transparent background) and laid on with ffmpeg `overlay`. Fonts are the self-hosted subsets in web/public/fonts.
Tokens are docs/DESIGN.md's dark set: ink ground, paper text, ONE gold (used only for the price tick).
"""
import html
import pathlib

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
FONTS = HERE.parent / "web" / "public" / "fonts"
BUILD = HERE / "build"

INK, PAPER, MUTED, RULE, GOLD = "#1c1915", "#e2e2de", "#a29b8f", "#3a352e", "#d6a43c"

# Geometry per aspect. Lanes are 16:9 clips; every x/y is in output pixels.
G = {
    "16x9": dict(W=1920, H=1080, lane_w=900, lane_h=506, lanes=[(60, 176), (960, 176)], wish_y=44, wish_px=34, tag_px=24, role_y=702, role_px=30,
                 prog=(60, 776, 1800), chip_y=846, chip_px=30, band_px=40, band_pad=(22, 60), card_px=(96, 44, 30), page=(0, 0, 1920, 1080)),
    "9x16": dict(W=1080, H=1920, lane_w=960, lane_h=540, lanes=[(60, 250), (60, 868)], wish_y=56, wish_px=40, tag_px=26, role_y=[796, 1414], role_px=34,
                 prog=(60, 1496, 960), chip_y=1540, chip_px=34, band_px=52, band_pad=(34, 60), card_px=(88, 44, 34), page=(0, 456, 1080, 607)),
}


def font_css():
    return f"""
@font-face {{ font-family: Geist; src: url('file://{FONTS}/geist-latin.woff2') format('woff2'); font-weight: 100 900; }}
@font-face {{ font-family: 'Geist Mono'; src: url('file://{FONTS}/geist-mono-latin.woff2') format('woff2'); font-weight: 100 900; }}
* {{ box-sizing: border-box; margin: 0; }}
body {{ background: transparent; font-family: Geist, system-ui, sans-serif; color: {PAPER}; -webkit-font-smoothing: antialiased; }}
.mono {{ font-family: 'Geist Mono', ui-monospace, monospace; }}
"""


def e(s):
    return html.escape(s, quote=False)


def role_ys(g):
    ry = g["role_y"]
    return ry if isinstance(ry, list) else [ry, ry]


def lane_role_x(g, i):
    x, _ = g["lanes"][i]
    return x


def base_split(aspect, spec):
    """Opaque 1:1 ground for a split-screen segment: wish line, round tag, role captions, track, tick ghost, bill chip."""
    g = G[aspect]
    W, H = g["W"], g["H"]
    x0, py, pw = g["prog"]
    parts = []
    if spec.get("wish"):
        parts.append(f'<div style="position:absolute;left:60px;top:{g["wish_y"]}px;width:{W - 120}px;font-size:{g["wish_px"]}px;font-weight:600;line-height:1.2">'
                     f'<span class="mono" style="font-size:{g["wish_px"] - 8}px;font-weight:400;color:{MUTED};margin-right:18px">{e(spec["node"])}</span>“{e(spec["wish"])}”</div>')
    if spec.get("tag"):
        ty = g["wish_y"] + (g["wish_px"] * 1.25 * (2 if aspect == "9x16" and len(spec.get("wish", "")) > 34 else 1)) + 8
        parts.append(f'<div class="mono" style="position:absolute;left:60px;top:{ty}px;width:{W - 120}px;font-size:{g["tag_px"]}px;color:{MUTED}">{e(spec["tag"])}</div>')
    for i, role in enumerate(("If it were free", "What it cost")):
        x, _ = g["lanes"][i]
        parts.append(f'<div style="position:absolute;left:{x}px;top:{role_ys(g)[i]}px;font-size:{g["role_px"]}px;font-weight:600">{role}</div>')
    parts.append(f'<div style="position:absolute;left:{x0}px;top:{py}px;width:{pw}px;height:4px;background:{RULE}"></div>')
    if spec.get("tick_x") is not None:
        tx = spec["tick_x"]
        parts.append(f'<div style="position:absolute;left:{tx - 1}px;top:{py - 12}px;width:2px;height:28px;background:{GOLD};opacity:.55"></div>')
        parts.append(f'<div class="mono" style="position:absolute;left:{tx - 90}px;width:180px;white-space:nowrap;text-align:center;top:{py + 22}px;font-size:22px;color:{MUTED}">price {spec["tick_s"]:.1f} s</div>')
    if spec.get("chip"):
        parts.append(f'<div style="position:absolute;left:60px;top:{g["chip_y"]}px;font-size:{g["chip_px"]}px;color:{PAPER}">{spec["chip"]}</div>')
    return wrap(g, f'<div style="position:absolute;inset:0;background:{INK}"></div>' + "".join(parts), opaque=True)


def chip_taken(aspect, text):
    """Note under the billed lane's role caption, shown once the tick has passed: what the price was taken from."""
    g = G[aspect]
    x, _ = g["lanes"][1]
    return wrap(g, f'<div class="mono" style="position:absolute;left:{x}px;top:{role_ys(g)[1] + g["role_px"] + 12}px;font-size:{g["role_px"] - 8}px;color:{MUTED}">taken from \u201c{e(text)}\u201d</div>')


def band(aspect, text):
    """Caption: an ink band, paper text, auto height, to be placed at the bottom."""
    g = G[aspect]
    px, (pv, ph) = g["band_px"], g["band_pad"]
    return f'<div id="root" style="width:{g["W"]}px;background:{INK};border-top:1px solid {RULE};padding:{pv}px {ph}px;font-size:{px}px;font-weight:500;line-height:1.28">{e(text)}</div>'


def ground(aspect):
    g = G[aspect]
    return wrap(g, f'<div style="position:absolute;inset:0;background:{INK}"></div>', opaque=True)


def slate(aspect, title, lines):
    g = G[aspect]
    body = "".join(f'<div class="mono" style="font-size:{g["role_px"] - 6}px;color:{MUTED};margin-top:14px;line-height:1.35">{e(l)}</div>' for l in lines)
    inner = (f'<div style="position:absolute;inset:0;background:{INK}"></div>'
             f'<div style="position:absolute;left:60px;right:60px;top:50%;transform:translateY(-62%)">'
             f'<div style="border:2px dashed {MUTED};padding:44px 52px">'
             f'<div class="mono" style="font-size:{g["role_px"] - 8}px;color:{MUTED};letter-spacing:.08em">PLACEHOLDER</div>'
             f'<div style="font-size:{g["card_px"][0] * 0.5}px;font-weight:600;margin-top:14px;line-height:1.15">{e(title)}</div>{body}</div></div>')
    return wrap(g, inner, opaque=True)


def end_card(aspect, title, address, credit):
    g = G[aspect]
    t, a, c = g["card_px"]
    inner = (f'<div style="position:absolute;inset:0;background:{INK}"></div>'
             f'<div style="position:absolute;left:60px;right:60px;top:50%;transform:translateY(-58%)">'
             f'<div style="font-size:{t}px;font-weight:600;line-height:1.05">{e(title)}</div>'
             f'<div class="mono" style="font-size:{a * 0.62}px;color:{PAPER};margin-top:30px">{e(address)}</div>'
             f'<div style="font-size:{c}px;color:{MUTED};margin-top:56px;line-height:1.35;max-width:{g["W"] - 120}px">{e(credit)}</div></div>')
    return wrap(g, inner, opaque=True)


def wrap(g, inner, opaque=False):
    return f'<div id="root" style="position:relative;width:{g["W"]}px;height:{g["H"]}px;overflow:hidden">{inner}</div>'


def render(items, outdir=BUILD):
    """items: [(filename, html_fragment_with_id_root, opaque)] -> PNGs in outdir (one browser, one page each)."""
    outdir = pathlib.Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1920, "height": 1920})
        for name, frag, opaque in items:
            doc = outdir / "_page.html"
            doc.write_text(f"<!doctype html><meta charset=utf-8><style>{font_css()}</style><body>{frag}</body>")
            pg.goto(doc.as_uri())
            pg.evaluate("document.fonts.ready")
            pg.wait_for_timeout(60)
            pg.locator("#root").screenshot(path=str(outdir / name), omit_background=not opaque)
        b.close()
