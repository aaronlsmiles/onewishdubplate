import { ledgerAt } from '@owd/engine/apply';
import { history, ownNodes } from '@owd/engine/graph';
import type { Branch, Node, Totals, World } from '@owd/engine/schema';
import { chargesOn, trunkOf } from './facts';
import { figure, wishes } from './format';
import { branchLabel } from './wishes';
import type { Charge } from './facts';
import { vlabel } from './label';
import { thumbUrl } from './media';

import type { Orientation } from './keys';
export type { Orientation } from './keys';

/** Geometry in SVG user units. The thumbnail is the explorer's 96 x 54. */
export const G = {
  thumbW: 96,
  thumbH: 54,
  linePitch: 4, // a 2 px price line and a 2 px gap
  // row orientation (the desktop tab)
  pitch: 144,
  railGap: 20,
  stub: 28, // a stopped price arrives at the rail from the left and ends in a tick
  topPad: 6, // room for the selection loop above the thumbnail
  linesGap: 8,
  laneGap: 4,
  laneMin: 84, // tall enough for the totals block
  rowWidth: 1174, // the tab's content box at 1440 (1208 column, 1 px borders, 16 px padding): drawn at its own size
  totalsW: 176,
  // column orientation (the phone, the tablet and the list-detail pane)
  colWidth: 324, // the content box at 390
  wideFrom: 560, // from this width the column tab sets its totals to the right of the wishes
  rowH: 62,
  indent: 56,
  totalsH: 38, // the totals text ends 3 px above where the next wish's loop starts
  gutter: 6,
  // type
  charW: 6.3, // an average 12 px Geist character, to fit text before it is drawn
  lineH: 14,
} as const;

/** The row tab fits its box (1174 at 1440; it narrows a little to 1100), but never below this share of its drawn size: a longer trunk scrolls sideways instead. */
export const ROW_MIN_SCALE = 0.85;

/** Where the selection loop sits: an ellipse round the thumbnail, never wider than the gap to the text beside it. */
export const LOOP = { row: { rx: 60, ry: 32 }, column: { rx: 54, ry: 32 } } as const;

export interface PlacedNode {
  id: string;
  branch: string;
  lane: number;
  /** Position in the branch's history (0 = the trunk's first wish). */
  col: number;
  x: number;
  y: number;
  /** The wish this one's fork contradicts, named under its words in the column tab. */
  stops: string | null;
  /** Neighbours for the keys. In the row tab: prev/next walk left and right, up/down change lane. */
  prev: string | null;
  next: string | null;
  /** The first wish of the lane below/above that forks at this wish (or beside it, for siblings). */
  down: string | null;
  up: string | null;
}

export interface PlacedLine {
  /** The wish the price was taken at. */
  owner: string;
  lane: number;
  branch: string;
  row: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** The fork wish that stops the price, when this line ends in a tick. */
  stoppedAt: string | null;
}

/** Text the layout places itself (so a test can check nothing overlaps): lane notes and the stopped labels of the row tab. */
export interface PlacedText {
  kind: 'note-cap' | 'note' | 'stopped';
  lane: string;
  x: number;
  /** Baseline. */
  y: number;
  anchor: 'start' | 'end';
  text: string;
}

export interface PlacedLane {
  branch: string;
  name: string;
  index: number;
  depth: number;
  top: number;
  height: number;
  totals: Totals;
  /** Top-left of the totals block. */
  totalsAt: { x: number; y: number };
}

export interface TabLayout {
  orientation: Orientation;
  width: number;
  height: number;
  lanes: PlacedLane[];
  nodes: PlacedNode[];
  lines: PlacedLine[];
  texts: PlacedText[];
  /** SVG path data for the elbow from a fork's parent wish to its first wish. */
  connectors: { from: string; to: string; d: string }[];
  trunkFirst: string;
  trunkLast: string;
}

/** A box for a placed text, from its average width: enough to see two labels collide. */
export function textBox(t: Pick<PlacedText, 'x' | 'y' | 'anchor' | 'text'>): { x1: number; x2: number; y1: number; y2: number } {
  const w = t.text.length * G.charW;
  const x1 = t.anchor === 'end' ? t.x - w : t.x;
  return { x1, x2: x1 + w, y1: t.y - 11, y2: t.y + 3 };
}

