import { describe, expect, it } from 'vitest';
import { FRAME, crossed, needsResync, scrubRange, stepTime, tickFraction, timeLabel } from '../src/lib/player';

describe('tickFraction', () => {
  it('is at_seconds over the duration, kept inside 0..1', () => {
    expect(tickFraction(1, 5)).toBeCloseTo(0.2);
    expect(tickFraction(2, 5.0417)).toBeCloseTo(0.3967, 3);
    expect(tickFraction(9, 5)).toBe(1);
    expect(tickFraction(-1, 5)).toBe(0);
    expect(tickFraction(1, 0)).toBe(0);
  });
});

describe('needsResync', () => {
  it('lets the clips drift by up to a frame and no more', () => {
    expect(needsResync(2, 2)).toBe(false);
    expect(needsResync(2, 2 + FRAME * 0.9)).toBe(false);
    expect(needsResync(2, 2 + FRAME * 1.1)).toBe(true);
    expect(needsResync(2.5, 2)).toBe(true);
  });
});

describe('crossed', () => {
  it('is true only when playback moves forward over the mark', () => {
    expect(crossed(0.9, 1.1, 1)).toBe(true);
    expect(crossed(0.9, 1, 1)).toBe(true);
    expect(crossed(1, 1.2, 1)).toBe(false); // already there
    expect(crossed(0.2, 0.8, 1)).toBe(false);
    expect(crossed(1.2, 0.9, 1)).toBe(false); // backwards
    expect(crossed(0, 0, 0)).toBe(false);
  });
});

describe('the scrubber range and steps', () => {
  it('is the shorter clip, or 5 s until both are known', () => {
    expect(scrubRange(5.04, 5)).toBe(5);
    expect(scrubRange(5.04, Number.NaN)).toBe(5);
    expect(scrubRange(4.2, 5.04)).toBe(4.2);
  });
  it('steps a frame and stays inside the clip', () => {
    expect(stepTime(1, 1, 5)).toBeCloseTo(1 + FRAME);
    expect(stepTime(0, -1, 5)).toBe(0);
    expect(stepTime(5, 1, 5)).toBe(5);
  });
  it('reads out the position', () => {
    expect(timeLabel(2.26, 5)).toBe('2.3 s of 5.0 s');
  });
});
