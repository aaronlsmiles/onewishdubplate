/** The pure parts of the player: where the gold tick sits, when the bill must be pulled back to the promise, when a price takes hold. */

/** One frame at the clips' 24 fps. */
export const FRAME = 1 / 24;
/** A final is 5 s; this is the scrubber's range until the clips report their own. */
export const DEFAULT_DURATION = 5;

/** The tick's place along the scrubber, 0 to 1. */
export function tickFraction(atSeconds: number, duration: number): number {
  if (!(duration > 0)) return 0;
  return Math.min(1, Math.max(0, atSeconds / duration));
}

/** The bill follows the promise; it is pulled back when the two drift by more than a frame. */
export function needsResync(a: number, b: number): boolean {
  return Math.abs(a - b) > FRAME;
}

/** True when playback moved forward across `at`: it was before it and is now on or past it. */
export function crossed(prev: number, now: number, at: number): boolean {
  return now > prev && prev < at && now >= at;
}

/** The scrubber's range: the shorter of the two clips, or the default until both are known. */
export function scrubRange(...durations: number[]): number {
  const ok = durations.filter((d) => Number.isFinite(d) && d > 0);
  return ok.length === durations.length && ok.length > 0 ? Math.min(...ok) : DEFAULT_DURATION;
}

/** One frame back (-1) or forward (+1), kept inside the clip. */
export function stepTime(t: number, dir: 1 | -1, max: number): number {
  return Math.min(max, Math.max(0, t + dir * FRAME));
}

/** "2.3 s of 5.0 s", for the readout. */
export function timeLabel(t: number, max: number): string {
  return `${t.toFixed(1)} s of ${max.toFixed(1)} s`;
}

/** A visitor wish's two drafts are unequal (wished 2 s, billed 3 s): the scrubber spans the longer, and the shorter holds its last frame after it ends. The default until both are known. */
export function spanRange(fallback: number, ...durations: number[]): number {
  const ok = durations.filter((d) => Number.isFinite(d) && d > 0);
  return ok.length === durations.length && ok.length > 0 ? Math.max(...ok) : fallback;
}

/** True when a clip has played to its end (within a sliver): it holds its last frame and must not be started again while the longer clip runs. */
export function spent(currentTime: number, duration: number): boolean {
  return Number.isFinite(duration) && duration > 0 && currentTime >= duration - 0.02;
}