/** Lanes in drawing order: the trunk, then forks by where they fork (position in their own history), then id. */
export function orderLanes(world: World): Branch[] {
  const trunk = trunkOf(world);
  const pos = (b: Branch) => history(world, b.id).findIndex((n) => n.id === b.from_node);
  const forks = world.branches.filter((b) => b.id !== trunk.id).sort((a, b) => pos(a) - pos(b) || a.id.localeCompare(b.id));
  return [trunk, ...forks];
}

interface LaneInfo {
  branch: Branch;
  index: number;
  hist: Node[];
  own: Node[];
  /** Index in `hist` of the lane's first own wish. */
  start: number;
  charges: Charge[];
  depth: number;
}

function laneInfos(world: World): LaneInfo[] {
  const lanes = orderLanes(world);
  const depthOf = (b: Branch): number => {
    if (b.from_node === null) return 0;
    const parent = world.nodes.find((n) => n.id === b.from_node);
    return 1 + depthOf(world.branches.find((x) => x.id === parent?.branch) as Branch);
  };
  return lanes.map((branch, index) => {
    const hist = history(world, branch.id);
    const own = ownNodes(world, branch.id);
    const start = own[0] ? hist.findIndex((n) => n.id === own[0]!.id) : hist.length;
    // A charge that stopped before this lane starts never reaches it.
    const charges = chargesOn(world, branch.id).filter((c) => c.stopIndex === null || c.stopIndex >= start);
    return { branch, index, hist, own, start, charges, depth: depthOf(branch) };
  });
}

/** The neighbours the keys use, from the tree alone (the same in both orientations). */
function navigation(lanes: LaneInfo[]) {
  const firstOf = (l: LaneInfo) => l.own[0]?.id ?? null;
  const siblings = (fromNode: string) => lanes.filter((l) => l.branch.from_node === fromNode).map(firstOf).filter((x): x is string => x !== null);
  const nav = new Map<string, { prev: string | null; next: string | null; down: string | null; up: string | null }>();
  for (const l of lanes) {
    l.own.forEach((n, i) => {
      const prev = l.hist[l.start + i - 1]?.id ?? null;
      const next = l.own[i + 1]?.id ?? null;
      let down = siblings(n.id)[0] ?? null;
      let up: string | null = null;
      if (i === 0 && l.branch.from_node !== null) {
        const sibs = siblings(l.branch.from_node);
        const at = sibs.indexOf(n.id);
        down = down ?? sibs[at + 1] ?? null;
        up = at > 0 ? (sibs[at - 1] ?? null) : l.branch.from_node;
      }
      nav.set(n.id, { prev, next, down, up });
    });
  }
  return nav;
}

/** The visitors' lane (the room page): the branch the visitor wishes that carry on from n010 are drawn on. It is a lane like a fork's, opened at the
 *  last wish of the trunk, so everything below that draws a fork draws it: the rail, the price lines and their ticks, the totals, the keys. */
export const VISITOR_LANE = 'visitors';

/**
 * The room's world as the tab draws it. The room replays every visitor wish on top of the trunk, so the visitors' first wishes sit on the trunk branch, after n010.
 * The tab draws them apart, beneath the canonical graph: those nodes move to a lane of their own opened at n010 (`VISITOR_LANE`), and nothing else changes.
 * A visitor fork (vb1, ...) stays the branch it is and drops from the wish it contradicts, as a canonical fork does. With no visitors it returns the world itself.
 */
export function visitorLaneWorld(world: World, visitors: readonly string[]): World {
  const ids = new Set(visitors);
  if (ids.size === 0) return world;
  const trunk = trunkOf(world).id;
  const own = world.nodes.filter((n) => n.branch === trunk && ids.has(n.id)).sort((a, b) => a.order - b.order);
  const first = own[0];
  if (!first || first.parent === null) return world;
  const opened = { ...world, nodes: world.nodes.map((n) => (n.branch === trunk && ids.has(n.id) ? { ...n, branch: VISITOR_LANE } : n)) };
  const branch: Branch = { id: VISITOR_LANE, name: VISITOR_LANE, from_node: first.parent, inherited: ledgerAt(world, first.parent) };
  return { ...opened, branches: [...opened.branches, branch] };
}

export interface TabOptions {
  orientation: Orientation;
  /** The width the SVG is drawn at, in px: the content box it will sit in. Defaults suit 1440 (row) and 390 (column). */
  width?: number;
  /** The room's visitor wishes (node ids): drawn as a lane beneath the canonical graph (`visitorLaneWorld`). Absent: the replay's tab, unchanged. */
  visitors?: readonly string[];
}

