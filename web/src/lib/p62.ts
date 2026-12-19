/** The line art test page's logic: the counts, the sums, the addresses and the files. Pure, so test/p62.test.ts holds it to FINDINGS. */
import data from '../data/p62.json';
import { LOOKS, type LookId } from '../content/p62';

export type Counter = 'opus' | 'fable';
export const COUNTERS: readonly Counter[] = ['opus', 'fable'];
export type EventType = 'added' | 'removed' | 'altered';
export interface Ev { type: EventType; what: string; cell: string; asked: 'yes' | 'no' }
export interface Clip { arm: string; wish: string; seed: 1 | 2; run: number; events: Record<Counter, Ev[]> }
export interface Shipped { wish: string; node: string; file: string; events: Record<Counter, Ev[]> }
export interface P62 {
  arms: LookId[]; wishes: { id: string; text: string }[];
  clips: Record<string, Clip>; shipped: Record<string, Shipped>;
  blue: { wish: string; seed: 1 | 2; region: { x: number; y: number; w: number; h: number; of: [number, number] }; c: { fable: string; opus: string }; n: { fable: string; opus: string } };
  findings: Findings;
}
export interface Findings {
  lead: string; tail: string; rule: string; cellLegend: string;
  m1Floors: string; m1: string[][]; m2Floors: string; m2: string[][]; counterDependent: string;
  a: { heading: string; bullets: string[]; after: string }; b: { heading: string; bullets: string[] };
  separable: { heading: string; text: string }; floor: { heading: string; text: string };
  blueStrokes: string; m4: string[][]; armSums: string[][];
}

export const p62 = data as unknown as P62;

export const ARMS = p62.arms;
export const WISHES = p62.wishes;
export const SEEDS = [1, 2] as const;
export type Seed = (typeof SEEDS)[number];

/** The page's one clip address: `s03-Hd-2`. P02 as shipped has one clip a wish, so the seed in its address is only the page's own. */
export const SHIPPED: LookId = 'P02';
const ADDRESS = /^(s\d{2})-(L|Hd|Hp|C|N|P02)-([12])$/;

export interface Address { wish: string; look: LookId; seed: Seed }

