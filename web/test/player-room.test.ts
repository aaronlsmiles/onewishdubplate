import { describe, expect, it } from 'vitest';
import { crossed, scrubRange, spanRange, spent, tickFraction } from '../src/lib/player';

describe('a visitor wish\'s unequal drafts (wished 2 s, billed 3 s)', () => {
  it('spans the longer draft, where a replay wish spans the shorter', () => {
    expect(spanRange(3, 2.0417, 3.0417)).toBe(3.0417);
    expect(scrubRange(2.0417, 3.0417)).toBe(2.0417);
  });
  it('holds the range at the default until both drafts report a length', () => {
    expect(spanRange(3, NaN, 3.04)).toBe(3);
    expect(spanRange(3, 2.04, Infinity)).toBe(3);
    expect(spanRange(3)).toBe(3);
  });
  it('puts the price tick at the reading\'s second on the longer range, and still crosses it', () => {
    expect(tickFraction(1, 3)).toBeCloseTo(1 / 3);
    expect(tickFraction(2, 3)).toBeCloseTo(2 / 3);
    expect(crossed(1.9, 2.0, 2)).toBe(true);
  });
  it('knows a clip that has played to its end holds its last frame and must not be started again', () => {
    expect(spent(2, 2)).toBe(true);
    expect(spent(1.99, 2)).toBe(true);
    expect(spent(1.5, 2)).toBe(false);
    expect(spent(0, NaN)).toBe(false);
    expect(spent(0, 0)).toBe(false);
  });
});
