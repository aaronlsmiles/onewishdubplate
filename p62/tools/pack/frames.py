"""Frame decoding and the picture layouts. Nothing is drawn on picture pixels; labels sit in white margins."""
import av
import numpy as np
from PIL import Image, ImageDraw, ImageFont

GAP = 6
CELL_GAP = 4
START_END_GAP = 12
LEFT_MARGIN = 28
TOP_MARGIN = 20
THUMB = (640, 360)


def probe(path):
    """Frame count and frame rate, from a full decode: container counts are unreliable for muxed H.264."""
    with av.open(str(path)) as c:
        s = c.streams.video[0]
        n = sum(1 for _ in c.decode(s))
        return n, float(s.average_rate)


def frames_at(path, indices):
    want = set(indices)
    got = {}
    with av.open(str(path)) as c:
        for i, f in enumerate(c.decode(c.streams.video[0])):
            if i in want:
                got[i] = f.to_ndarray(format="rgb24")
    return got


def strip_indices(n):
    """round(k*(n-1)/4) for k = 0..4, half up, in integers."""
    return [(2 * k * (n - 1) + 4) // 8 for k in range(5)]


def price_indices(n, fps):
    """First frame, the frames nearest 1.0 s and 2.0 s, last frame."""
    return [0, min(n - 1, int(fps + 0.5)), min(n - 1, int(2 * fps + 0.5)), n - 1]


def cut(size, k):
    """The k-th third boundary of a length, rounded half up."""
    return (2 * size * k + 3) // 6


def _white(w, h):
    return Image.new("RGB", (w, h), (255, 255, 255))


def _thumb(a):
    return Image.fromarray(a).resize(THUMB, Image.LANCZOS)


def stack(images, gap=GAP):
    w = max(i.width for i in images)
    out = _white(w, sum(i.height for i in images) + gap * (len(images) - 1))
    y = 0
    for im in images:
        out.paste(im, (0, y))
        y += im.height + gap
    return out


def glance_strip(frames):
    return stack([_thumb(a) for a in frames])


def price_grid(frames):
    t = [_thumb(a) for a in frames]
    out = _white(2 * THUMB[0] + GAP, 2 * THUMB[1] + GAP)
    for k, im in enumerate(t):
        out.paste(im, ((k % 2) * (THUMB[0] + GAP), (k // 2) * (THUMB[1] + GAP)))
    return out


def _font():
    return ImageFont.load_default(size=12)


def _label(img, text, centre, rotate=False):
    draw = ImageDraw.Draw(img)
    font = _font()
    box = draw.textbbox((0, 0), text, font=font)
    w, h = box[2] - box[0], box[3] - box[1]
    if not rotate:
        draw.text((centre[0] - w / 2 - box[0], centre[1] - h / 2 - box[1]), text, fill=(0, 0, 0), font=font)
        return
    tmp = _white(w + 4, h + 4)
    ImageDraw.Draw(tmp).text((2 - box[0], 2 - box[1]), text, fill=(0, 0, 0), font=font)
    tmp = tmp.rotate(90, expand=True)
    img.paste(tmp, (int(centre[0] - tmp.width / 2), int(centre[1] - tmp.height / 2)))


def row_image(first, last, row):
    """One grid row of the first frame above the same row of the last, at full size, in three cells."""
    h, w = first.shape[:2]
    ys = (cut(h, row), cut(h, row + 1))
    xs = [cut(w, k) for k in range(4)]
    rh = ys[1] - ys[0]
    width = LEFT_MARGIN + w + 2 * CELL_GAP
    out = _white(width, TOP_MARGIN + 2 * rh + START_END_GAP)
    for strip_no, frame in enumerate((first, last)):
        y0 = TOP_MARGIN + strip_no * (rh + START_END_GAP)
        for k in range(3):
            x0 = LEFT_MARGIN + xs[k] + k * CELL_GAP
            out.paste(Image.fromarray(frame[ys[0]:ys[1], xs[k]:xs[k + 1]]), (x0, y0))
        _label(out, ("start", "end")[strip_no], (LEFT_MARGIN / 2, y0 + rh / 2), rotate=True)
    for k in range(3):
        x0 = LEFT_MARGIN + xs[k] + k * CELL_GAP
        _label(out, f"{'ABC'[row]}{k + 1}", (x0 + (xs[k + 1] - xs[k]) / 2, TOP_MARGIN / 2))
    return out


def save_png(img, path):
    img.save(path, format="PNG", compress_level=6)
