// Synthetic visitor rows for the room's e2e (sub-plan D4a): invented wishes, invented hashes and task ids, no real address and no real key.
// Each scenario is the room as one local server starts it, so the lane can be drawn with 0, 1, 3 and 12 visitor wishes on separate servers
// (the lane is the room's, shared by everyone, so the scenarios cannot share a database).
import type { ArbiterOut } from '@owd/engine/schema';

export type Scenario = 'closed' | 'one' | 'three' | 'twelve' | 'flow' | 'worst' | 'twoforks';
export type DraftSeed = 'ok' | 'failed' | 'pending';

export interface RowSeed {
  /** 1-based; the id is v001, v002, ... */
  seq: number;
  /** 'other' is a visitor no test signs in as. */
  owner: 'other' | string;
  status: 'rendering' | 'done' | 'promoted';
  wish: string;
  verdict?: 'accrete' | 'fork';
  contradicts?: string | null;
  /** The branch the reading was made on (a fork's lane is vb1, vb2). */
  branch?: string;
  paidBy?: string;
  term?: string;
  priceAt?: 1 | 2;
  lanes?: Record<'wished' | 'billed', DraftSeed>;
  promotedAs?: string;
}

const lit = (s: string | number | null): string => (s === null ? 'NULL' : typeof s === 'number' ? String(s) : `'${s.replace(/'/g, "''")}'`);
export const idOf = (seq: number): string => `v${String(seq).padStart(3, '0')}`;
/** An unguessable-looking key, as the Worker makes them (128 random bits in hex), but fixed so the e2e can name it. */
export const clipKeyOf = (seq: number, lane: 'wished' | 'billed'): string => `onewishdubplate/room/${idOf(seq)}-${lane}-${seq.toString(16).padStart(32, 'c')}.mp4`;
export const OTHER_HASH = 'e'.repeat(64);

/** A valid arbiter answer for a seeded wish: invented words, the prompts marked so a leak onto the page would show. */
export function arbiterFor(r: RowSeed): ArbiterOut {
  const fork = r.verdict === 'fork';
  return {
    reading: `The witness reads this wish, number ${r.seq}: ${r.wish}`,
    fields: { paid_by: r.paidBy ?? 'nearest', term: r.term ?? (fork ? 'for one night' : 'forever') },
    verdict: fork ? 'fork' : 'accrete',
    contradicts: fork ? (r.contradicts ?? 'n004') : null,
    grant: { text: `Seeded grant ${r.seq}.`, prompt: `SEEDED-PROMPT-GRANT-${r.seq}. No text on screen.`, at_seconds: 0 },
    price: { text: `Seeded price ${r.seq}: a small cost, billed each wish.`, taken_from: r.wish.split(' ')[0] ?? r.wish, prompt: `SEEDED-PROMPT-PRICE-${r.seq}. No text on screen.`, at_seconds: r.priceAt ?? 1 },
    debt: { kind: fork ? 'once' : 'standing' },
    reasoning: `SEEDED-REASONING-${r.seq}`,
  };
}

/** The INSERT for one row. `hashOf` turns an owner into the 64-hex hash the table holds. */
export function insertRow(r: RowSeed, hashOf: (owner: string) => string, now: number): string {
  const lane = r.lanes ?? { wished: 'ok', billed: 'ok' };
  const done = r.status !== 'rendering';
  const state = (d: DraftSeed): string | null => (d === 'ok' ? 'succeeded' : d === 'failed' ? 'failed' : done ? 'failed' : 'running');
  const cols: Record<string, string | number | null> = {
    id: idOf(r.seq),
    seq: r.seq,
    email_hash: r.owner === 'other' ? OTHER_HASH : hashOf(r.owner),
    created_ms: now - (20 - r.seq) * 60_000,
    reading_day: new Date(now).toISOString().slice(0, 10),
    status: r.status,
    lane_head_seq: Math.max(0, r.seq - 1),
    wish_json: JSON.stringify({ text: r.wish, paid_by: null, term: null }),
    arbiter_json: JSON.stringify(arbiterFor(r)),
    witnessed_at: new Date(now - (20 - r.seq) * 60_000 + 5000).toISOString(),
    branch: r.branch ?? 'trunk',
    credits_day: new Date(now).toISOString().slice(0, 10),
    credits_month: new Date(now).toISOString().slice(0, 7),
    claude_in: 900,
    claude_out: 700,
    promoted_as: r.promotedAs ?? null,
  };
  for (const l of ['wished', 'billed'] as const) {
    cols[`${l}_task_id`] = `seed-${l}-${r.seq}`;
    cols[`${l}_status`] = state(lane[l]);
    cols[`${l}_clip_key`] = lane[l] === 'ok' ? clipKeyOf(r.seq, l) : null;
    cols[`${l}_credits`] = l === 'wished' ? 24 : 36;
  }
  return `INSERT INTO visitor_nodes (${Object.keys(cols).join(', ')}) VALUES (${Object.values(cols).map(lit).join(', ')});`;
}

