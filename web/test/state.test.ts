import { describe, expect, it } from 'vitest';
import { DEFAULT_NODE, searchWith, selectedFromSearch } from '../src/lib/state';

const valid = ['n001', 'n006', 'n010'];

describe('selection in the URL', () => {
  it('defaults to n010 and ignores wishes the page does not have', () => {
    expect(DEFAULT_NODE).toBe('n010');
    expect(selectedFromSearch('', valid)).toBe('n010');
    expect(selectedFromSearch('?w=n006', valid)).toBe('n006');
    expect(selectedFromSearch('?w=zzz', valid)).toBe('n010');
  });
  it('keeps ?plain=1 and any other parameter when the selection changes', () => {
    expect(searchWith('?plain=1', 'n006')).toBe('?plain=1&w=n006');
    expect(searchWith('?plain=1&w=n006', 'n001')).toBe('?plain=1&w=n001');
    expect(searchWith('?w=n006&plain=1', 'n010')).toBe('?plain=1');
    expect(searchWith('?w=n006', 'n010')).toBe('');
  });
});
