import { history, ownNodes } from '@owd/engine/graph';
import type { Branch, Node, Totals, World } from '@owd/engine/schema';
import { chargesOn, ledgerAt, trunkOf } from './facts';
import type { Charge } from './facts';
import { thumbUrl } from './media';

import type { Orientation } from './keys';
export { keyAction, moveFocus } from './keys';
export type { KeyAction, NavGraph, Orientation } from './keys';

/** Geometry in SVG user units. The thumbnail is the explorer's 96 x 54. */
export const G = {
  thumbW: 96,
  thumbH: 54,
  linePitch: 4, // a 2 px price line and a 2 px gap
  // row orientation (the desktop tab)
  pitch: 152,
  railGap: 20,
  topPad: 14, // room for the selection loop above the thumbnail
  labelH: 16,
  linesGap: 6,
  laneGap: 10,
  rowWidth: 1208,
  totalsW: 176,
  // column orientation (the phone and the tablet)
  colWidth: 358,
  rowH: 68,
  indent: 56,
  totalsH: 34,
} as const;

export interface PlacedNode {
  id: string;
  branch: string;
  lane: number;
  /** Position in the branch's history (0 = the trunk's first wish). */
  col: number;
  /** 1-based position in the branch's history, for labels. */
  n: number;
  x: number;
  y: number;
  /** Where the stopped price (if this wish's fork contradicts one) is named, in the column tab. */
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
  /** SVG path data for the elbow from a fork's parent wish to its first wish. */
  connectors: { from: string; to: string; d: string }[];
  trunkFirst: string;
  trunkLast: string;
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

/** Live prices first, oldest first, then the stopped ones: the stopped end in ticks and are named below the live ones. */
function rowOrder(charges: Charge[]): Charge[] {
  return [...charges.filter((c) => c.stopIndex === null), ...charges.filter((c) => c.stopIndex !== null)];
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

export function layoutTab(world: World, opts: { orientation: Orientation }): TabLayout {
  const lanes = laneInfos(world);
  const nav = navigation(lanes);
  const trunkNodes = lanes[0]!.own;
  const base = { orientation: opts.orientation, trunkFirst: trunkNodes[0]!.id, trunkLast: trunkNodes[trunkNodes.length - 1]!.id };
  return opts.orientation === 'row' ? { ...base, ...layoutRow(world, lanes, nav) } : { ...base, ...layoutColumn(world, lanes, nav) };
}

type Nav = ReturnType<typeof navigation>;
type Body = Omit<TabLayout, 'orientation' | 'trunkFirst' | 'trunkLast'>;

function totalsOf(world: World, l: LaneInfo): Totals {
  return ledgerAt(world, l.branch.id, l.own[l.own.length - 1]!.id);
}

function layoutRow(world: World, lanes: LaneInfo[], nav: Nav): Body {
  const nodes: PlacedNode[] = [];
  const lines: PlacedLine[] = [];
  const placed: PlacedLane[] = [];
  const connectors: Body['connectors'] = [];
  const xOf = (col: number) => col * G.pitch;
  const maxCol = Math.max(...lanes.map((l) => l.start + l.own.length - 1));
  const width = Math.max(G.rowWidth, xOf(maxCol) + G.thumbW + 24 + G.totalsW);
  let top = 0;
  for (const l of lanes) {
    const rows = rowOrder(l.charges);
    const hasStopped = rows.some((c) => c.stopIndex !== null);
    const height = G.topPad + G.thumbH + G.labelH + (rows.length ? G.linesGap + rows.length * G.linePitch + (hasStopped ? 12 : 0) : 0) + G.laneGap;
    const nodeY = top + G.topPad;
    const railX = l.start > 0 ? xOf(l.start) - G.railGap : 0;
    l.own.forEach((n, i) => {
      const col = l.start + i;
      nodes.push({ id: n.id, branch: l.branch.id, lane: l.index, col, n: col + 1, x: xOf(col), y: nodeY, stops: n.arbiter.contradicts, ...nav.get(n.id)! });
    });
    const endX = xOf(l.start + l.own.length - 1) + G.thumbW;
    rows.forEach((c, k) => {
      const y = top + G.topPad + G.thumbH + G.labelH + G.linesGap + k * G.linePitch + 1;
      const x1 = c.index >= l.start ? xOf(c.index) + G.thumbW / 2 : railX;
      const x2 = c.stopIndex === null ? endX : Math.max(x1 + 8, xOf(c.stopIndex));
      lines.push({ owner: c.node, lane: l.index, branch: l.branch.id, row: k, x1, y1: y, x2, y2: y, stoppedAt: c.stoppedAt });
    });
    if (l.branch.from_node !== null) {
      const parent = nodes.find((p) => p.id === l.branch.from_node)!;
      const first = nodes.find((p) => p.id === l.own[0]!.id)!;
      connectors.push({
        from: parent.id,
        to: first.id,
        d: `M${parent.x + G.thumbW} ${parent.y + G.thumbH / 2}H${railX}V${first.y + G.thumbH / 2}H${first.x}`,
      });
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
  // Connectors are drawn after every lane is placed, so a parent in any earlier lane is found.
  return { width, height: top, lanes: placed, nodes, lines, connectors };
}

function layoutColumn(world: World, lanes: LaneInfo[], nav: Nav): Body {
  const nodes: PlacedNode[] = [];
  const lines: PlacedLine[] = [];
  const placed: PlacedLane[] = [];
  const connectors: Body['connectors'] = [];
  const M = 6;
  const gutter = (l: LaneInfo) => rowOrder(l.charges).length * G.linePitch;
  const trunkX = M + gutter(lanes[0]!) + 8;
  const laneX = (l: LaneInfo) => (l.depth === 0 ? trunkX : trunkX + l.depth * G.indent);
  const info = new Map<string, { top: number }>(); // per lane: where its first row starts
  const nodeBox = new Map<string, PlacedNode>();
  let y = 8;

  const emit = (l: LaneInfo) => {
    const firstTop = y;
    l.own.forEach((n, i) => {
      const col = l.start + i;
      const p: PlacedNode = { id: n.id, branch: l.branch.id, lane: l.index, col, n: col + 1, x: laneX(l), y, stops: n.arbiter.contradicts, ...nav.get(n.id)! };
      nodes.push(p);
      nodeBox.set(n.id, p);
      y += G.rowH;
      for (const child of lanes.filter((c) => c.branch.from_node === n.id)) emit(child);
    });
    info.set(l.branch.id, { top: firstTop });
    // The lane's own totals follow its last wish (and any forks off it).
    const index = l.index;
    placed.push({ branch: l.branch.id, name: l.branch.name, index, depth: l.depth, top: firstTop, height: y - firstTop + G.totalsH, totals: totalsOf(world, l), totalsAt: { x: laneX(l), y } });
    y += G.totalsH;
  };
  emit(lanes[0]!);

  for (const l of lanes) {
    const rows = rowOrder(l.charges);
    const { top } = info.get(l.branch.id)!;
    const gx = laneX(l) - 10 - rows.length * G.linePitch + 1;
    const laneEnd = nodeBox.get(l.own[l.own.length - 1]!.id)!.y + G.thumbH;
    rows.forEach((c, k) => {
      const x = gx + k * G.linePitch;
      const ownerBox = c.index >= l.start ? nodeBox.get(l.hist[c.index]!.id)! : null;
      const y1 = ownerBox ? ownerBox.y + G.thumbH / 2 : top;
      let y2 = laneEnd;
      if (c.stopIndex !== null) {
        const stopBox = nodeBox.get(l.hist[c.stopIndex]!.id)!;
        y2 = Math.max(y1 + 10, stopBox.y);
      }
      lines.push({ owner: c.node, lane: l.index, branch: l.branch.id, row: k, x1: x, y1, x2: x, y2, stoppedAt: c.stoppedAt });
    });
    if (l.branch.from_node !== null) {
      const parent = nodeBox.get(l.branch.from_node)!;
      const first = nodeBox.get(l.own[0]!.id)!;
      connectors.push({ from: parent.id, to: first.id, d: `M${parent.x + 12} ${parent.y + G.thumbH}V${first.y + G.thumbH / 2}H${first.x}` });
    }
  }
  placed.sort((a, b) => a.index - b.index);
  return { width: G.colWidth, height: y, lanes: placed, nodes, lines, connectors };
}

// ---- markup -----------------------------------------------------------------------------------

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (name: string, v: string | null): string => (v === null ? '' : ` data-${name}="${v}"`);
const num = (n: number): string => String(Math.round(n * 10) / 10);
const credits = (n: number): string => n.toLocaleString('en-GB', { maximumFractionDigits: 0 });

/** Greedy wrap to at most `lines` lines of `max` characters; the last is cut with an ellipsis. */
export function wrap(text: string, max: number, lines: number): string[] {
  const out: string[] = [];
  let cur = '';
  const words = text.split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    if (cur && (cur + ' ' + w).length > max) {
      out.push(cur);
      cur = w;
      if (out.length === lines - 1) {
        cur = words.slice(i).join(' ');
        break;
      }
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  return out.map((l, i) => (i === lines - 1 && l.length > max ? `${l.slice(0, max - 1).trimEnd()}…` : l));
}

function loop(cx: number, cy: number): string {
  // A grease-pencil loop: two arcs that overshoot where they meet.
  const rx = 62;
  const ry = 36;
  return `M${num(cx - rx)} ${num(cy + 3)}A${rx} ${ry} 0 0 1 ${num(cx + rx)} ${num(cy - 2)}A${rx} ${ry} 0 0 1 ${num(cx - rx + 9)} ${num(cy - 7)}`;
}

export interface TabMarkup {
  selected: string;
}

/** The tab as SVG markup. Selection is a state of the markup (aria-pressed, the loop, the gold line); the page script moves it. */
export function tabSvg(world: World, layout: TabLayout, opts: TabMarkup): string {
  const byId = new Map(world.nodes.map((n) => [n.id, n]));
  const branchName = new Map(world.branches.map((b) => [b.id, b.name]));
  const row = layout.orientation === 'row';
  const parts: string[] = [];
  parts.push(
    `<svg class="tab-svg tab-svg--${layout.orientation}" data-orientation="${layout.orientation}" data-first="${layout.trunkFirst}" data-last="${layout.trunkLast}" role="group" aria-label="The tab: each wish on the trunk and its forks, with a line for every price still being paid" viewBox="0 0 ${layout.width} ${layout.height}" width="${layout.width}" height="${layout.height}" xmlns="http://www.w3.org/2000/svg">`,
  );
  // Connectors first, so the wishes sit on them.
  for (const c of layout.connectors) parts.push(`<path class="connector" d="${c.d}" data-from="${c.from}" data-to="${c.to}"/>`);
  // Price lines.
  for (const l of layout.lines) {
    const own = l.owner === opts.selected ? ' is-own' : '';
    parts.push(`<path class="price${own}" d="M${num(l.x1)} ${num(l.y1)}${row ? `H${num(l.x2)}` : `V${num(l.y2)}`}" data-price-of="${l.owner}" data-lane="${l.branch}"/>`);
    if (l.stoppedAt !== null) {
      const t = row ? `M${num(l.x2)} ${num(l.y2 - 4)}V${num(l.y2 + 4)}` : `M${num(l.x2 - 4)} ${num(l.y2)}H${num(l.x2 + 4)}`;
      parts.push(`<path class="tick" d="${t}" data-price-of="${l.owner}"/>`);
      if (row) parts.push(`<text class="stopped" x="${num(l.x2 + 8)}" y="${num(l.y2 + 9)}">${l.owner} stopped</text>`);
    }
  }
  // Wishes.
  for (const p of layout.nodes) {
    const n = byId.get(p.id)!;
    const sel = p.id === opts.selected;
    const w = G.thumbW;
    const h = G.thumbH;
    const label = `${n.wish.text} Wish ${p.id}, ${branchName.get(p.branch) ?? p.branch}.`;
    parts.push(
      `<g class="node" role="button" tabindex="${sel ? 0 : -1}" aria-pressed="${sel}" aria-label="${esc(label)}" data-node="${p.id}" data-branch="${p.branch}"${attr('prev', p.prev)}${attr('next', p.next)}${attr('up', p.up)}${attr('down', p.down)}>`,
      `<rect class="hit" x="${p.x - 6}" y="${p.y - 6}" width="${w + 12}" height="${h + (row ? 28 : 12)}"/>`,
      `<image href="${thumbUrl(p.id)}" x="${p.x}" y="${p.y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`,
      `<rect class="frame" x="${p.x + 0.5}" y="${p.y + 0.5}" width="${w - 1}" height="${h - 1}"/>`,
    );
    if (row) {
      parts.push(`<text class="num" x="${p.x + w / 2}" y="${p.y + h + 13}" text-anchor="middle">${p.id}</text>`);
    } else {
      const tx = p.x + w + 8;
      const max = p.lane === 0 ? 30 : 22;
      parts.push(`<text class="num" x="${tx}" y="${p.y + 12}">${p.id}</text>`);
      wrap(n.wish.text, max, 2).forEach((ln, i) => parts.push(`<text class="words" x="${tx}" y="${p.y + 27 + i * 14}">${esc(ln)}</text>`));
      if (p.stops) parts.push(`<text class="stopped" x="${tx}" y="${p.y + 55}">${p.stops} stopped</text>`);
    }
    parts.push(`<path class="loop" d="${loop(p.x + w / 2, p.y + h / 2)}"/>`, `<rect class="ring" x="${p.x - 3}" y="${p.y - 3}" width="${w + 6}" height="${h + 6}"/>`, `</g>`);
  }
  // A fork's lane starts far to the right; its left is where the fork says what it did.
  if (row) {
    for (const l of layout.lanes) {
      if (l.branch === 'trunk') continue;
      const first = world.nodes.filter((n) => n.branch === l.branch).sort((a, b) => a.order - b.order)[0]!;
      const target = first.arbiter.contradicts ? byId.get(first.arbiter.contradicts) : undefined;
      const y = l.top + G.topPad;
      parts.push(`<g class="lane-note" data-lane="${l.branch}"><text class="cap" x="0" y="${y + 12}">${esc(l.name.charAt(0).toUpperCase() + l.name.slice(1))}</text>`);
      const lines = [`Forks from ${first.parent}, contradicting ${first.arbiter.contradicts}:`, ...(target ? wrap(`“${target.wish.text}”`, 48, 2) : [])];
      lines.forEach((ln, i) => parts.push(`<text class="lab" x="0" y="${y + 28 + i * 14}">${esc(ln)}</text>`));
      parts.push('</g>');
    }
  }
  // Totals at each branch's end.
  for (const l of layout.lanes) {
    const t = l.totals;
    const items: [number, string][] = [[t.wishes, t.wishes === 1 ? 'wish' : 'wishes'], [t.standing, 'standing'], [t.charge_wishes, 'charge-wishes'], [t.credits, 'credits']];
    if (row) {
      const fx = l.totalsAt.x + 44;
      parts.push(`<g class="totals" data-lane="${l.branch}">`, `<text class="cap" x="${l.totalsAt.x}" y="${l.totalsAt.y + 10}">${l.branch === 'trunk' ? 'Trunk' : 'This fork'}</text>`);
      items.forEach(([v, lab], i) => {
        const y = l.totalsAt.y + 26 + i * 14;
        parts.push(`<text class="fig" x="${fx}" y="${y}" text-anchor="end">${credits(v)}</text><text class="lab" x="${fx + 8}" y="${y}">${lab}</text>`);
      });
      parts.push(`</g>`);
    } else {
      const y = l.totalsAt.y + 14;
      parts.push(
        `<g class="totals" data-lane="${l.branch}"><text class="lab" x="${l.totalsAt.x}" y="${y}">${esc(l.branch === 'trunk' ? 'trunk' : l.name)}: ${credits(items[0]![0])} ${items[0]![1]} · ${credits(items[1]![0])} standing</text>`,
        `<text class="lab" x="${l.totalsAt.x}" y="${y + 14}">${credits(items[2]![0])} charge-wishes · ${credits(items[3]![0])} credits</text></g>`,
      );
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}