const WORDS = [
  'Let the stairs go up for ever.', 'Make every door open onto a garden.', 'Let me hear the sea from this room.',
  'Turn the lamps to amber.', 'Let the rain keep time.', 'Give the roof a window.', 'Let a train pass without a sound.',
  'Bring back the blue chairs.', 'Let it be morning here, always.', 'Fill the hall with paper boats.',
  'Let the cat have a name, and let it answer.', 'Let every clock in the house agree.',
];
/** A wish near the 400-character cap, in ordinary words (the page must hold it in a tile row, a heading and a bill line). */
export const LONG_WISH = `Let the whole house breathe slowly, in and out, once a minute, so that the curtains lift and settle, the stairs creak in a steady pattern, the lamps dim and brighten with it, and every room agrees on one gentle tempo for the evening, ${'and then let it carry on, softly, ' .repeat(5)}until I say stop.`.slice(0, 399);

/** Sixty ordinary words (about 330 characters): the longest wish a visitor is likely to write, as a heading, a tile row and a bill line. */
export const SIXTY_WORDS = 'Let the whole house learn to breathe slowly, in and out, once a minute, so that the curtains lift and settle, the stairs creak in a steady pattern, the lamps dim and brighten with it, and every room agrees on one gentle tempo for the evening while the rain keeps time and the neighbours, hearing it, put down their tools.';
/** An all-Arabic and an all-Chinese wish: no Latin letter to mix with, so the room accepts them (a mixed word is refused with a 422 before anything is reserved). */
export const ARABIC_WISH = 'لتفتح كل نافذة في البيت على بحر هادئ ولتبق المصابيح دافئة طوال الليل';
export const CHINESE_WISH = '愿每一扇门都通向一座花园，愿雨声为整座房子打着节拍。';
/** A long compound a German speaker would really write, with no break opportunity in it. */
export const LONG_WORD_WISH = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft soll ein Fenster haben.';

