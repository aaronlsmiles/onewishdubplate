/** Where a selection or a "Next" came from: a pointer, or the keyboard (Enter/Space, or a click with `detail === 0`). */
export type Origin = 'pointer' | 'key';

/** A click that a key produced reports `detail === 0`; a real pointer click reports 1 or more. */
export const originOfClick = (e: { detail: number }): Origin => (e.detail === 0 ? 'key' : 'pointer');

/** A page-moving scroll is smooth only for a pointer and only when motion is welcome; the keyboard and reduced motion jump. */
export const scrollBehaviorFor = (origin: Origin | false | undefined, reducedMotion: boolean): ScrollBehavior =>
  origin === 'pointer' && !reducedMotion ? 'smooth' : 'auto';