export function layoutTab(canonical: World, opts: TabOptions): TabLayout {
  const world = visitorLaneWorld(canonical, opts.visitors ?? []);
  const lanes = laneInfos(world);
  const nav = navigation(lanes);
  const trunkNodes = lanes[0]!.own;
  const base = { orientation: opts.orientation, trunkFirst: trunkNodes[0]!.id, trunkLast: trunkNodes[trunkNodes.length - 1]!.id };
  return opts.orientation === 'row'
    ? { ...base, ...layoutRow(world, lanes, nav, opts.width ?? G.rowWidth) }
    : { ...base, ...layoutColumn(world, lanes, nav, opts.width ?? G.colWidth) };
}

type Nav = ReturnType<typeof navigation>;
type Body = Omit<TabLayout, 'orientation' | 'trunkFirst' | 'trunkLast'>;

function totalsOf(world: World, l: LaneInfo): Totals {
  return ledgerAt(world, l.own[l.own.length - 1]!.id);
}

/** "Contradicts n002: “Run a river…”", cut to `max` characters. */
function contradictionNote(world: World, first: Node, max: number): string {
  const id = first.arbiter.contradicts;
  const target = id ? world.nodes.find((n) => n.id === id) : undefined;
  const full = target ? `Contradicts ${vlabel(id!)}: “${target.wish.text}”` : `Forks from ${vlabel(first.parent ?? '')}`;
  return full.length <= max ? full : `${full.slice(0, Math.max(0, max - 2)).trimEnd()}…”`;
}

/**
 * A kept branch: a canonical branch whose first wish contradicts nothing. It was opened to keep wishes from the room (`engine witness`),
 * not by a contradiction, so it is named for what it is ("Room") rather than called a fork. The visitors' lane is never one.
 */
export function isKeptBranch(world: World, branchId: string): boolean {
  if (branchId === VISITOR_LANE) return false;
  const b = world.branches.find((x) => x.id === branchId);
  const first = world.nodes.find((n) => n.branch === branchId);
  return !!b && b.from_node !== null && !!first && first.arbiter.contradicts === null;
}

