// The room page's data, pure: what /room draws, built from the same read as GET /api/room (wish.ts roomData). Nothing here
// reads the Worker's bindings, so unit tests drive it with the harness's fakes. The page never calls its own api.
import type { Node, World } from '@owd/engine/schema';
import { secondsFor, type LaneName } from '@owd/engine/chain';
import { DEFAULT_NODE, selectedFromSearch } from '../state';
import { vlabel } from '../label';
import { visitorLaneWorld, type Tile } from '../timeline';
import type { LaneState, VisitorRow } from './db';
import type { Viewer } from './gate';
import { MESSAGES, visitorDayLine, type RoomData } from './wish';
import { ROOM_START } from './world';

/** The wish another visitor's drafts are still rendering for: their words are not shown until the lane shows them. */
export const MASKED_WISH = 'A visitor’s wish, still being drawn';
export const MASKED_PRICE = 'Shown when its drafts are ready.';
/** Both drafts start from n010's billed last frame; this is its still, the poster for every visitor draft. */
export const START_POSTER = '/world/stills/n010-start.webp';

export interface LaneInfo {
  status: LaneState | null;
  /** The public URL of the clip, once it is in R2. */
  url: string | null;
  seconds: number;
  /** The credits the lane still counts (0 when they were given back). */
  credits: number;
}
/** What the page knows of one visitor wish beyond the world: whose it is, how far along, what became of it. */
export interface VisitorInfo {
  id: string;
  /** v001 → v1. */
  label: string;
  mine: boolean;
  /** Done or promoted: the lane shows its words and plays its drafts. Otherwise its drafts are still rendering. */
  ready: boolean;
  promotedAs: string | null;
  lanes: Record<LaneName, LaneInfo>;
}

/** The wishbox as the server draws it: idle, a reading to take or leave, or drafts rendering. */
export type WishboxState =
  | { kind: 'idle' }
  | ({ kind: 'read' } & ReadingView)
  | ({ kind: 'rendering'; lanes: Record<LaneName, LaneState | null> } & ReadingView);

/** A reading as the wishbox shows it: the visitor's own words, the witness's reading and fields, and where the wish would go (after which wish, and what it contradicts). */
export interface ReadingView { id: string; wish: string; reading: string; paid_by: string; term: string; verdict: 'accrete' | 'fork'; after: string; contradicts: string | null }

export interface RoomPage {
  /** The room's world for drawing: every visitor wish replayed and set on its lane (visitorLaneWorld), text another visitor has not published masked, no prompts. */
  world: World;
  /** The canonical world, for the finding and the chain. */
  canonical: World;
  /** The visitor nodes in seq order. */
  ids: string[];
  infos: Map<string, VisitorInfo>;
  tiles: Map<string, Tile>;
  selected: string;
  wishbox: WishboxState;
  /** This visitor's most recent wish, when its drafts are ready: the page was reached after they finished. */
  justDone: string | null;
  open: boolean;
  left: number;
  perDay: number;
  /** The refusal the last form post got, as the page shows it. */
  error: { code: string; message: string } | null;
}

/** The refusal lines a `?e=` code may name. Anything else is ignored: the query is the visitor's, not the server's. */
export function errorFor(code: string | null, caps: { readingsVisitor: number }): { code: string; message: string } | null {
  if (code === null) return null;
  if (code === 'visitor_day') return { code, message: visitorDayLine(caps.readingsVisitor) };
  if (!Object.hasOwn(MESSAGES, code)) return null;
  return { code, message: MESSAGES[code as keyof typeof MESSAGES] };
}

/** A draft with its address taken off: another visitor's clip stays off the page until their wish is ready (a public URL, once seen, can't be taken back). */
const unaddressed = (lane: Node['lanes']['wished']): Node['lanes']['wished'] =>
  lane.probe ? { ...lane, probe: { ...lane.probe, path: '', url: undefined } } : lane;

/** A visitor node with nothing of what the lane has not published, and none of the prompts: the page needs the ledger's shape, not these. */
function scrub(n: Node, show: boolean): Node {
  const a = n.arbiter;
  return {
    ...n,
    lanes: show ? n.lanes : { wished: unaddressed(n.lanes.wished), billed: unaddressed(n.lanes.billed) },
    wish: show ? n.wish : { text: MASKED_WISH, paid_by: null, term: null },
    arbiter: {
      ...a,
      reading: show ? a.reading : '',
      fields: show ? a.fields : { paid_by: '', term: '' },
      grant: { ...a.grant, text: show ? a.grant.text : '', prompt: '' },
      price: { ...a.price, text: show ? a.price.text : MASKED_PRICE, taken_from: '', prompt: '' },
      reasoning: '',
    },
  };
}

const laneOf = (row: VisitorRow, lane: LaneName, node: Node, show: boolean): LaneInfo => {
  const probe = node.lanes[lane].probe;
  const status = row[`${lane}_status`];
  return {
    status,
    url: show && status === 'succeeded' && probe?.url ? probe.url : null,
    seconds: secondsFor('probe', lane),
    credits: probe?.credits ?? 0,
  };
};

export function roomPage(data: RoomData, viewer: Viewer, canonical: World, search: string): RoomPage {
  const { rw, rows, payload, latest } = data;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const infos = new Map<string, VisitorInfo>();
  const ids = rw.visitors.map((v) => v.id);
  const nodes = rw.world.nodes.map((n) => {
    const row = byId.get(n.id);
    if (!row || !ids.includes(n.id)) return n;
    const mine = row.email_hash === viewer.emailHash;
    const ready = row.status === 'done' || row.status === 'promoted';
    // A drafting visitor's clips stay hidden until the wish is ready, unless they are the viewer's own.
    const show = ready || mine;
    infos.set(n.id, { id: n.id, label: vlabel(n.id), mine, ready, promotedAs: row.promoted_as, lanes: { wished: laneOf(row, 'wished', n, show), billed: laneOf(row, 'billed', n, show) } });
    return scrub(n, show);
  });
  // Drawn as the tab draws it: the visitor wishes that carry on from n010 sit on a lane of their own, so the bill, the reading and the grey line name it.
  const world: World = visitorLaneWorld({ ...rw.world, nodes }, ids);
  const tiles = new Map<string, Tile>(ids.map((id) => {
    const i = infos.get(id)!;
    return [id, { label: i.label, promotedAs: i.promotedAs, pending: !i.ready }];
  }));
  const valid = world.nodes.map((n) => n.id);
  const selected = selectedFromSearch(search, valid, DEFAULT_NODE);
  const m = payload.mine;
  // A reading not yet taken would go after the lane's head; a taken one sits after its parent.
  const view = m && { id: m.id, wish: m.wish.text, reading: m.reading, paid_by: m.fields.paid_by, term: m.fields.term, verdict: m.verdict, after: m.parent ?? rw.visitors.at(-1)?.id ?? ROOM_START, contradicts: m.contradicts };
  const wishbox: WishboxState = !m || !view
    ? { kind: 'idle' }
    : m.status === 'read'
      ? { kind: 'read', ...view }
      : { kind: 'rendering', ...view, lanes: { wished: m.lanes.wished.status, billed: m.lanes.billed.status } };
  const q = new URLSearchParams(search);
  return {
    world, canonical, ids, infos, tiles, selected, wishbox,
    justDone: latest && (latest.status === 'done' || latest.status === 'promoted') && latest.id === selected ? latest.id : null,
    open: payload.open,
    left: payload.left,
    perDay: payload.per_day,
    error: errorFor(q.get('e'), { readingsVisitor: payload.per_day }),
  };
}
