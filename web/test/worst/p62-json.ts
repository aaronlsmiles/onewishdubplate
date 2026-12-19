// Stands in for src/data/p62.json when OWD_WORST=1 (astro.config.mjs). Never part of the production build.
import raw from '../../src/data/p62.json?raw';
import { WORST } from './p62-worst';

type Ev = { type: 'added' | 'removed' | 'altered'; what: string; cell: string; asked: 'yes' | 'no' };

const events = (n: number, cell: string, fable: boolean): Ev[] =>
  Array.from({ length: n }, (_, i) => ({
    type: (['added', 'removed', 'altered'] as const)[i % 3]!,
    what: `${fable ? 'a second' : 'a first'} thing, number ${i + 1}, with a longer name than a cell is wide`,
    cell: i % 5 === 4 ? 'whole' : cell,
    asked: i % 4 === 0 ? 'yes' : 'no',
  }));

const data = JSON.parse(raw);
data.wishes[0].text = WORST.longWish;
data.wishes[1].text = WORST.unbroken;
data.clips[WORST.crowded].events = { opus: events(WORST.crowdedCount, WORST.crowdedCell, false), fable: events(WORST.crowdedCount, WORST.crowdedCell, true) };
for (const c of Object.values<{ wish: string; events: { opus: Ev[]; fable: Ev[] } }>(data.clips)) if (c.wish === WORST.zeroRow) c.events = { opus: [], fable: [] };
if (data.shipped[WORST.zeroRow]) data.shipped[WORST.zeroRow].events = { opus: [], fable: [] };

export default data;