export function scenarioRows(s: Scenario): RowSeed[] {
  switch (s) {
    case 'closed':
    case 'flow':
      return [];
    case 'one':
      return [{ seq: 1, owner: 'other', status: 'done', wish: WORDS[0]! }];
    case 'three':
      return [
        { seq: 1, owner: 'other', status: 'done', wish: WORDS[0]! },
        { seq: 2, owner: 'other', status: 'promoted', wish: WORDS[1]!, promotedAs: 'n011' },
        { seq: 3, owner: 'other', status: 'done', wish: WORDS[2]!, lanes: { wished: 'failed', billed: 'ok' } },
      ];
    case 'worst': {
      // The break-ui room (Phase 7.2). Every difficult wish on the trunk lane, then ten visitor forks in a row (vb1 to vb10); the last tile is still rendering.
      const rows: RowSeed[] = [
        { seq: 1, owner: 'other', status: 'done', wish: SIXTY_WORDS, priceAt: 2, paidBy: 'the nearest neighbour and anyone who happens to be listening', term: 'until the rain stops, or the clock does' },
        { seq: 2, owner: 'other', status: 'done', wish: 'Rain.' },
        { seq: 3, owner: 'other', status: 'done', wish: 'Let the stairs go up for ever.', lanes: { wished: 'failed', billed: 'failed' } },
        { seq: 4, owner: 'other', status: 'done', wish: ARABIC_WISH },
        { seq: 5, owner: 'other', status: 'promoted', wish: CHINESE_WISH, promotedAs: 'n011' },
        { seq: 6, owner: 'other', status: 'done', wish: LONG_WORD_WISH },
        { seq: 7, owner: 'other', status: 'done', wish: LONG_WISH, lanes: { wished: 'failed', billed: 'ok' } },
      ];
      for (let i = 1; i <= 10; i++) {
        const seq = 7 + i;
        rows.push({ seq, owner: 'other', status: i === 10 ? 'rendering' : 'done', wish: i % 3 === 0 ? `Fork ${i}: ${WORDS[i % WORDS.length]!}` : WORDS[i % WORDS.length]!, verdict: 'fork', contradicts: 'n004', branch: i === 1 ? 'trunk' : `vb${i - 1}`, ...(i === 10 ? { lanes: { wished: 'pending', billed: 'pending' } as const } : {}) });
      }
      return rows;
    }
    case 'twoforks': {
      // Twelve visitors with two visitor forks: five on the lane, a fork and one more on vb1, a second fork and three more on vb2, and one still rendering.
      const w = (i: number) => WORDS[i % WORDS.length]!;
      const rows: RowSeed[] = [];
      for (let i = 1; i <= 5; i++) rows.push({ seq: i, owner: 'other', status: 'done', wish: w(i) });
      rows.push({ seq: 6, owner: 'other', status: 'done', wish: w(5), verdict: 'fork', contradicts: 'n004' });
      rows.push({ seq: 7, owner: 'other', status: 'done', wish: w(6), branch: 'vb1' });
      rows.push({ seq: 8, owner: 'other', status: 'done', wish: LONG_WISH, branch: 'vb1', priceAt: 2 });
      rows.push({ seq: 9, owner: 'other', status: 'done', wish: w(8), verdict: 'fork', contradicts: 'n004', branch: 'vb1' });
      rows.push({ seq: 10, owner: 'other', status: 'done', wish: w(9), branch: 'vb2' });
      rows.push({ seq: 11, owner: 'other', status: 'done', wish: w(10), branch: 'vb2' });
      rows.push({ seq: 12, owner: 'other', status: 'rendering', wish: w(11), branch: 'vb2', lanes: { wished: 'pending', billed: 'pending' } });
      return rows;
    }
    case 'twelve': {
      // Eight on the trunk lane (one promoted, one with a failed draft, one near the cap), a fork that drops below the lane and carries on for two more, and
      // a last wish still rendering: twelve in all.
      const rows: RowSeed[] = WORDS.slice(0, 7).map((w, i) => ({ seq: i + 1, owner: 'other', status: 'done', wish: w }));
      rows[2] = { ...rows[2]!, status: 'promoted', promotedAs: 'n011' };
      rows[3] = { ...rows[3]!, lanes: { wished: 'ok', billed: 'failed' } };
      rows.push({ seq: 8, owner: 'other', status: 'done', wish: LONG_WISH, priceAt: 2 });
      rows.push({ seq: 9, owner: 'other', status: 'done', wish: WORDS[8]!, verdict: 'fork', contradicts: 'n004' });
      rows.push({ seq: 10, owner: 'other', status: 'done', wish: WORDS[9]!, branch: 'vb1' });
      rows.push({ seq: 11, owner: 'other', status: 'done', wish: WORDS[10]!, branch: 'vb1' });
      rows.push({ seq: 12, owner: 'other', status: 'rendering', wish: WORDS[11]!, branch: 'vb1', lanes: { wished: 'pending', billed: 'pending' } });
      return rows;
    }
  }
}

/** The SQL that seeds a scenario's database. */
export function seedSql(s: Scenario, hashOf: (owner: string) => string, now: number): string {
  return scenarioRows(s).map((r) => insertRow(r, hashOf, now)).join('\n') + '\n';
}