export function parseAddress(hash: string): Address | null {
  const m = ADDRESS.exec(hash.replace(/^#/, ''));
  if (!m || !WISHES.some((w) => w.id === m[1])) return null;
  return { wish: m[1]!, look: m[2] as LookId, seed: Number(m[3]) as Seed };
}
export const formatAddress = (a: Address): string => `${a.wish}-${a.look}-${a.seed}`;

/** The data's key for an address: the shipped column has no seed. */
export const clipKey = (wish: string, look: LookId, seed: Seed): string => (look === SHIPPED ? `${wish}` : `${wish}-${look}-${seed}`);

export interface Resolved { key: string; events: Record<Counter, Ev[]>; wish: string; look: LookId; seed: Seed; clip?: Clip; shipped?: Shipped }
export function resolve(a: Address): Resolved {
  if (a.look === SHIPPED) {
    const s = p62.shipped[a.wish]!;
    return { key: s.wish, events: s.events, wish: a.wish, look: a.look, seed: a.seed, shipped: s };
  }
  const key = clipKey(a.wish, a.look, a.seed);
  const clip = p62.clips[key]!;
  return { key, events: clip.events, wish: a.wish, look: a.look, seed: a.seed, clip };
}

/** M1 for one counter: unasked added or removed events, as tally counts them (measures.added_removed). */
export const m1Of = (events: readonly Ev[]): number => events.filter((e) => e.asked === 'no' && (e.type === 'added' || e.type === 'removed')).length;

/** A clip's value: the mean of the two counters. */
export const m1 = (events: Record<Counter, readonly Ev[]>): number => (m1Of(events.opus) + m1Of(events.fable)) / 2;

export const clipM1 = (wish: string, arm: LookId, seed: Seed): number => m1(arm === SHIPPED ? p62.shipped[wish]!.events : p62.clips[clipKey(wish, arm, seed)]!.events);

/** An arm's sum over the ten wishes at one seed. */
export const seedSum = (arm: LookId, seed: Seed): number => WISHES.reduce((n, w) => n + clipM1(w.id, arm, seed), 0);

/** An arm's M1 sum, FINDINGS §5: the mean of its two seeds' sums. */
export const armSum = (arm: LookId): number => (seedSum(arm, 1) + seedSum(arm, 2)) / 2;

export const shippedSum = (): number => WISHES.reduce((n, w) => n + clipM1(w.id, SHIPPED, 1), 0);

/** Counts are whole or end in .5 (a mean of two whole counts) and sums in .25: print what there is, no padding. */
export const figure = (n: number): string => String(Math.round(n * 100) / 100);

/** The cell's text: "1.5 unasked". */
export const countText = (n: number, unit: string): string => `${figure(n)} ${unit}`;

// ---- Files ----------------------------------------------------------------------------------------------------------------------

export const CLIP_HOST = 'https://media.studionephele.com/';
export const P62_CLIP_PREFIX = 'onewishdubplate/p62/clips/';
export const SHIPPED_CLIP_PREFIX = 'onewishdubplate/v1/clips/';
export const WIDTHS = [384, 768] as const;

export const clipUrl = (r: Resolved): string => (r.shipped ? `${CLIP_HOST}${SHIPPED_CLIP_PREFIX}${r.shipped.file}` : `${CLIP_HOST}${P62_CLIP_PREFIX}${r.clip!.arm}/${r.wish}-seed${r.clip!.run}.mp4`);

export const lastStill = (r: Pick<Resolved, 'wish' | 'look' | 'seed'>, w: (typeof WIDTHS)[number]): string =>
  r.look === SHIPPED ? `/p62/P02/${r.wish}-last-${w}.webp` : `/p62/${r.look}/${r.wish}-s${r.seed}-last-${w}.webp`;

export const firstStill = (r: Pick<Resolved, 'wish' | 'look'>, w: (typeof WIDTHS)[number]): string =>
  r.look === SHIPPED ? `/p62/P02/${r.wish}-first-${w}.webp` : `/p62/${r.look}/first-${w}.webp`;

export const srcset = (url: (w: (typeof WIDTHS)[number]) => string): string => WIDTHS.map((w) => `${url(w)} ${w}w`).join(', ');

// ---- The viewer's pins ----------------------------------------------------------------------------------------------------------

export type Frame = 'first' | 'last';

/** Added things are on the last frame, removed ones on the first, altered on both. */
export const onFrame = (e: Pick<Ev, 'type'>, frame: Frame): boolean => e.type === 'altered' || (frame === 'last' ? e.type === 'added' : e.type === 'removed');

/** Rows A to C top to bottom, columns 1 to 3 left to right; "whole" is the frame's top edge. */
export function ninth(cell: string): { row: number; col: number } | 'whole' | null {
  if (cell === 'whole') return 'whole';
  const m = /^([ABC])([123])$/.exec(cell);
  return m ? { row: 'ABC'.indexOf(m[1]!), col: Number(m[2]) - 1 } : null;
}

export const lookName = (id: LookId): string => LOOKS.find((l) => l.id === id)!.name;
export const wishText = (id: string): string => WISHES.find((w) => w.id === id)!.text;

/** The viewer's title: the wish's words, the look, the seed (the shipped column has none). */
export const titleOf = (r: Pick<Resolved, 'wish' | 'look' | 'seed'>): string =>
  [wishText(r.wish), lookName(r.look), ...(r.look === SHIPPED ? [] : [`seed ${r.seed}`])].join(' · ');

/** `**bold**` in a record line, as HTML: everything else escaped first. */
export function inline(s: string): string {
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return esc.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}
export const bare = (s: string): string => s.replace(/\*\*/g, '');

/** The blue strokes figure's enlarged window of a last frame, and where that window sits in the frame (percentages, for the outline). */
export const detailStill = (arm: 'C' | 'N'): string => `/p62/detail/${arm}-${p62.blue.wish}-s${p62.blue.seed}-last.webp`;
export const detailBox = (): { left: string; top: string; width: string; height: string } => {
  const { x, y, w, h, of } = p62.blue.region;
  const pct = (n: number, d: number) => `${((n / d) * 100).toFixed(3)}%`;
  return { left: pct(x, of[0]), top: pct(y, of[1]), width: pct(w, of[0]), height: pct(h, of[1]) };
};
