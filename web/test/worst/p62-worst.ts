// What the line art test page's worst-case data holds (test/worst/p62-json.ts builds it), kept apart from the JSON so the e2e spec can import it.
const longWish = (n: number) => {
  const words = 'whole long grey afternoon keep arriving over the yard while every engine that ever stood waiting under the lamps comes out slowly one by one'.split(' ');
  let t = 'Let the';
  for (let i = 0; t.length < n; i++) t += ` ${words[i % words.length]}`;
  return `${t.slice(0, n - 1)}.`;
};

export const WORST = {
  /** 500 characters, in words: the longest wish a person can type into the room. */
  longWish: longWish(500),  /** One token with no place to break. */
  unbroken: 'Supercalifragilisticexpialidocious'.repeat(2) + '-and-then-some',
  crowded: 's03-Hd-1',
  crowdedCell: 'B2',
  crowdedCount: 14,
  zeroRow: 's05',
  missing: { arm: 'N', file: 's06-seed6206.mp4', id: 's06-N-1' },
};
