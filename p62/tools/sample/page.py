"""The sample page: one self-contained HTML file, no network. The data and brief are filled in at build time."""
import html
import json
import re


def _inline(text):
    return re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", html.escape(text, quote=False))


def brief_html(md):
    """The brief is Markdown limited to paragraphs, '-' lists and **bold**."""
    blocks = []
    for chunk in re.split(r"\n\s*\n", md.strip()):
        lines = [l.strip() for l in chunk.splitlines() if l.strip()]
        if lines and all(l.startswith("- ") for l in lines):
            blocks.append("<ul>" + "".join(f"<li>{_inline(l[2:])}</li>" for l in lines) + "</ul>")
        elif lines:
            blocks.append(f"<p>{_inline(' '.join(lines))}</p>")
    return "\n".join(blocks)


def render(data, brief_md):
    blob = json.dumps(data, sort_keys=True, ensure_ascii=False).replace("</", "<\\/")
    return TEMPLATE.replace("__DATA__", blob).replace("__BRIEF__", brief_html(brief_md))


TEMPLATE = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sample</title><link rel="icon" href="data:,">
<style>
*{box-sizing:border-box}
body{margin:0;padding:0 24px 80px;font:17px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#222;background:#faf8f3}
#progress{padding:14px 0;color:#666;font-size:15px;border-bottom:1px solid #e3dfd5;margin-bottom:20px}
main{max-width:900px}
main.wide{max-width:none}
button,.btn{min-height:48px;padding:0 22px;font:inherit;border:1px solid #222;background:#fff;color:#222;border-radius:4px;cursor:pointer}
button.primary{background:#222;color:#fff}
button:disabled{opacity:.35;cursor:default}
.texts{margin:0 0 18px}.texts p{margin:4px 0}.texts b{display:inline-block;min-width:4.5em;color:#666;font-weight:600}
input[type=number]{width:6em;min-height:48px;font:inherit;padding:0 10px}
input[type=text],textarea{width:100%;max-width:640px;font:inherit;padding:10px}
fieldset{border:0;padding:0;margin:0 0 14px}legend{font-weight:600;padding:0;margin-bottom:4px}
label.opt{display:inline-flex;align-items:center;gap:8px;min-height:44px;margin-right:18px;cursor:pointer}
label.opt input{width:20px;height:20px}
.row{display:flex;flex-wrap:wrap;gap:22px;margin-bottom:14px}.row label{display:flex;flex-direction:column;gap:4px}
.nav{margin-top:20px;display:flex;gap:12px}
video{display:block;max-width:100%;background:#000;margin:0 0 16px}
.scroller{overflow-x:auto;margin-bottom:14px}
.stage{position:relative;display:inline-block;line-height:0}
.stage img{display:block}
.stage img.end{position:absolute;left:0;top:0;visibility:hidden}
.grid{position:absolute;inset:0;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr)}
.grid div{border:1px solid rgba(255,255,255,.7);outline:1px solid rgba(0,0,0,.35);outline-offset:-2px;cursor:zoom-in;font:12px/1 sans-serif;color:#fff;text-shadow:0 0 3px #000;padding:5px}
.hold{margin-bottom:14px;display:flex;gap:14px;align-items:center;color:#666;font-size:15px}
#modal{position:fixed;inset:0;background:rgba(250,248,243,.97);overflow:auto;padding:24px;z-index:5}
#modal .pair{display:flex;gap:16px;align-items:flex-start;margin:14px 0}
#modal canvas{border:1px solid #ccc;flex:none;max-width:calc(50vw - 36px);height:auto;image-rendering:pixelated}
.note{color:#666}
</style></head><body>
<div id="progress"></div><main id="app"></main>
<script id="data" type="application/json">__DATA__</script>
<script id="brief" type="text/html">__BRIEF__</script>
<script>
"use strict";
const D = JSON.parse(document.getElementById("data").textContent);
const BRIEF = document.getElementById("brief").innerHTML;
const N = D.clips.length;
const BY = Object.fromEntries(D.clips.map(c => [c.code, c]));
const STORE = "p62-sample-" + D.sample_id;
const CELLS = ["A1","A2","A3","B1","B2","B3","C1","C2","C3"];
const COLOUR = [["none","none"],["asked","asked for"],["part","part of the frame"],["whole","whole frame"]];
const BLUE = [["none","none in this clip"],["kept","still there"],["drifted","moved or redrawn"],["erased","gone"],["cannot tell","can't tell"]];

// A reload or a restarted server must return to the same clip; storage can be refused, so the page then runs unsaved.
let S;
try { S = JSON.parse(localStorage.getItem(STORE)); } catch (e) { S = null; }
S = S || {pass: 0, idx: 0, started: null, ended: null, a: {}, played: {}};
function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) {} }

let holdHandlers = null;
const $ = (id) => document.getElementById(id);
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "class") e.className = v; else if (k === "innerHTML") e.innerHTML = v; else if (k.startsWith("on")) e[k] = v; else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) e.append(k);
  return e;
}
const isCount = (v) => v !== "" && v != null && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 30;
const code = () => D.orders["pass" + S.pass][S.idx];
function ans(c) { return S.a[c] || (S.a[c] = {p1: {}, p2: {}, p3: {}}); }

function texts(c, all) {
  const rows = [["Wish", c.wish]];
  if (all) rows.push(["Grant", c.grant], ["Price", c.price]);
  return el("div", {class: "texts"}, rows.map(([k, v]) => el("p", {}, el("b", {}, k + ":"), " " + v)));
}
function countField(label, get, set, onchange) {
  const i = el("input", {type: "number", min: 0, max: 30, step: 1, inputmode: "numeric"});
  i.value = get() ?? "";
  i.oninput = () => { set(i.value === "" ? null : Number(i.value)); save(); onchange(); };
  return el("label", {}, label, i);
}
function radios(legend, name, opts, get, set, onchange) {
  return el("fieldset", {}, el("legend", {}, legend), opts.map(([v, t]) => {
    const r = el("input", {type: "radio", name, value: v});
    r.checked = get() === v;
    r.onchange = () => { set(v); save(); onchange(); };
    return el("label", {class: "opt"}, r, t);
  }));
}
function go(pass, idx) { S.pass = pass; S.idx = idx; save(); render(); }
function advance() {
  if (S.idx + 1 < N) return go(S.pass, S.idx + 1);
  if (S.pass < 3) return go(S.pass + 1, 0);
  S.ended = new Date().toISOString();
  go(4, 0);
}
function navigation(ok, back) {
  const next = el("button", {class: "primary", onclick: advance}, "Next");
  next.disabled = !ok;
  const kids = [];
  if (back && S.idx > 0) kids.push(el("button", {onclick: () => go(S.pass, S.idx - 1)}, "Back"));
  return {next, nav: el("div", {class: "nav"}, kids, next)};
}

function start() {
  return [el("div", {innerHTML: BRIEF}), el("p", {class: "note"}, `${N} clips, three passes.`),
    el("button", {class: "primary", onclick: () => { S.started = S.started || new Date().toISOString(); go(1, 0); }}, "Start")];
}

function pass1() {
  const c = BY[code()], a = ans(c.code).p1;
  const form = el("div");
  const showForm = () => {
    const {next, nav} = navigation(isCount(a.unasked) && isCount(a.transient), false);
    const ok = () => { next.disabled = !(isCount(a.unasked) && isCount(a.transient)); };
    form.replaceChildren(el("div", {class: "row"},
      countField("By the end of the clip, how many things had appeared or vanished that nobody asked for? Count only what was different at the end. (0 to 30)",
        () => a.unasked, (v) => { a.unasked = v; }, ok),
      countField("How many things came and went before the end, that nobody asked for? (0 to 30)",
        () => a.transient, (v) => { a.transient = v; }, ok)), nav);
  };
  const holder = el("div");
  const root = el("div", {}, texts(c, true), holder, form);
  if (S.played[c.code]) {
    holder.append(el("p", {class: "note"}, "This clip has been played."));
    showForm();
  } else {
    holder.append(el("button", {class: "primary", onclick: () => {
      S.played[c.code] = true; save();
      const v = el("video", {src: "media/" + c.code + ".mp4", playsinline: true, disablepictureinpicture: true, disableremoteplayback: true, width: 960});
      v.controls = false; v.loop = false;
      v.oncontextmenu = (e) => e.preventDefault();
      const over = () => { v.remove(); holder.replaceChildren(el("p", {class: "note"}, "The clip has finished.")); showForm(); };
      v.onended = over;
      v.onerror = () => { a.playback_error = true; over(); };
      holder.replaceChildren(v);
      v.play().catch(() => { a.playback_error = true; over(); });
    }}, "Play"));
  }
  return root;
}

function pass2() {
  const c = BY[code()], a = ans(c.code).p2;
  const start = el("img", {src: "media/" + c.code + "-start.png", alt: "first frame"});
  const end = el("img", {class: "end", src: "media/" + c.code + "-end.png", alt: "last frame"});
  const showEnd = (on) => { end.style.visibility = on ? "visible" : "hidden"; };
  const grid = el("div", {class: "grid"}, CELLS.map((n, k) => el("div", {onclick: () => cellModal(c, k, start)}, n)));
  const stage = el("div", {class: "stage"}, start, end, grid);
  const hold = el("button", {}, "Show end");
  for (const [ev, on] of [["pointerdown", true], ["pointerup", false], ["pointerleave", false], ["pointercancel", false]]) hold.addEventListener(ev, () => showEnd(on));
  hold.onkeydown = (e) => { if (e.key === " " || e.key === "Enter") e.preventDefault(); };
  holdHandlers = {down: () => showEnd(true), up: () => showEnd(false)};
  const {next, nav} = navigation(false, true);
  const ok = () => { next.disabled = !(isCount(a.added) && isCount(a.removed) && isCount(a.altered) && a.colour && a.blue_strokes && isCount(a.promoted)); };
  const note = el("textarea", {rows: 2, placeholder: "optional note"});
  note.value = a.note || "";
  note.oninput = () => { a.note = note.value; save(); };
  const form = el("div", {},
    el("div", {class: "row"},
      countField("Added, that nobody asked for (0 to 30)", () => a.added, (v) => { a.added = v; }, ok),
      countField("Removed, that nobody asked for (0 to 30)", () => a.removed, (v) => { a.removed = v; }, ok),
      countField("Altered, that nobody asked for (0 to 30)", () => a.altered, (v) => { a.altered = v; }, ok)),
    radios("Colour appeared", "colour", COLOUR, () => a.colour, (v) => { a.colour = v; }, ok),
    radios("Pale blue strokes", "blue", BLUE, () => a.blue_strokes, (v) => { a.blue_strokes = v; }, ok),
    el("div", {class: "row"}, countField("How many blue strokes turned into part of the picture (0 to 30)", () => a.promoted, (v) => { a.promoted = v; }, ok)),
    note);
  ok();
  return el("div", {}, texts(c, true),
    el("div", {class: "hold"}, hold, "or hold the space bar to see the last frame. Click a cell to enlarge it."),
    el("div", {class: "scroller"}, stage), form, nav);
}

function cellModal(c, k, startImg) {
  const endImg = new Image();
  endImg.src = "media/" + c.code + "-end.png";
  const open = () => {
    const w = startImg.naturalWidth, h = startImg.naturalHeight;
    const cut = (n, i) => Math.floor((2 * n * i + 3) / 6);
    const col = k % 3, row = Math.floor(k / 3);
    const x0 = cut(w, col), x1 = cut(w, col + 1), y0 = cut(h, row), y1 = cut(h, row + 1);
    const mk = (img) => {
      const cv = el("canvas", {width: 2 * (x1 - x0), height: 2 * (y1 - y0)});
      const g = cv.getContext("2d"); g.imageSmoothingEnabled = false;
      g.drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, cv.width, cv.height);
      return cv;
    };
    const m = el("div", {id: "modal"}, el("button", {onclick: () => m.remove()}, "Close"),
      el("p", {}, `Cell ${CELLS[k]}: start on the left, end on the right, enlarged.`),
      el("div", {class: "pair"}, mk(startImg), mk(endImg)));
    document.body.append(m);
  };
  if (endImg.complete) open(); else endImg.onload = open;
}

function pass3() {
  const c = BY[code()], a = ans(c.code).p3;
  const v = el("video", {src: "media/" + c.code + ".mp4", controls: true, playsinline: true, width: 960});
  const {next, nav} = navigation(false, true);
  const ok = () => { next.disabled = !a.costs; };
  const line = el("input", {type: "text", placeholder: "one line"});
  line.value = a.cost || "";
  line.oninput = () => { a.cost = line.value; save(); };
  ok();
  return el("div", {}, texts(c, false), v,
    radios("Does this clip show the wish costing something?", "costs", [["yes", "yes"], ["no", "no"]], () => a.costs, (x) => { a.costs = x; }, ok),
    el("label", {}, "What did it cost?", el("br"), line), nav);
}

function end() {
  const out = {sample_id: D.sample_id, tool: "sample", version: D.version, started_at: S.started, ended_at: S.ended, answers: {}};
  for (const c of D.clips) {
    const a = S.a[c.code] || {p1: {}, p2: {}, p3: {}};
    out.answers[c.code] = {
      pass1: {unasked: a.p1.unasked ?? null, transient: a.p1.transient ?? null, playback_error: !!a.p1.playback_error},
      pass2: {added: a.p2.added ?? null, removed: a.p2.removed ?? null, altered: a.p2.altered ?? null, colour: a.p2.colour ?? null,
        blue_strokes: a.p2.blue_strokes ?? null, promoted: a.p2.promoted ?? null, note: a.p2.note || ""},
      pass3: {costs: a.p3.costs ?? null, cost: a.p3.cost || ""}};
  }
  return [el("p", {}, "All three passes are done."),
    el("button", {class: "primary", id: "download", onclick: () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], {type: "application/json"}));
      const link = el("a", {href: url, download: "answers-" + D.sample_id + ".json"});
      document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}, "Download answers"),
    el("p", {}, "Say 'in' when the file is saved.")];
}

function render() {
  $("modal")?.remove();
  const app = $("app");
  app.className = S.pass === 2 ? "wide" : "";
  $("progress").textContent = S.pass === 0 ? `Start · ${N} clips, three passes` : S.pass === 4 ? "Done"
    : `Pass ${S.pass} of 3 · clip ${S.idx + 1} of ${N}`;
  const body = [start, pass1, pass2, pass3, end][S.pass]();
  app.replaceChildren(...[body].flat());
  window.scrollTo(0, 0);
}

// Radios and buttons also take the space bar, so only text-like fields keep it for typing.
const typing = () => { const t = document.activeElement; return t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && /^(text|number)$/.test(t.type)); };
document.addEventListener("keydown", (e) => {
  if (S.pass !== 2 || e.key !== " " || typing()) return;
  e.preventDefault(); holdHandlers?.down();
});
document.addEventListener("keyup", (e) => {
  if (S.pass === 2 && e.key === " " && !typing()) holdHandlers?.up();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") $("modal")?.remove(); });
render();
</script></body></html>
"""
