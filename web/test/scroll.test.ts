import { describe, expect, it } from 'vitest';
import { originOfClick, scrollBehaviorFor } from '../src/lib/scroll';

describe('the scroll a selection or a Next causes', () => {
  it('jumps for the keyboard and smooths only for a pointer', () => {
    expect(scrollBehaviorFor('key', false)).toBe('auto');
    expect(scrollBehaviorFor('pointer', false)).toBe('smooth');
  });
  it('always jumps under reduced motion', () => {
    expect(scrollBehaviorFor('pointer', true)).toBe('auto');
    expect(scrollBehaviorFor('key', true)).toBe('auto');
  });
  it('treats a click with detail 0 (Enter or Space on a button) as the keyboard', () => {
    expect(originOfClick({ detail: 0 })).toBe('key');
    expect(originOfClick({ detail: 1 })).toBe('pointer');
    expect(originOfClick({ detail: 2 })).toBe('pointer');
  });
});
