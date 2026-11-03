import type { Node, World } from '@owd/engine/schema';
import { vlabel, vtidy } from './label';
import { clipUrl, finalClip, stillUrl } from './media';
import type { LaneName } from './media';

/** The branch's name as the page writes it. */
export function branchLabel(world: World, branchId: string): string {
  const b = world.branches.find((x) => x.id === branchId);
  if (!b) throw new Error(`no branch "${branchId}"`);
  return b.from_node === null ? 'Trunk' : vtidy(b.name.charAt(0).toUpperCase() + b.name.slice(1));
}

/** "Trunk · accretes" or "Fork at n006 · contradicts n002, forks from n005": the grey line under the wish's words. */
export function verdictLine(world: World, node: Node): string {
  const a = node.arbiter;
  const branch = branchLabel(world, node.branch);
  if (a.verdict === 'fork') return `${branch} · contradicts ${vlabel(a.contradicts ?? '')}, forks from ${vlabel(node.parent ?? '')}`;
  return `${branch} · accretes`;
}

export interface ClipView {
  /** Null when the draft did not render, or has not yet. */
  src: string | null;
  poster: string;
}

export interface WishView {
  id: string;
  words: string;
  branch: string;
  branchLabel: string;
  verdict: string;
  /** Seconds into the bill at which the price takes hold. */
  priceAt: number;
  /** The price in words, as the witness wrote it (masked for a visitor wish not yet published). */
  price: string;
  clips: { wished: ClipView; billed: ClipView };
  /** A visitor wish only. Its drafts are unequal (wished 2 s, billed 3 s): the scrubber spans the longer and the shorter holds its last frame. */
  room?: {
    /** The scrubber's range before the clips report their own: the longer draft. */
    duration: number;
    /** A plain-words line for each lane that has no clip (failed, or still rendering). */
    notes: { wished: string | null; billed: string | null };
    /** Who it is from, for the grey line. */
    mine: boolean;
  };
}

/** What the room page knows about a visitor wish, as the player needs it (lib/room/page.ts builds it). */
export interface VisitorDraft {
  id: string;
  mine: boolean;
  ready: boolean;
  lanes: Record<LaneName, { status: string | null; url: string | null; seconds: number }>;
}

const CAPTIONS: Record<LaneName, string> = { wished: 'If it were free', billed: 'What it cost' };

/** Why a draft has no clip, in plain words. Null when it has one. */
export function draftNote(d: VisitorDraft, lane: LaneName): string | null {
  const l = d.lanes[lane];
  if (l.url) return null;
  if (!d.ready || l.status === null || l.status === 'pending' || l.status === 'running') return 'Still rendering. This takes a minute or two.';
  return `The “${CAPTIONS[lane]}” draft did not render. Its credits still count.`;
}

/** What the player needs for each wish: its words, its grey line and its two current finals. */
export function wishViews(world: World, visitors: ReadonlyMap<string, VisitorDraft> = new Map(), poster = ''): WishView[] {
  return world.nodes.map((n): WishView => {
    const d = visitors.get(n.id);
    if (d) {
      const view = (lane: LaneName): ClipView => ({ src: d.lanes[lane].url, poster });
      return {
        id: n.id,
        words: n.wish.text,
        branch: n.branch,
        branchLabel: branchLabel(world, n.branch),
        verdict: `A visitor’s wish · ${verdictLine(world, n)}`,
        priceAt: n.arbiter.price.at_seconds,
        price: n.arbiter.price.text,
        clips: { wished: view('wished'), billed: view('billed') },
        room: { duration: Math.max(d.lanes.wished.seconds, d.lanes.billed.seconds), notes: { wished: draftNote(d, 'wished'), billed: draftNote(d, 'billed') }, mine: d.mine },
      };
    }
    return canonicalView(world, n);
  });
}

function canonicalView(world: World, n: Node): WishView {
  return {
    id: n.id,
    words: n.wish.text,
    branch: n.branch,
    branchLabel: branchLabel(world, n.branch),
    verdict: verdictLine(world, n),
    priceAt: n.arbiter.price.at_seconds,
    price: n.arbiter.price.text,
    clips: {
      wished: { src: clipUrl(finalClip(n, 'wished').path), poster: stillUrl(n.id, 'wished') },
      billed: { src: clipUrl(finalClip(n, 'billed').path), poster: stillUrl(n.id, 'billed') },
    },
  };
}