/** What a kept branch says in the empty left of its row. */
function keptNote(from: string, max: number): string {
  const full = `Wishes kept from the room · from ${vlabel(from)}`;
  return full.length <= max ? full : `${full.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** The head of a lane's totals: "Trunk", "Visitors", a kept branch's own name, or "This fork". */
function totalsHead(world: World, branchId: string, depth: number): string {
  if (depth === 0) return 'Trunk';
  if (branchId === VISITOR_LANE) return 'Visitors';
  return isKeptBranch(world, branchId) ? esc(branchLabel(world, branchId)) : 'This fork';
}

/** What the visitors' lane says in the empty left of its row: it is not a contradiction, it is the room carrying on. */
function visitorNote(from: string, max: number): string {
  const full = `Wishes from the room, after ${vlabel(from)}`;
  return full.length <= max ? full : `${full.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function layoutRow(world: World, lanes: LaneInfo[], nav: Nav, requested: number): Body {
  const nodes: PlacedNode[] = [];
  const lines: PlacedLine[] = [];
  const texts: PlacedText[] = [];
  const placed: PlacedLane[] = [];
  const connectors: Body['connectors'] = [];
  const xOf = (col: number) => col * G.pitch;
  const maxCol = Math.max(...lanes.map((l) => l.start + l.own.length - 1));
  const width = Math.max(requested, xOf(maxCol) + G.thumbW + 36 + G.totalsW);
  let top = 0;
  for (const l of lanes) {
    const nodeY = top + G.topPad;
    const railX = l.start > 0 ? xOf(l.start) - G.railGap : 0;
    const firstRowY = nodeY + G.thumbH + G.linesGap + 1;
    l.own.forEach((n, i) => {
      const col = l.start + i;
      nodes.push({ id: n.id, branch: l.branch.id, lane: l.index, col, x: xOf(col), y: nodeY, stops: n.arbiter.contradicts, ...nav.get(n.id)! });
    });
    const endX = xOf(l.start + l.own.length - 1) + G.thumbW;
    let labelY = -Infinity;
    l.charges.forEach((c, k) => {
      const y = firstRowY + k * G.linePitch;
      const fromRail = c.index < l.start;
      if (c.stopIndex === null) {
        lines.push({ owner: c.node, lane: l.index, branch: l.branch.id, row: k, x1: fromRail ? railX : xOf(c.index) + G.thumbW / 2, y1: y, x2: endX, y2: y, stoppedAt: null });
        return;
      }
      // A stopped price arrives at the rail from the left and ends in a tick there; its label sits to the left of the stub,
      // pushed down past the previous label so two never overlap.
      const x2 = c.stopIndex <= l.start ? railX : Math.max(xOf(c.stopIndex) - 4, G.stub);
      const x1 = Math.max(0, x2 - G.stub);
      lines.push({ owner: c.node, lane: l.index, branch: l.branch.id, row: k, x1, y1: y, x2, y2: y, stoppedAt: c.stoppedAt });
      labelY = Math.max(y + 4, labelY + 13);
      texts.push({ kind: 'stopped', lane: l.branch.id, x: x1 - 6, y: labelY, anchor: 'end', text: `${vlabel(c.node)} stopped` });
    });
    const linesBottom = l.charges.length ? firstRowY + (l.charges.length - 1) * G.linePitch + 1 : nodeY + G.thumbH;
    const labelsBottom = labelY > -Infinity ? labelY + 3 : 0;
    const height = Math.max(G.laneMin, Math.max(linesBottom, labelsBottom) - top + G.laneGap);
    if (l.branch.from_node !== null) {
      const parent = nodes.find((p) => p.id === l.branch.from_node)!;
      const first = nodes.find((p) => p.id === l.own[0]!.id)!;
      connectors.push({ from: parent.id, to: first.id, d: `M${parent.x + G.thumbW} ${parent.y + G.thumbH / 2}H${railX}V${first.y + G.thumbH / 2}H${first.x}` });
      // The fork says what it did in the empty left of its lane, in two lines that stop before the rail.
      const max = Math.min(54, Math.floor((railX - 12) / G.charW));
      texts.push({ kind: 'note-cap', lane: l.branch.id, x: 0, y: nodeY + 12, anchor: 'start', text: branchLabel(world, l.branch.id) });
      if (max >= 12) texts.push({ kind: 'note', lane: l.branch.id, x: 0, y: nodeY + 28, anchor: 'start', text: l.branch.id === VISITOR_LANE ? visitorNote(l.branch.from_node!, max) : isKeptBranch(world, l.branch.id) ? keptNote(l.branch.from_node!, max) : contradictionNote(world, l.own[0]!, max) });
    }
    placed.push({
      branch: l.branch.id,
      name: l.branch.name,
      index: l.index,
      depth: l.depth,
      top,
      height,
      totals: totalsOf(world, l),
      totalsAt: { x: width - G.totalsW, y: nodeY + 2 },
    });
    top += height;
  }
  return { width, height: top, lanes: placed, nodes, lines, texts, connectors };
}

function layoutColumn(world: World, lanes: LaneInfo[], nav: Nav, width: number): Body {
  const nodes: PlacedNode[] = [];
  const lines: PlacedLine[] = [];
  const placed: PlacedLane[] = [];
  const connectors: Body['connectors'] = [];
  const wide = width >= G.wideFrom;
  const trunkX = G.gutter + lanes[0]!.charges.length * G.linePitch + 8;
  // Forks nest one indent deeper each; a deep chain (ten visitor forks) would carry its tiles and words past the drawing's edge (and a hit rect to a negative
  // width), so the step shrinks just as far as it must for the deepest lane's tile and its twelve-character first line to fit. Ordinary depths keep the full step.
  const deepest = Math.max(0, ...lanes.map((l) => l.depth));
  const room = width - (wide ? G.totalsW + 12 : 0) - trunkX - (G.thumbW + 10 + Math.ceil(12 * G.charW) + 4);
  const step = deepest > 0 ? Math.max(4, Math.min(G.indent, Math.floor(room / deepest))) : G.indent;
  const laneX = (l: LaneInfo) => trunkX + l.depth * step;
  const info = new Map<string, { top: number }>(); // per lane: where its first row starts
  const nodeBox = new Map<string, PlacedNode>();
  let y = 8;

  const emit = (l: LaneInfo) => {
    const firstTop = y;
    l.own.forEach((n, i) => {
      const col = l.start + i;
      const p: PlacedNode = { id: n.id, branch: l.branch.id, lane: l.index, col, x: laneX(l), y, stops: n.arbiter.contradicts, ...nav.get(n.id)! };
      nodes.push(p);
      nodeBox.set(n.id, p);
      y += G.rowH;
      const children = lanes.filter((c) => c.branch.from_node === n.id);
      // Wide, a lane's totals sit beside its last wish and run 72 px down (a row is 62): when lanes hang from that wish (Room and the visitors from
      // n010), the first of them starts below the totals, or its own totals would land inside them.
      if (wide && i === l.own.length - 1 && children.length) y = Math.max(y, p.y + 2 + TOTALS_BLOCK_H + 12);
      for (const child of children) emit(child);
    });
    info.set(l.branch.id, { top: firstTop });
    // The lane's totals follow its last wish (and any forks off it): under it when narrow, to the right of it when wide.
    const last = nodeBox.get(l.own[l.own.length - 1]!.id)!;
    const totalsAt = wide ? { x: width - G.totalsW, y: last.y + 2 } : { x: laneX(l), y };
    placed.push({ branch: l.branch.id, name: l.branch.name, index: l.index, depth: l.depth, top: firstTop, height: y - firstTop, totals: totalsOf(world, l), totalsAt });
    y += wide ? 12 : G.totalsH;
  };
  emit(lanes[0]!);

  for (const l of lanes) {
    const { top } = info.get(l.branch.id)!;
    const gx = laneX(l) - 10 - l.charges.length * G.linePitch + 1;
    const laneEnd = nodeBox.get(l.own[l.own.length - 1]!.id)!.y + G.thumbH;
    l.charges.forEach((c, k) => {
      const x = gx + k * G.linePitch;
      const ownerBox = c.index >= l.start ? nodeBox.get(l.hist[c.index]!.id)! : null;
      const y1 = ownerBox ? ownerBox.y + G.thumbH / 2 : top;
      let y2 = laneEnd;
      if (c.stopIndex !== null) y2 = Math.max(y1 + 10, nodeBox.get(l.hist[c.stopIndex]!.id)!.y);
      lines.push({ owner: c.node, lane: l.index, branch: l.branch.id, row: k, x1: x, y1, x2: x, y2, stoppedAt: c.stoppedAt });
    });
    if (l.branch.from_node !== null) {
      const parent = nodeBox.get(l.branch.from_node)!;
      const first = nodeBox.get(l.own[0]!.id)!;
      connectors.push({ from: parent.id, to: first.id, d: `M${parent.x + 12} ${parent.y + G.thumbH}V${first.y + G.thumbH / 2}H${first.x}` });
    }
  }
  placed.sort((a, b) => a.index - b.index);
  return { width, height: y, lanes: placed, nodes, lines, texts: [], connectors };
}

// ---- markup -----------------------------------------------------------------------------------

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (name: string, v: string | null): string => (v === null ? '' : ` data-${name}="${v}"`);
const num = (n: number): string => String(Math.round(n * 10) / 10);

/** Full-width characters (CJK, kana, Hangul, full-width forms, emoji) draw about twice as wide as a Latin one at the tab's type size. */
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|\p{Extended_Pictographic}/u;
const wideCh = (c: string): boolean => WIDE.test(c);
/** How many Latin characters wide a string draws. */
export const units = (s: string): number => { let n = 0; for (const c of s) n += wideCh(c) ? 2 : 1; return n; };
/** The longest start of `s` that draws within `max` units. */
const head = (s: string, max: number): string => { let n = 0; let out = ''; for (const c of s) { n += wideCh(c) ? 2 : 1; if (n > max) break; out += c; } return out; };

/** Greedy wrap to at most `lines` lines of `max` Latin characters' width. The last line is cut with an ellipsis, and so is a word too long for a line.
 *  A run of full-width characters has no spaces to break at, so it breaks between characters. */
export function wrap(text: string, max: number, lines: number): string[] {
  const cut = (w: string) => (units(w) > max ? `${head(w, Math.max(1, max - 1))}…` : w);
  // Tokens: a space-separated word, or, in a word that holds full-width characters, one token per character that sets with no space before it.
  const toks: { t: string; sp: boolean }[] = [];
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (!WIDE.test(w)) { toks.push({ t: w, sp: true }); continue; }
    [...w].forEach((c, i) => toks.push({ t: c, sp: i === 0 }));
  }
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < toks.length; i++) {
    const { t, sp } = toks[i]!;
    const next = cur ? `${cur}${sp ? ' ' : ''}${t}` : t;
    if (units(next) <= max) {
      cur = next;
      continue;
    }
    if (out.length === lines - 1) {
      // No line left: what is here and the rest of the words become the last line, cut.
      const rest = [cur, ...toks.slice(i).map((k, j) => (k.sp && (j > 0 || cur) ? ' ' : '') + k.t)].join('').trim();
      out.push(units(rest) > max ? `${head(rest, Math.max(1, max - 1)).trimEnd()}…` : rest);
      return out;
    }
    if (cur) out.push(cur);
    cur = cut(t);
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * The selection loop: an ellipse round the thumbnail drawn the way a pencil does it, round once and a little past, the
 * last stretch a touch smaller. It stays inside `LOOP`, which clears the number inside the thumbnail and every label.
 */
export function loopPath(cx: number, cy: number, orientation: Orientation): string {
  const { rx, ry } = LOOP[orientation];
  const pt = (deg: number, k = 1): string => {
    const t = (deg * Math.PI) / 180;
    return `${num(cx + k * rx * Math.cos(t))} ${num(cy + k * ry * Math.sin(t))}`;
  };
  const arc = (deg: number, k = 1): string => `A${num(k * rx)} ${num(k * ry)} 0 0 1 ${pt(deg, k)}`;
  // Start just below the left edge, go clockwise (over the top) three thirds of a turn, then overshoot inside.
  return `M${pt(175)}${arc(295)}${arc(415)}${arc(535)}${arc(575, 0.9)}`;
}

/** Where a column-tab row's clickable area ends: before the totals when they sit beside the wishes, at the edge otherwise. */
const hitRight = (layout: TabLayout): number => (layout.width >= G.wideFrom ? layout.width - G.totalsW - 12 : layout.width - 2);

/** A visitor wish drawn as an ink tile with its number, not a thumbnail: its first frame is n010's, so a thumbnail would repeat one picture. */
export interface Tile {
  /** The number on the tile: v1 for v001. */
  label: string;
  /** The canonical node this wish became, when it was promoted. */
  promotedAs: string | null;
  /** Its drafts are still rendering (or are another visitor's): the tile says so and holds no words. */
  pending: boolean;
}

/** The scale a fixed-size row tab is drawn at: the whole drawing in the 1440 box when it fits, and never below ROW_MIN_SCALE (a longer one scrolls). */
export const fixedScale = (width: number): number => Math.max(ROW_MIN_SCALE, Math.min(1, G.rowWidth / width));

export interface TabMarkup {
  selected: string;
  /** The room's visitor wishes (by node id). Absent: every wish is a thumbnail, as on the replay. */
  tiles?: ReadonlyMap<string, Tile>;
  /** Draw the row tab at `fixedScale` in the SVG's own width and height, so it carries no inline style (a page under a CSP with no inline style). */
  fixedScale?: boolean;
}

/** The tab as SVG markup. Selection is a state of the markup (aria-pressed, the loop, the gold line); the page script moves it. */
/** The wide column's totals block, from its top: the head and four figures (tabSvg sets them at +10, then +26 to +68). */
const TOTALS_BLOCK_H = 72;
/** Characters of a visitor's words a row tile holds per line (11 px Geist in the tile's 96 px, less its margins). */
const TILE_CHARS = 14;
const TAB_LABEL = 'The tab: each wish on the trunk and its forks, with a line for every price still being paid';
const TAB_LABEL_ROOM = `${TAB_LABEL}, and the visitors’ wishes on their own lane after n010`;

export function tabSvg(world: World, layout: TabLayout, opts: TabMarkup): string {
  const byId = new Map(world.nodes.map((n) => [n.id, n]));
  const row = layout.orientation === 'row';
  const parts: string[] = [];
  parts.push(
    `<svg class="tab-svg tab-svg--${layout.orientation} tab-svg--w${layout.width}${row && opts.fixedScale ? ' tab-svg--fixed' : ''}"${row && !opts.fixedScale ? ` style="min-width:${Math.round(layout.width * ROW_MIN_SCALE)}px"` : ''} data-orientation="${layout.orientation}" data-first="${layout.trunkFirst}" data-last="${layout.trunkLast}" role="group" aria-label="${opts.tiles?.size ? TAB_LABEL_ROOM : TAB_LABEL}" viewBox="0 0 ${layout.width} ${layout.height}" width="${row && opts.fixedScale ? Math.round(layout.width * fixedScale(layout.width)) : layout.width}" height="${row && opts.fixedScale ? Math.round(layout.height * fixedScale(layout.width)) : layout.height}" xmlns="http://www.w3.org/2000/svg">`,
  );
  // Connectors first, so the wishes sit on them.
  for (const c of layout.connectors) parts.push(`<path class="connector" d="${c.d}" data-from="${c.from}" data-to="${c.to}"/>`);
  // Price lines.
  for (const l of layout.lines) {
    const own = l.owner === opts.selected ? ' is-own' : '';
    const d = `M${num(l.x1)} ${num(l.y1)}${row ? `H${num(l.x2)}` : `V${num(l.y2)}`}`;
    // The glow is the flash: a gold copy of the line, invisible at rest, whose opacity alone moves when the price takes hold (tab.css).
    parts.push(`<path class="price${own}" d="${d}" data-price-of="${l.owner}" data-lane="${l.branch}"/>`, `<path class="price-glow" d="${d}" aria-hidden="true"/>`);
    if (l.stoppedAt !== null) {
      const t = row ? `M${num(l.x2)} ${num(l.y2 - 4)}V${num(l.y2 + 4)}` : `M${num(l.x2 - 4)} ${num(l.y2)}H${num(l.x2 + 4)}`;
      parts.push(`<path class="tick" d="${t}" data-price-of="${l.owner}"/>`);
    }
  }
  for (const t of layout.texts) {
    const cls = t.kind === 'note-cap' ? 'cap' : t.kind === 'note' ? 'lab' : 'stopped';
    parts.push(`<text class="${cls}" x="${num(t.x)}" y="${num(t.y)}"${t.anchor === 'end' ? ' text-anchor="end"' : ''}>${esc(t.text)}</text>`);
  }
  // Wishes.
  const w = G.thumbW;
  const h = G.thumbH;
  const nodeNames = new Map(world.branches.map((b) => [b.id, branchLabel(world, b.id)]));
  for (const p of layout.nodes) {
    const n = byId.get(p.id)!;
    const sel = p.id === opts.selected;
    const tile = opts.tiles?.get(p.id);
    const label = tile
      ? tile.pending
        ? `A visitor's wish, its drafts still rendering. Wish ${tile.label}, ${nodeNames.get(p.branch)}.`
        : `${n.wish.text} Wish ${tile.label}, ${nodeNames.get(p.branch)}. From a visitor${tile.promotedAs ? `, promoted as ${tile.promotedAs}` : ''}.`
      : `${n.wish.text} Wish ${p.id}, ${nodeNames.get(p.branch)}.`;
    parts.push(
      `<g class="node${tile ? ' node--tile' : ''}" role="button" tabindex="${sel ? 0 : -1}" aria-pressed="${sel}" aria-label="${esc(label)}" data-node="${p.id}" data-branch="${p.branch}"${attr('prev', p.prev)}${attr('next', p.next)}${attr('up', p.up)}${attr('down', p.down)}>`,
      // Row tab: the thumbnail and a margin. Column tab: the whole row, words included, so the gaps between lines are clickable too.
      row
        ? `<rect class="hit" x="${p.x - 6}" y="${p.y - 6}" width="${w + 12}" height="${h + 12}"/>`
        : `<rect class="hit" x="${p.x - 6}" y="${p.y - 3}" width="${hitRight(layout) - p.x + 6}" height="${G.rowH - 2}"/>`,
    );
    if (tile) {
      // The tile: an ink outline with the wish's number (filled in ink only while selected), and a line under it for a promoted wish (a small mark and
      // the node it became) or a pending one. In the row, a ready wish also carries its first words, as the column sets them beside it.
      const sub = tile.pending ? 'drafting' : tile.promotedAs ? `as ${tile.promotedAs}` : '';
      const words = row && !sub ? wrap(n.wish.text, TILE_CHARS, 2) : [];
      parts.push(
        `<rect class="tile${tile.pending ? ' is-pending' : ''}" x="${p.x}" y="${p.y}" width="${w}" height="${h}"/>`,
        `<rect class="frame" x="${p.x + 0.5}" y="${p.y + 0.5}" width="${w - 1}" height="${h - 1}"/>`,
        words.length
          ? `<text class="tile-num tile-num--top" x="${p.x + 7}" y="${p.y + 17}">${esc(tile.label)}</text>`
          : `<text class="tile-num" x="${p.x + w / 2}" y="${p.y + (sub ? 27 : 33)}" text-anchor="middle">${esc(tile.label)}</text>`,
      );
      words.forEach((line, i) => parts.push(`<text class="tile-words" x="${p.x + 7}" y="${p.y + 32 + i * 13}">${esc(line)}</text>`));
      if (sub) parts.push(`<text class="tile-sub" x="${p.x + w / 2}" y="${p.y + 44}" text-anchor="middle">${esc(sub)}</text>`);
      if (tile.promotedAs) parts.push(`<path class="tile-mark" d="M${p.x + w - 16} ${p.y + 4}h12v12z"/>`);
    } else {
      parts.push(
        `<image href="${thumbUrl(p.id)}" x="${p.x}" y="${p.y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`,
        `<rect class="frame" x="${p.x + 0.5}" y="${p.y + 0.5}" width="${w - 1}" height="${h - 1}"/>`,
        // The wish's number sits inside the thumbnail, bottom centre: the one place the selection loop never crosses.
        `<rect class="chip" x="${p.x + 30}" y="${p.y + h - 16}" width="36" height="16"/>`,
        `<text class="num" x="${p.x + w / 2}" y="${p.y + h - 4}" text-anchor="middle">${p.id}</text>`,
      );
    }
    if (!row) {
      const tx = p.x + w + 10;
      const wide = layout.width >= G.wideFrom;
      const textW = (wide ? layout.width - G.totalsW - 12 : layout.width) - tx - 4;
      const lines = wrap(n.wish.text, Math.max(12, Math.floor(textW / G.charW)), 3);
      lines.forEach((ln, i) => parts.push(`<text class="words" x="${tx}" y="${p.y + 12 + i * G.lineH}">${esc(ln)}</text>`));
      if (p.stops) parts.push(`<text class="stopped" x="${tx}" y="${p.y + 12 + lines.length * G.lineH}">${vlabel(p.stops)} stopped</text>`);
    }
    parts.push(`<path class="loop" d="${loopPath(p.x + w / 2, p.y + h / 2, layout.orientation)}"/>`, `<rect class="ring" x="${p.x - 3}" y="${p.y - 3}" width="${w + 6}" height="${h + 6}"/>`, `</g>`);
  }
  // Totals at each branch's end. The figures are right-aligned in a column as wide as the longest of them (44 at the least), so a
  // seven-digit credit count never runs left out of the block.
  const figW = Math.max(44, Math.ceil(Math.max(...layout.lanes.flatMap((l) => Object.values(l.totals).map((v) => figure(v).length))) * G.charW) + 4);
  for (const l of layout.lanes) {
    const t = l.totals;
    const items: [number, string][] = [[t.wishes, wishes(t.wishes)], [t.standing, 'standing'], [t.charge_wishes, 'charge-wishes'], [t.credits, 'credits']];
    if (row || layout.width >= G.wideFrom) {
      const fx = l.totalsAt.x + figW;
      parts.push(`<g class="totals" data-lane="${l.branch}">`, `<text class="cap" x="${l.totalsAt.x}" y="${l.totalsAt.y + 10}">${totalsHead(world, l.branch, l.depth)}</text>`);
      items.forEach(([v, lab], i) => {
        const y = l.totalsAt.y + 26 + i * 14;
        parts.push(`<text class="fig" x="${fx}" y="${y}" text-anchor="end">${figure(v)}</text><text class="lab" x="${fx + 8}" y="${y}">${lab}</text>`);
      });
      parts.push(`</g>`);
    } else {
      const y = l.totalsAt.y + 14;
      const first = `${l.depth === 0 ? 'Trunk' : branchLabel(world, l.branch)}: ${figure(items[0]![0])} ${items[0]![1]} · ${figure(items[1]![0])} standing`;
      const second = `${figure(items[2]![0])} charge-wishes · ${figure(items[3]![0])} credits`;
      // A deep lane's indent can carry its totals past the drawing's edge: they move left just as far as they must to fit (never past the left edge).
      const tx = Math.max(0, Math.min(l.totalsAt.x, layout.width - Math.ceil(Math.max(first.length, second.length) * G.charW) - 2));
      parts.push(
        `<g class="totals" data-lane="${l.branch}"><text class="lab" x="${tx}" y="${y}">${esc(first)}</text>`,
        `<text class="lab" x="${tx}" y="${y + 14}">${esc(second)}</text></g>`,
      );
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}
