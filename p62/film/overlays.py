"""Overlay PNGs for the P62 film: ground, captions, title card and end card, set in Geist and Geist Mono.

Homebrew's ffmpeg has no libass or freetype, so every piece of text is an HTML element screenshotted with Playwright
and laid on with ffmpeg `overlay`. Fonts are the self-hosted subsets in web/public/fonts. Ink and paper, one gold:
the dark-ground gold (#bf9032) is the only one used, because every overlay sits on ink.
"""
import html
import pathlib

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
FONTS = HERE.parent.parent / "web" / "public" / "fonts"

INK, PAPER, MUTED, RULE, GOLD = "#1c1915", "#e2e2de", "#a29b8f", "#3a352e", "#bf9032"

# 9:16 is a page window (WIN) on an ink ground with the caption block beneath it (CAP_Y); 16:9 is the page full frame with the caption
# band along its foot.
G = {
    "16x9": dict(W=1920, H=1080, cap_px=44, cap_pad=(24, 64), title_px=92, sub_px=30, card_t=88, card_a=44, card_c=30, tag_px=26),
    "9x16": dict(W=1080, H=1920, cap_px=54, cap_pad=(0, 60), title_px=76, sub_px=28, card_t=84, card_a=38, card_c=32, tag_px=26,
                 win=(0, 150, 1080, 1200), cap_y=1420),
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


def caption(aspect, text):
    """A caption: 16:9 an ink band that sits on the foot of the frame; 9:16 an ink block in the caption zone."""
    g = G[aspect]
    pv, ph = g["cap_pad"]
    if aspect == "16x9":
        return (f'<div id="root" style="width:{g["W"]}px;background:{INK};border-top:1px solid {RULE};padding:{pv}px {ph}px;'
                f'font-size:{g["cap_px"]}px;font-weight:500;line-height:1.28">{e(text)}</div>')
    return (f'<div id="root" style="width:{g["W"]}px;height:{g["H"] - g["cap_y"] - 60}px;background:{INK};padding:0 {ph}px;'
            f'font-size:{g["cap_px"]}px;font-weight:500;line-height:1.3">{e(text)}</div>')


def title_card(aspect, title, sub):
    """The title, over the page: an ink panel with a gold rule."""
    g = G[aspect]
    return (f'<div id="root" style="width:{g["W"]}px;background:{INK};padding:{44 if aspect == "16x9" else 40}px 64px 40px;border-bottom:1px solid {RULE}">'
            f'<div style="font-size:{g["title_px"]}px;font-weight:600;line-height:1.05;letter-spacing:-0.01em">{e(title)}</div>'
            f'<div style="width:96px;height:4px;background:{GOLD};margin:26px 0 20px"></div>'
            f'<div class="mono" style="font-size:{g["sub_px"]}px;color:{MUTED}">{e(sub)}</div></div>')


def ground(aspect, label):
    """The 9:16 ink ground, with a small mono label above the page window."""
    g = G[aspect]
    return (f'<div id="root" style="position:relative;width:{g["W"]}px;height:{g["H"]}px;background:{INK}">'
            f'<div class="mono" style="position:absolute;left:60px;top:62px;font-size:{g["tag_px"]}px;color:{MUTED}">{e(label)}</div></div>')


def end_card(aspect, title, address, credits):
    g = G[aspect]
    host, _, path = address.partition("/")
    addr = f"{e(host)}<br>/{e(path)}" if aspect == "9x16" else e(address)
    lines = "".join(f'<div style="font-size:{g["card_c"]}px;color:{MUTED};margin-top:14px;line-height:1.35">{e(c)}</div>' for c in credits)
    return (f'<div id="root" style="position:relative;width:{g["W"]}px;height:{g["H"]}px;background:{INK};overflow:hidden">'
            f'<div style="position:absolute;left:64px;right:64px;top:50%;transform:translateY(-56%)">'
            f'<div style="font-size:{g["card_t"]}px;font-weight:600;line-height:1.05;letter-spacing:-0.01em">{e(title)}</div>'
            f'<div style="width:96px;height:4px;background:{GOLD};margin:34px 0 34px"></div>'
            f'<div class="mono" style="font-size:{g["card_a"]}px;color:{PAPER};line-height:1.3">{addr}</div>'
            f'<div style="margin-top:54px">{lines}</div></div></div>')


def render(items, outdir):
    """items: [(filename, html_fragment_with_id_root)] -> opaque PNGs in outdir (one browser, one page each)."""
    outdir = pathlib.Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1920, "height": 1920})
        for name, frag in items:
            doc = outdir / "_page.html"
            doc.write_text(f"<!doctype html><meta charset=utf-8><style>{font_css()}</style><body>{frag}</body>")
            pg.goto(doc.as_uri())
            pg.evaluate("document.fonts.ready")
            pg.wait_for_timeout(60)
            pg.locator("#root").screenshot(path=str(outdir / name))
        b.close()
