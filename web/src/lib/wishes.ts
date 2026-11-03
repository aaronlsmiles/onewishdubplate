import type { Node, World } from '@owd/engine/schema';
import { clipUrl, finalClip, stillUrl } from './media';

/** The branch's name as the page writes it. */
export function branchLabel(world: World, branchId: string): string {
  const b = world.branches.find((x) => x.id === branchId);
  if (!b) throw new Error(`no branch "${branchId}"`);
  return b.from_node === null ? 'Trunk' : b.name.charAt(0).toUpperCase() + b.name.slice(1);
}

/** "Trunk · accretes" or "Fork at n006 · contradicts n002, forks from n005": the grey line under the wish's words. */
export function verdictLine(world: World, node: Node): string {
  const a = node.arbiter;
  const branch = branchLabel(world, node.branch);
  if (a.verdict === 'fork') return `${branch} · contradicts ${a.contradicts}, forks from ${node.parent}`;
  return `${branch} · accretes`;
}

export interface ClipView {
  src: string;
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
  clips: { wished: ClipView; billed: ClipView };
}

/** What the player needs for each wish: its words, its grey line and its two current finals. */
export function wishViews(world: World): WishView[] {
  return world.nodes.map((n) => ({
    id: n.id,
    words: n.wish.text,
    branch: n.branch,
    branchLabel: branchLabel(world, n.branch),
    verdict: verdictLine(world, n),
    priceAt: n.arbiter.price.at_seconds,
    clips: {
      wished: { src: clipUrl(finalClip(n, 'wished').path), poster: stillUrl(n.id, 'wished') },
      billed: { src: clipUrl(finalClip(n, 'billed').path), poster: stillUrl(n.id, 'billed') },
    },
  }));
}
