import { describe, expect, it } from 'vitest';
import {
  capsFromEnv, claimClipKey, claimPoll, DEFAULT_CAPS, expireRendering, dbFrom, getRow, getRowFor, insertReading, laneHeadSeq, moveStatus, refundCredits, refundReading, refundReadingRow,
  reserveCredits, reserveReading, takenRows, updateRow, usage, utcDay, utcMonth, MOVES_INTO, STATUSES, type Caps, type Status,
} from './db';
import type { D1Like, D1Stmt } from './d1';
import { fakeD1 } from './testing/fake-d1';

const H = (c: string) => c.repeat(64);
const A = H('a');
const B = H('b');
const DAY = '2026-11-03';
const MONTH = '2026-11';
const NOW = Date.UTC(2026, 10, 3, 12);
const CAPS: Caps = { ...DEFAULT_CAPS };

/** A database that yields to the event loop before every call, so promises started together interleave statement by
 *  statement, the way two requests would. */
function slow(db: D1Like): D1Like {
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));
  return {
    prepare: (sql) => db.prepare(sql),
    batch: async (s: D1Stmt[]) => {
      await tick();
      return db.batch(s);
    },
  };
}

const reading = (n: number, hash = A, extra: Record<string, unknown> = {}) => ({
  emailHash: hash, now: NOW + n, readingDay: DAY, laneHeadSeq: 0, wishJson: JSON.stringify({ text: `wish ${n}` }), arbiterJson: '{"verdict":"ok"}', ...extra,
});

/** A row taken and paid for, ready to render. */
async function takenRow(db: D1Like, hash = A) {
  const { id } = await insertReading(db, { ...reading(1, hash), laneHeadSeq: await laneHeadSeq(db) });
  expect((await moveStatus(db, id, 'taken')).moved).toBe(true);
  return id;
}

describe('the clock and the caps', () => {
  it('keys days and months in UTC', () => {
    expect([utcDay(Date.UTC(2026, 10, 3, 23, 59, 59)), utcDay(Date.UTC(2026, 10, 4, 0, 0, 0))]).toEqual(['2026-11-03', '2026-11-04']);
    expect([utcMonth(Date.UTC(2026, 11, 31, 23)), utcMonth(Date.UTC(2027, 0, 1))]).toEqual(['2026-12', '2027-01']);
  });
  it('defaults to 2, 10, 500 and 2,000, and 20 arbiter calls a day', () => {
    expect(capsFromEnv({})).toEqual({ readingsVisitor: 2, readingsAll: 10, creditsDay: 500, creditsMonth: 2000, callsDay: 20 });
  });
  it('reads the vars, as strings or numbers', () => {
    expect(capsFromEnv({ OWD_CAP_READINGS_VISITOR: '1', OWD_CAP_READINGS_ALL: ' 3 ', OWD_CAP_CREDITS_DAY: 60, OWD_CAP_CREDITS_MONTH: '120', OWD_CAP_CALLS_DAY: '2' })).toEqual({
      readingsVisitor: 1, readingsAll: 3, creditsDay: 60, creditsMonth: 120, callsDay: 2,
    });
  });
  it.each(['abc', '-1', '1.5', '1e3', '', ' ', 'NaN', '99999999999', {}, true])('closes a cap whose var is unreadable (%j)', (v) => {
    expect(capsFromEnv({ OWD_CAP_READINGS_VISITOR: v }).readingsVisitor).toBe(0);
  });
  it('dbFrom names a missing binding and nothing else', () => {
    expect(() => dbFrom({})).toThrow('the DB binding is missing');
    expect(() => dbFrom({ DB: {} as never })).toThrow('the DB binding is missing');
    const db = fakeD1();
    expect(dbFrom({ DB: db })).toBe(db);
  });
});

describe('the migration', () => {
  it('applies cleanly to a fresh database and makes the four tables', () => {
    const t = fakeD1().raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    expect(t.map((r) => r.name)).toEqual(['quota_day', 'quota_global', 'quota_month', 'visitor_nodes']);
  });
  it('has no email column anywhere', () => {
    const db = fakeD1().raw;
    for (const t of ['quota_day', 'quota_global', 'quota_month', 'visitor_nodes'])
      expect(db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all().map((r) => String(r.name))).not.toContain('email');
  });
  const insert = (db: ReturnType<typeof fakeD1>, over: Record<string, unknown> = {}) => {
    const r = { id: 'v001', seq: 1, email_hash: A, created_ms: NOW, reading_day: DAY, lane_head_seq: 0, wish_json: '{}', arbiter_json: '{}', ...over };
    const keys = Object.keys(r);
    return db.raw.prepare(`INSERT INTO visitor_nodes (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...(Object.values(r) as never[]));
  };
  it('accepts a good row', () => {
    expect(() => insert(fakeD1())).not.toThrow();
  });
  it.each([
    ['a text seq', { seq: 'one', id: 'vone' }],
    ['a fractional seq', { seq: 1.5, id: 'v1.5' }],
    ['seq 0', { seq: 0, id: 'v000' }],
    ['an id that is not its seq', { id: 'v002' }],
    ['an email in place of a hash', { email_hash: 'someone@example.com' }],
    ['a short hash', { email_hash: 'abc' }],
    ['an upper-case hash', { email_hash: 'A'.repeat(64) }],
    ['a text time', { created_ms: 'now' }],
    ['a fractional time', { created_ms: 1.5 }],
    ['a malformed day', { reading_day: '3 Nov' }],
    ['an unknown status', { status: 'pending' }],
    ['a text lane head', { lane_head_seq: 'x' }],
    ['a negative lane head', { lane_head_seq: -1 }],
    ['arbiter JSON that is null', { arbiter_json: null }],
    ['text credits', { wished_credits: 'lots' }],
    ['negative credits', { billed_credits: -1 }],
    ['fractional tokens', { claude_in: 0.5 }],
    ['a text poll time', { last_polled_ms: 'soon' }],
    ['a text refund time', { wished_refunded_ms: 'x' }],
    ['a malformed credits month', { credits_month: 'Nov' }],
  ])('refuses %s', (_n, over) => {
    expect(() => insert(fakeD1(), over)).toThrow(/constraint/i);
  });
  it('refuses a duplicate seq', () => {
    const db = fakeD1();
    insert(db);
    expect(() => insert(db, { id: 'v001', seq: 1 })).toThrow(/constraint/i);
  });
  it('refuses wrong types and keys in the quota tables', () => {
    const raw = fakeD1().raw;
    expect(() => raw.prepare("INSERT INTO quota_day VALUES ('someone@example.com', ?, 1)").run(DAY)).toThrow(/constraint/i);
    expect(() => raw.prepare('INSERT INTO quota_day VALUES (?, ?, ?)').run(A, DAY, 'one')).toThrow(/constraint/i);
    expect(() => raw.prepare('INSERT INTO quota_day VALUES (?, ?, ?)').run(A, DAY, -1)).toThrow(/constraint/i);
    expect(() => raw.prepare("INSERT INTO quota_global (day, readings, credits) VALUES ('today', 0, 0)").run()).toThrow(/constraint/i);
    expect(() => raw.prepare("INSERT INTO quota_global (day, readings, credits) VALUES (?, 1.5, 0)").run(DAY)).toThrow(/constraint/i);
    expect(() => raw.prepare("INSERT INTO quota_global (day, readings, credits) VALUES (?, 0, 'x')").run(DAY)).toThrow(/constraint/i);
    expect(() => raw.prepare("INSERT INTO quota_month (month, credits) VALUES ('2026-11-03', 0)").run()).toThrow(/constraint/i);
    expect(() => raw.prepare('INSERT INTO quota_month (month, credits) VALUES (?, ?)').run(MONTH, 2.5)).toThrow(/constraint/i);
  });
});

describe('the fake batch', () => {
  it('rolls every statement back when one throws, as D1 does', async () => {
    const db = fakeD1();
    await expect(
      db.batch([
        db.prepare("INSERT INTO quota_month (month, credits) VALUES ('2026-11', 5)"),
        db.prepare("INSERT INTO quota_month (month, credits) VALUES ('not a month', 5)"),
      ]),
    ).rejects.toThrow();
    expect(db.raw.prepare('SELECT count(*) AS n FROM quota_month').get()).toEqual({ n: 0 });
  });
});

describe('reserveReading', () => {
  it('lets a visitor have two readings a day and refuses the third', async () => {
    const db = fakeD1();
    expect(await reserveReading(db, CAPS, A, DAY)).toEqual({ ok: true });
    expect(await reserveReading(db, CAPS, A, DAY)).toEqual({ ok: true });
    expect(await reserveReading(db, CAPS, A, DAY)).toEqual({ ok: false, reason: 'visitor' });
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ visitorReadings: 2, allReadings: 2 });
  });
  it('counts each day on its own', async () => {
    const db = fakeD1();
    await reserveReading(db, CAPS, A, DAY);
    await reserveReading(db, CAPS, A, DAY);
    expect((await reserveReading(db, CAPS, A, '2026-11-04')).ok).toBe(true);
  });
  it('refuses the eleventh reading in the room, whoever asks, and says it is the room', async () => {
    const db = fakeD1();
    for (let i = 0; i < 10; i++) expect((await reserveReading(db, CAPS, H(i.toString(16)), DAY)).ok).toBe(true);
    expect(await reserveReading(db, CAPS, H('f'), DAY)).toEqual({ ok: false, reason: 'all' });
    expect((await usage(db, H('f'), DAY, MONTH)).visitorReadings).toBe(0);
    expect((await reserveReading(db, CAPS, H('f'), '2026-11-04')).ok).toBe(true);
  });
  it('changes nothing when it refuses: neither counter moves', async () => {
    const db = fakeD1();
    await reserveReading(db, CAPS, A, DAY);
    await reserveReading(db, CAPS, A, DAY);
    const before = JSON.stringify([db.raw.prepare('SELECT * FROM quota_day').all(), db.raw.prepare('SELECT readings, credits FROM quota_global').all()]);
    await reserveReading(db, CAPS, A, DAY);
    expect(JSON.stringify([db.raw.prepare('SELECT * FROM quota_day').all(), db.raw.prepare('SELECT readings, credits FROM quota_global').all()])).toBe(before);
    // A visitor refused by the room's cap leaves no visitor row behind either.
    const tight = { ...CAPS, readingsAll: 1 };
    const d2 = fakeD1();
    await reserveReading(d2, tight, A, DAY);
    expect(await reserveReading(d2, tight, B, DAY)).toEqual({ ok: false, reason: 'all' });
    expect(d2.raw.prepare('SELECT count(*) AS n FROM quota_day WHERE email_hash = ?').get(B)).toEqual({ n: 0 });
  });
  it('counts every reading as an arbiter call, refunded or not, and stops the room at the day\'s calls', async () => {
    const db = fakeD1();
    const two = { ...CAPS, callsDay: 2 };
    expect((await reserveReading(db, two, A, DAY)).ok).toBe(true);
    await refundReading(db, A, DAY); // the arbiter never answered: the reading comes back, the call does not
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ visitorReadings: 0, allReadings: 0, callsDay: 1 });
    expect((await reserveReading(db, two, B, DAY)).ok).toBe(true);
    const before = JSON.stringify([db.raw.prepare('SELECT * FROM quota_day').all(), db.raw.prepare('SELECT * FROM quota_global').all()]);
    expect(await reserveReading(db, two, H('c'), DAY)).toEqual({ ok: false, reason: 'calls' });
    expect(JSON.stringify([db.raw.prepare('SELECT * FROM quota_day').all(), db.raw.prepare('SELECT * FROM quota_global').all()])).toBe(before);
    expect((await reserveReading(db, two, H('c'), '2026-11-04')).ok).toBe(true);
    // A cap of 0 closes the readings outright, leaving no row.
    const d = fakeD1();
    expect(await reserveReading(d, { ...CAPS, callsDay: 0 }, A, DAY)).toEqual({ ok: false, reason: 'calls' });
    expect(d.raw.prepare('SELECT count(*) AS n FROM quota_global').get()).toEqual({ n: 0 });
  });
  it('lets exactly one of two concurrent reservations take the last call', async () => {
    const db = slow(fakeD1());
    const one = { ...CAPS, callsDay: 1 };
    const r = await Promise.all([reserveReading(db, one, A, DAY), reserveReading(db, one, B, DAY)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect((await usage(db, '', DAY, MONTH)).callsDay).toBe(1);
  });
  it('takes caps of 1 (staging) and of 0 (closed) at the edge', async () => {
    const one = { ...CAPS, readingsVisitor: 1 };
    const db = fakeD1();
    expect((await reserveReading(db, one, A, DAY)).ok).toBe(true);
    expect(await reserveReading(db, one, A, DAY)).toEqual({ ok: false, reason: 'visitor' });
    expect((await reserveReading(db, one, B, DAY)).ok).toBe(true);
    for (const c of [{ ...CAPS, readingsVisitor: 0 }, { ...CAPS, readingsAll: 0 }]) {
      const d = fakeD1();
      expect((await reserveReading(d, c, A, DAY)).ok).toBe(false);
      expect(d.raw.prepare('SELECT count(*) AS n FROM quota_global').get()).toEqual({ n: 0 });
      expect(d.raw.prepare('SELECT count(*) AS n FROM quota_day').get()).toEqual({ n: 0 });
    }
  });
  it('follows a cap that is lowered mid-day', async () => {
    const db = fakeD1();
    await reserveReading(db, CAPS, A, DAY);
    await reserveReading(db, CAPS, A, DAY);
    expect((await reserveReading(db, { ...CAPS, readingsVisitor: 2, readingsAll: 2 }, B, DAY)).ok).toBe(false);
  });
  it('rejects an email or a malformed day before touching the database', async () => {
    const db = fakeD1();
    await expect(reserveReading(db, CAPS, 'someone@example.com', DAY)).rejects.toThrow(RangeError);
    await expect(reserveReading(db, CAPS, A, 'today')).rejects.toThrow(RangeError);
  });
  it('lets exactly one of two concurrent reservations take the last slot', async () => {
    const db = slow(fakeD1());
    const tight = { ...CAPS, readingsVisitor: 1 };
    // Visitor cap: one visitor, one slot, two requests at once.
    const same = await Promise.all([reserveReading(db, tight, A, DAY), reserveReading(db, tight, A, DAY)]);
    expect(same.filter((r) => r.ok)).toHaveLength(1);
    // Room cap: nine used, two different visitors race for the tenth.
    const d2 = slow(fakeD1());
    for (let i = 0; i < 9; i++) await reserveReading(d2, CAPS, H(i.toString(16)), DAY);
    const room = await Promise.all([reserveReading(d2, CAPS, H('e'), DAY), reserveReading(d2, CAPS, H('f'), DAY)]);
    expect(room.filter((r) => r.ok)).toHaveLength(1);
    expect(room.find((r) => !r.ok)).toEqual({ ok: false, reason: 'all' });
    expect((await usage(d2, H('e'), DAY, MONTH)).allReadings).toBe(10);
  });
  it('never over-spends under a crowd of concurrent reservations', async () => {
    const db = slow(fakeD1());
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => reserveReading(db, CAPS, H((i % 5).toString(16)), DAY)));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    const u = await usage(db, A, DAY, MONTH);
    expect(u.allReadings).toBe(10);
    expect(u.visitorReadings).toBeLessThanOrEqual(2);
  });
  it('shows why a read-then-write would not do: the same interleaving lets both through', async () => {
    const db = slow(fakeD1());
    const naive = async (hash: string) => {
      const r = await db.prepare('SELECT readings FROM quota_day WHERE email_hash = ?1 AND day = ?2').bind(hash, DAY).first<{ readings: number }>();
      await db.batch([db.prepare('SELECT 1')]); // the gap in which the other request reads
      if ((r?.readings ?? 0) >= 1) return false;
      await db.prepare('INSERT INTO quota_day VALUES (?1, ?2, 1) ON CONFLICT (email_hash, day) DO UPDATE SET readings = readings + 1').bind(hash, DAY).run();
      return true;
    };
    expect((await Promise.all([naive(A), naive(A)])).filter(Boolean)).toHaveLength(2);
  });
});

describe('refundReading', () => {
  it('gives a reading back to both counters', async () => {
    const db = fakeD1();
    await reserveReading(db, CAPS, A, DAY);
    await reserveReading(db, CAPS, A, DAY);
    await refundReading(db, A, DAY);
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ visitorReadings: 1, allReadings: 1 });
    expect((await reserveReading(db, CAPS, A, DAY)).ok).toBe(true);
  });
  it('never takes a counter below zero', async () => {
    const db = fakeD1();
    await refundReading(db, A, DAY); // nothing reserved, nothing stored
    await reserveReading(db, CAPS, A, DAY);
    await refundReading(db, A, DAY);
    await refundReading(db, A, DAY);
    await refundReading(db, A, DAY);
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ visitorReadings: 0, allReadings: 0 });
  });
  it("refunds a stored row's reading once: the row records it and a second call changes nothing", async () => {
    const db = fakeD1();
    await reserveReading(db, CAPS, A, DAY);
    await reserveReading(db, CAPS, B, DAY);
    const { id } = await insertReading(db, reading(1));
    expect(await refundReadingRow(db, id, NOW)).toBe(true);
    expect(await refundReadingRow(db, id, NOW + 1)).toBe(false);
    expect(await refundReadingRow(db, id, NOW + 2)).toBe(false);
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ visitorReadings: 0, allReadings: 1 });
    expect((await getRow(db, id))?.reading_refunded_ms).toBe(NOW);
    expect(await refundReadingRow(db, 'v999', NOW)).toBe(false);
  });
  it('refunds against the day the reading was reserved, not the day of the refund', async () => {
    const db = fakeD1();
    await reserveReading(db, CAPS, A, DAY);
    const { id } = await insertReading(db, reading(1));
    await reserveReading(db, CAPS, A, '2026-11-04');
    await refundReadingRow(db, id, NOW + 86_400_000);
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ visitorReadings: 0, allReadings: 0 });
    expect(await usage(db, A, '2026-11-04', MONTH)).toMatchObject({ visitorReadings: 1, allReadings: 1 });
  });
  it('lets two concurrent refunds of one row give back one reading', async () => {
    const db = slow(fakeD1());
    await reserveReading(db, CAPS, A, DAY);
    await reserveReading(db, CAPS, B, DAY);
    const { id } = await insertReading(db, reading(1));
    const r = await Promise.all([refundReadingRow(db, id, NOW), refundReadingRow(db, id, NOW)]);
    expect(r.filter(Boolean)).toHaveLength(1);
    expect((await usage(db, A, DAY, MONTH)).allReadings).toBe(1);
  });
});

describe('reserveCredits', () => {
  it('spends 60 at a time up to 500 a day and refuses the next', async () => {
    const db = fakeD1();
    for (let i = 0; i < 8; i++) expect((await reserveCredits(db, CAPS, DAY, MONTH, 60)).ok).toBe(true); // 480
    expect(await reserveCredits(db, CAPS, DAY, MONTH, 60)).toEqual({ ok: false, reason: 'day' }); // 540 > 500
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ creditsDay: 480, creditsMonth: 480 });
  });
  it('is exact at the day cap: 500 passes, 501 does not', async () => {
    const db = fakeD1();
    expect((await reserveCredits(db, CAPS, DAY, MONTH, 440)).ok).toBe(true);
    expect((await reserveCredits(db, CAPS, DAY, MONTH, 60)).ok).toBe(true); // 500 exactly
    expect((await reserveCredits(db, CAPS, DAY, MONTH, 1)).ok).toBe(false);
  });
  it('refuses past 2,000 a month across days, and says it is the month', async () => {
    const db = fakeD1();
    const days = ['01', '02', '03', '04'].map((d) => `2026-11-${d}`);
    for (const d of days) for (let i = 0; i < 8; i++) expect((await reserveCredits(db, CAPS, d, MONTH, 60)).ok).toBe(true); // 4 x 480 = 1920
    expect((await reserveCredits(db, CAPS, '2026-11-05', MONTH, 60)).ok).toBe(true); // 1980
    expect(await reserveCredits(db, CAPS, '2026-11-05', MONTH, 60)).toEqual({ ok: false, reason: 'month' }); // 2040 > 2000, though the day has room
  });
  it('is exact at the month cap', async () => {
    const db = fakeD1();
    const caps = { ...CAPS, creditsDay: 100000 };
    expect((await reserveCredits(db, caps, DAY, MONTH, 1940)).ok).toBe(true);
    expect((await reserveCredits(db, caps, '2026-11-04', MONTH, 60)).ok).toBe(true); // 2000 exactly
    expect(await reserveCredits(db, caps, '2026-11-05', MONTH, 1)).toEqual({ ok: false, reason: 'month' });
    expect((await reserveCredits(db, caps, '2026-12-01', '2026-12', 60)).ok).toBe(true); // a new month starts at 0
  });
  it('changes nothing when it refuses, whichever cap says no', async () => {
    const snap = (db: ReturnType<typeof fakeD1>) => JSON.stringify([db.raw.prepare('SELECT * FROM quota_global').all(), db.raw.prepare('SELECT * FROM quota_month').all()]);
    const dayFull = fakeD1();
    await reserveCredits(dayFull, CAPS, DAY, MONTH, 500);
    const a = snap(dayFull);
    expect((await reserveCredits(dayFull, CAPS, DAY, MONTH, 60)).ok).toBe(false);
    expect(snap(dayFull)).toBe(a);
    const monthFull = fakeD1();
    const caps = { ...CAPS, creditsDay: 100000 };
    await reserveCredits(monthFull, caps, DAY, MONTH, 2000);
    const b = snap(monthFull);
    expect((await reserveCredits(monthFull, caps, '2026-11-04', MONTH, 60)).ok).toBe(false);
    expect(snap(monthFull)).toBe(b);
    // The room's day is not raised by a reservation the month refused.
    expect(monthFull.raw.prepare("SELECT count(*) AS n FROM quota_global WHERE day = '2026-11-04'").get()).toEqual({ n: 0 });
  });
  it('takes caps of 1 and 0 at the edge', async () => {
    const db = fakeD1();
    expect((await reserveCredits(db, { ...CAPS, creditsDay: 60 }, DAY, MONTH, 60)).ok).toBe(true);
    expect((await reserveCredits(db, { ...CAPS, creditsDay: 60 }, DAY, MONTH, 1)).ok).toBe(false);
    expect((await reserveCredits(fakeD1(), { ...CAPS, creditsDay: 0 }, DAY, MONTH, 60)).ok).toBe(false);
    expect((await reserveCredits(fakeD1(), { ...CAPS, creditsMonth: 0 }, DAY, MONTH, 60)).ok).toBe(false);
  });
  it('lets exactly one of two concurrent reservations take the last 60', async () => {
    const db = slow(fakeD1());
    await reserveCredits(db, CAPS, DAY, MONTH, 440);
    const r = await Promise.all([reserveCredits(db, CAPS, DAY, MONTH, 60), reserveCredits(db, CAPS, DAY, MONTH, 60)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect((await usage(db, A, DAY, MONTH)).creditsDay).toBe(500);
    // The month's last slot, across two days.
    const m = slow(fakeD1());
    const caps = { ...CAPS, creditsDay: 100000 };
    await reserveCredits(m, caps, DAY, MONTH, 1940);
    const r2 = await Promise.all([reserveCredits(m, caps, '2026-11-04', MONTH, 60), reserveCredits(m, caps, '2026-11-05', MONTH, 60)]);
    expect(r2.filter((x) => x.ok)).toHaveLength(1);
    expect((await usage(m, A, DAY, MONTH)).creditsMonth).toBe(2000);
  });
  it('never over-spends under a crowd', async () => {
    const db = slow(fakeD1());
    const r = await Promise.all(Array.from({ length: 20 }, () => reserveCredits(db, CAPS, DAY, MONTH, 60)));
    expect(r.filter((x) => x.ok)).toHaveLength(8);
    expect((await usage(db, A, DAY, MONTH)).creditsDay).toBe(480);
  });
  it('rejects bad arguments', async () => {
    const db = fakeD1();
    await expect(reserveCredits(db, CAPS, DAY, MONTH, 0)).rejects.toThrow(RangeError);
    await expect(reserveCredits(db, CAPS, DAY, MONTH, 1.5)).rejects.toThrow(RangeError);
    await expect(reserveCredits(db, CAPS, DAY, '2026-12', 60)).rejects.toThrow(RangeError);
    await expect(reserveCredits(db, CAPS, DAY, MONTH, 60, { id: 'v001', wished: 20, billed: 20 })).rejects.toThrow(RangeError);
  });
});

describe('reserveCredits for a row', () => {
  it('records the day, month and shares on the row in the same batch', async () => {
    const db = fakeD1();
    const id = await takenRow(db);
    expect(await reserveCredits(db, CAPS, DAY, MONTH, 60, { id, wished: 20, billed: 40 })).toEqual({ ok: true });
    expect(await getRow(db, id)).toMatchObject({ credits_day: DAY, credits_month: MONTH, wished_credits: 20, billed_credits: 40 });
  });
  it('refuses a row that is not taken, or already paid for, and spends nothing', async () => {
    const db = fakeD1();
    const { id: read } = await insertReading(db, reading(1));
    expect(await reserveCredits(db, CAPS, DAY, MONTH, 60, { id: read, wished: 30, billed: 30 })).toEqual({ ok: false, reason: 'row' });
    expect(await reserveCredits(db, CAPS, DAY, MONTH, 60, { id: 'v999', wished: 30, billed: 30 })).toEqual({ ok: false, reason: 'row' });
    const id = await takenRow(db, B);
    expect((await reserveCredits(db, CAPS, DAY, MONTH, 60, { id, wished: 30, billed: 30 })).ok).toBe(true);
    expect(await reserveCredits(db, CAPS, DAY, MONTH, 60, { id, wished: 30, billed: 30 })).toEqual({ ok: false, reason: 'row' });
    expect((await usage(db, A, DAY, MONTH)).creditsDay).toBe(60);
  });
  it('lets one of two concurrent attempts to pay for the same row through', async () => {
    const db = slow(fakeD1());
    const id = await takenRow(db);
    const r = await Promise.all([reserveCredits(db, CAPS, DAY, MONTH, 60, { id, wished: 30, billed: 30 }), reserveCredits(db, CAPS, DAY, MONTH, 60, { id, wished: 30, billed: 30 })]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect((await usage(db, A, DAY, MONTH)).creditsDay).toBe(60);
  });
});

describe('refundCredits', () => {
  async function paid(db: D1Like, wished = 30, billed = 30) {
    const id = await takenRow(db);
    expect((await reserveCredits(db, CAPS, DAY, MONTH, wished + billed, { id, wished, billed })).ok).toBe(true);
    return id;
  }
  it("gives one lane's share back to the day and the month", async () => {
    const db = fakeD1();
    const id = await paid(db);
    expect(await refundCredits(db, id, 'billed', NOW)).toBe(true);
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ creditsDay: 30, creditsMonth: 30 });
    expect(await getRow(db, id)).toMatchObject({ billed_refunded_ms: NOW, wished_refunded_ms: null });
    expect(await refundCredits(db, id, 'wished', NOW + 1)).toBe(true);
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ creditsDay: 0, creditsMonth: 0 });
  });
  it('is idempotent per row and lane: a second refund of the same lane changes nothing', async () => {
    const db = fakeD1();
    const other = await paid(db);
    const id = await takenRow(db, B);
    await reserveCredits(db, CAPS, DAY, MONTH, 60, { id, wished: 30, billed: 30 });
    expect(await refundCredits(db, id, 'wished', NOW)).toBe(true);
    expect(await refundCredits(db, id, 'wished', NOW + 1)).toBe(false);
    expect(await refundCredits(db, id, 'wished', NOW + 2)).toBe(false);
    expect((await usage(db, A, DAY, MONTH)).creditsDay).toBe(90); // 120 - 30, once
    expect((await getRow(db, id))?.wished_refunded_ms).toBe(NOW);
    expect((await getRow(db, other))?.wished_refunded_ms).toBeNull();
  });
  it('never takes a counter below zero', async () => {
    const db = fakeD1();
    const id = await paid(db);
    db.raw.exec("UPDATE quota_global SET credits = 10; UPDATE quota_month SET credits = 5;"); // as if drifted
    expect(await refundCredits(db, id, 'wished', NOW)).toBe(true);
    expect(await refundCredits(db, id, 'billed', NOW)).toBe(true);
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ creditsDay: 0, creditsMonth: 0 });
  });
  it('refunds nothing for a row that was never paid, a lane with no credits, or no such row', async () => {
    const db = fakeD1();
    const id = await takenRow(db);
    expect(await refundCredits(db, id, 'wished', NOW)).toBe(false);
    expect(await refundCredits(db, 'v999', 'wished', NOW)).toBe(false);
    const p = await takenRow(db, B);
    await reserveCredits(db, CAPS, DAY, MONTH, 60, { id: p, wished: 0, billed: 60 });
    expect(await refundCredits(db, p, 'wished', NOW)).toBe(false);
    expect((await usage(db, A, DAY, MONTH)).creditsDay).toBe(60);
  });
  it('lowers the day and month the take raised, even after midnight', async () => {
    const db = fakeD1();
    const id = await paid(db);
    await reserveCredits(db, CAPS, '2026-11-04', MONTH, 60);
    await refundCredits(db, id, 'wished', NOW + 86_400_000);
    expect(await usage(db, A, DAY, MONTH)).toMatchObject({ creditsDay: 30, creditsMonth: 90 });
    expect((await usage(db, A, '2026-11-04', MONTH)).creditsDay).toBe(60);
  });
  it('lets two concurrent refunds of one lane give back one share', async () => {
    const db = slow(fakeD1());
    const id = await paid(db);
    const r = await Promise.all([refundCredits(db, id, 'billed', NOW), refundCredits(db, id, 'billed', NOW)]);
    expect(r.filter(Boolean)).toHaveLength(1);
    expect((await usage(db, A, DAY, MONTH)).creditsDay).toBe(30);
  });
  it('frees the room for another take', async () => {
    const db = fakeD1();
    const id = await paid(db, 250, 250); // the day is full
    expect((await reserveCredits(db, CAPS, DAY, MONTH, 60)).ok).toBe(false);
    await refundCredits(db, id, 'wished', NOW);
    expect((await reserveCredits(db, CAPS, DAY, MONTH, 60)).ok).toBe(true);
  });
});

describe('insertReading and seq', () => {
  it('numbers rows v001, v002 and so on, in order', async () => {
    const db = fakeD1();
    const a = await insertReading(db, reading(1));
    const b = await insertReading(db, reading(2, B));
    expect([a, b]).toEqual([{ id: 'v001', seq: 1 }, { id: 'v002', seq: 2 }]);
    expect(await getRow(db, 'v002')).toMatchObject({ status: 'read', email_hash: B, lane_head_seq: 0, reading_day: DAY, wished_credits: 0, claude_in: 0 });
  });
  it('keeps the wish and the arbiter output as the text it was given', async () => {
    const db = fakeD1();
    const { id } = await insertReading(db, reading(1, A, { wishJson: '{"text":"a  b"}', arbiterJson: '{"verdict":"ok","n":[1,2]}', branch: 'main', claudeIn: 900, claudeOut: 120 }));
    expect(await getRow(db, id)).toMatchObject({ wish_json: '{"text":"a  b"}', arbiter_json: '{"verdict":"ok","n":[1,2]}', branch: 'main', claude_in: 900, claude_out: 120 });
  });
  it('widens past three digits without a gap', async () => {
    const db = fakeD1();
    db.raw.prepare(`INSERT INTO visitor_nodes (id, seq, email_hash, created_ms, reading_day, lane_head_seq, wish_json, arbiter_json) VALUES ('v999', 999, ?, 0, ?, 0, '{}', '{}')`).run(A, DAY);
    expect((await insertReading(db, reading(1))).id).toBe('v1000');
  });
  it('gives concurrent readings distinct seqs with no gaps', async () => {
    const db = slow(fakeD1());
    const made = await Promise.all(Array.from({ length: 25 }, (_, i) => insertReading(db, reading(i, H((i % 4).toString(16))))));
    const seqs = made.map((m) => m.seq).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(new Set(made.map((m) => m.id)).size).toBe(25);
    const stored = await db.prepare('SELECT seq FROM visitor_nodes ORDER BY seq').all<{ seq: number }>();
    expect(stored.results?.map((r) => r.seq)).toEqual(seqs);
  });
  it('takes no seq for a reading that was refused', async () => {
    const db = fakeD1();
    const tight = { ...CAPS, readingsVisitor: 1 };
    const store = async () => {
      const r = await reserveReading(db, tight, A, DAY);
      return r.ok ? insertReading(db, reading(1)) : null;
    };
    expect(await store()).toMatchObject({ seq: 1 });
    expect(await store()).toBeNull();
    expect(await store()).toBeNull();
    const b = await reserveReading(db, tight, B, DAY);
    expect(b.ok).toBe(true);
    expect(await insertReading(db, reading(2, B))).toMatchObject({ seq: 2 });
  });
  it('rejects an email as the owner', async () => {
    await expect(insertReading(fakeD1(), { ...reading(1), emailHash: 'someone@example.com' })).rejects.toThrow(RangeError);
  });
});

describe('moving a row between statuses', () => {
  const ALLOWED: Record<Status, Status[]> = {
    read: ['taken', 'left', 'failed'], taken: ['rendering', 'failed'], rendering: ['done', 'failed', 'hidden'], done: ['promoted', 'hidden'], left: [], failed: [],
    promoted: ['hidden'], hidden: [],
  };
  /** Gets a fresh row into `status` by the allowed path. */
  async function rowAt(db: D1Like, status: Status) {
    const { id } = await insertReading(db, { ...reading(1), laneHeadSeq: await laneHeadSeq(db) });
    const path: Record<Status, Status[]> = { read: [], taken: ['taken'], left: ['left'], rendering: ['taken', 'rendering'], done: ['taken', 'rendering', 'done'], failed: ['failed'], promoted: ['taken', 'rendering', 'done', 'promoted'], hidden: ['taken', 'rendering', 'done', 'hidden'] };
    for (const s of path[status]) expect((await moveStatus(db, id, s)).moved).toBe(true);
    return id;
  }
  it('matches the table of allowed moves', () => {
    for (const to of STATUSES) for (const from of STATUSES) expect(MOVES_INTO[to].includes(from)).toBe(ALLOWED[from].includes(to));
  });
  for (const from of STATUSES)
    for (const to of STATUSES) {
      const ok = ALLOWED[from].includes(to);
      it(`${from} -> ${to} is ${ok ? 'allowed' : 'refused'}`, async () => {
        const db = fakeD1();
        const id = await rowAt(db, from);
        const r = await moveStatus(db, id, to);
        expect(r.moved).toBe(ok);
        expect((await getRow(db, id))?.status).toBe(ok ? to : from);
        if (!ok) expect(r).toEqual({ moved: false, reason: 'status' });
      });
    }
  it('takes a hidden row out of the lane, and a reading made on it then finds the lane moved', async () => {
    const db = fakeD1();
    const id = await rowAt(db, 'done');
    const { id: next } = await insertReading(db, { ...reading(2), laneHeadSeq: await laneHeadSeq(db) });
    expect((await takenRows(db)).map((r) => r.id)).toEqual([id]);
    expect((await moveStatus(db, id, 'hidden')).moved).toBe(true);
    expect(await takenRows(db)).toEqual([]);
    expect(await laneHeadSeq(db)).toBe(0);
    expect(await moveStatus(db, next, 'taken')).toEqual({ moved: false, reason: 'stale' });
  });
  it('the rebuilt table keeps every row, column and index (migrations/0004)', () => {
    const raw = fakeD1().raw;
    const cols = raw.prepare("SELECT name FROM pragma_table_info('visitor_nodes')").all().map((r) => String(r.name));
    expect(cols.at(-1)).toBe('promoted_as');
    expect(cols).toHaveLength(29);
    expect(raw.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'visitor_nodes' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name)).toEqual(['visitor_nodes_by_hash', 'visitor_nodes_by_status']);
    expect(() => raw.exec("INSERT INTO visitor_nodes (id, seq, email_hash, created_ms, reading_day, status, lane_head_seq, wish_json, arbiter_json) VALUES ('v001', 1, '" + 'a'.repeat(64) + "', 1, '2026-11-03', 'gone', 0, '{}', '{}')")).toThrow(/CHECK/);
  });
  it('refuses a double take at the database: concurrent takes of one row, one wins', async () => {
    const db = slow(fakeD1());
    const { id } = await insertReading(db, reading(1));
    const r = await Promise.all([moveStatus(db, id, 'taken'), moveStatus(db, id, 'taken')]);
    expect(r.filter((x) => x.moved)).toHaveLength(1);
    expect(r.find((x) => !x.moved)).toEqual({ moved: false, reason: 'status' });
  });
  it('refuses a take once the lane has moved, and lets only one of two readings at the same head in', async () => {
    const db = slow(fakeD1());
    const a = await insertReading(db, reading(1));
    const b = await insertReading(db, reading(2, B)); // both read with the lane empty
    const r = await Promise.all([moveStatus(db, a.id, 'taken'), moveStatus(db, b.id, 'taken')]);
    expect(r.filter((x) => x.moved)).toHaveLength(1);
    expect(r.find((x) => !x.moved)).toEqual({ moved: false, reason: 'stale' });
    // The loser can leave; a fresh reading at the new head can be taken.
    const loser = r[0].moved ? b.id : a.id;
    expect((await moveStatus(db, loser, 'left')).moved).toBe(true);
    const c = await insertReading(db, { ...reading(3), laneHeadSeq: await laneHeadSeq(db) });
    expect((await moveStatus(db, c.id, 'taken')).moved).toBe(true);
  });
  it('lets a lane that is behind by a failed row move on: a failed row is not the head', async () => {
    const db = fakeD1();
    const a = await insertReading(db, reading(1));
    await moveStatus(db, a.id, 'taken');
    const b = await insertReading(db, { ...reading(2), laneHeadSeq: 1 });
    await moveStatus(db, a.id, 'failed');
    expect(await laneHeadSeq(db)).toBe(0);
    expect((await moveStatus(db, b.id, 'taken'))).toEqual({ moved: false, reason: 'stale' }); // it was read at head 1
  });
  it("moves only the owner's row when asked", async () => {
    const db = fakeD1();
    const { id } = await insertReading(db, reading(1));
    expect(await moveStatus(db, id, 'taken', {}, { emailHash: B })).toEqual({ moved: false, reason: 'owner' });
    expect((await getRow(db, id))?.status).toBe('read');
    expect((await moveStatus(db, id, 'taken', {}, { emailHash: A })).moved).toBe(true);
    expect(await moveStatus(db, 'v999', 'taken')).toEqual({ moved: false, reason: 'missing' });
  });
  it('moves only from the statuses the caller names, and never from one MOVES_INTO does not allow', async () => {
    const db = fakeD1();
    const id = await takenRow(db);
    // A refusal meant for a `read` row cannot catch it once taken.
    expect(await moveStatus(db, id, 'failed', {}, { from: ['read'] })).toEqual({ moved: false, reason: 'status' });
    expect((await getRow(db, id))?.status).toBe('taken');
    expect((await moveStatus(db, id, 'failed', {}, { from: ['taken'] })).moved).toBe(true);
    await expect(moveStatus(db, id, 'taken', {}, { from: ['failed'] })).rejects.toThrow(RangeError);
  });
  it('moves a paid or an unpaid row only, when asked', async () => {
    const db = fakeD1();
    const id = await takenRow(db);
    expect(await moveStatus(db, id, 'rendering', {}, { paid: true })).toEqual({ moved: false, reason: 'status' });
    expect((await reserveCredits(db, CAPS, DAY, MONTH, 60, { id, wished: 24, billed: 36 })).ok).toBe(true);
    expect(await moveStatus(db, id, 'failed', {}, { from: ['taken'], paid: false })).toEqual({ moved: false, reason: 'status' });
    expect((await moveStatus(db, id, 'rendering', {}, { paid: true })).moved).toBe(true);
  });
  it('applies the patch in the same statement, and only when the move happens', async () => {
    const db = fakeD1();
    const { id } = await insertReading(db, reading(1));
    const r = await moveStatus(db, id, 'taken', { witnessed_at: '2026-11-03T12:00:00Z', branch: 'main' });
    expect(r.moved && r.row).toMatchObject({ status: 'taken', witnessed_at: '2026-11-03T12:00:00Z', branch: 'main' });
    expect((await moveStatus(db, id, 'taken', { witnessed_at: 'changed' })).moved).toBe(false);
    expect((await getRow(db, id))?.witnessed_at).toBe('2026-11-03T12:00:00Z');
  });
  it('refuses a patch that names a column it should not', async () => {
    const db = fakeD1();
    const { id } = await insertReading(db, reading(1));
    await expect(moveStatus(db, id, 'taken', { status: 'done' } as never)).rejects.toThrow(RangeError);
    await expect(moveStatus(db, id, 'taken', { 'seq = 5, id': 'x' } as never)).rejects.toThrow(RangeError);
    await expect(moveStatus(db, id, 'taken', { wished_credits: 999 } as never)).rejects.toThrow(RangeError);
    await expect(updateRow(db, id, { email_hash: B } as never)).rejects.toThrow(RangeError);
    expect((await getRow(db, id))?.status).toBe('read');
  });
  it('refuses an unknown target status', async () => {
    const { id } = await insertReading(fakeD1(), reading(1));
    await expect(moveStatus(fakeD1(), id, "taken'; --" as never)).rejects.toThrow(RangeError);
  });
});

describe('rows', () => {
  it('hands a visitor only their own row', async () => {
    const db = fakeD1();
    const { id } = await insertReading(db, reading(1));
    expect(await getRowFor(db, id, A)).toMatchObject({ id });
    expect(await getRowFor(db, id, B)).toBeNull();
    expect(await getRowFor(db, 'v404', A)).toBeNull();
  });
  it('lists the rows that stand in the world, in seq order, and not the read, left or failed ones', async () => {
    const db = fakeD1();
    const ids: string[] = [];
    for (let i = 0; i < 6; i++) ids.push((await insertReading(db, { ...reading(i, A), laneHeadSeq: await laneHeadSeq(db) })).id);
    // v001 taken, v002 left, v003 read, v004 taken->failed, v005 taken->rendering
    await moveStatus(db, ids[0], 'taken');
    await moveStatus(db, ids[1], 'left');
    expect((await takenRows(db)).map((r) => r.id)).toEqual(['v001']);
    const d = await insertReading(db, { ...reading(9), laneHeadSeq: await laneHeadSeq(db) });
    await moveStatus(db, d.id, 'taken');
    await moveStatus(db, d.id, 'rendering');
    await moveStatus(db, d.id, 'done');
    await moveStatus(db, d.id, 'promoted');
    expect((await takenRows(db)).map((r) => r.id)).toEqual(['v001', d.id]);
    expect(await laneHeadSeq(db)).toBe(7);
  });
  it('reports the lane head as 0 when nothing is taken', async () => {
    const db = fakeD1();
    await insertReading(db, reading(1));
    expect(await laneHeadSeq(db)).toBe(0);
  });
  it('updates fields without touching status, and says whether the row exists', async () => {
    const db = fakeD1();
    const { id } = await insertReading(db, reading(1));
    expect(await updateRow(db, id, { wished_task_id: 't-1', wished_status: 'RUNNING', claude_in: 5, claude_out: 6 })).toBe(true);
    expect(await getRow(db, id)).toMatchObject({ status: 'read', wished_task_id: 't-1', wished_status: 'RUNNING', claude_in: 5, claude_out: 6 });
    expect(await updateRow(db, 'v404', { branch: 'x' })).toBe(false);
    expect(await updateRow(db, id, {})).toBe(true);
  });
  it('lets one of two simultaneous polls through inside the gap, and hands it the row as it stands', async () => {
    const db = slow(fakeD1());
    const id = await takenRow(db);
    expect(await claimPoll(db, id, NOW, 3000)).toBeNull(); // only a rendering row is polled
    await moveStatus(db, id, 'rendering');
    const r = await Promise.all([claimPoll(db, id, NOW, 3000), claimPoll(db, id, NOW, 3000)]);
    expect(r.filter(Boolean)).toHaveLength(1);
    expect(r.find(Boolean)).toMatchObject({ id, status: 'rendering', last_polled_ms: NOW });
    expect(await claimPoll(db, id, NOW + 2999, 3000)).toBeNull();
    expect(await claimPoll(db, id, NOW + 3000, 3000)).toMatchObject({ last_polled_ms: NOW + 3000 });
    expect(await claimPoll(db, 'v404', NOW, 3000)).toBeNull();
  });
  it('gives a lane its clip key once: a later key reads back the first', async () => {
    const db = fakeD1();
    const id = await takenRow(db);
    expect(await claimClipKey(db, id, 'wished', 'k-early')).toBeNull(); // not rendering yet
    await moveStatus(db, id, 'rendering');
    expect(await claimClipKey(db, id, 'wished', 'k-first')).toBe('k-first');
    expect(await claimClipKey(db, id, 'wished', 'k-second')).toBe('k-first');
    expect(await claimClipKey(db, id, 'billed', 'k-billed')).toBe('k-billed');
    expect(await getRow(db, id)).toMatchObject({ wished_clip_key: 'k-first', billed_clip_key: 'k-billed' });
    await expect(claimClipKey(db, id, 'x' as never, 'k')).rejects.toThrow(RangeError);
    // A row taken down mid-render never gains a key.
    const other = await takenRow(db, B);
    await moveStatus(db, other, 'rendering');
    await moveStatus(db, other, 'hidden');
    expect(await claimClipKey(db, other, 'wished', 'k-late')).toBeNull();
  });
  it('expires a rendering row: open lanes fail, finished ones stay, the row is done', async () => {
    const db = fakeD1();
    const id = await takenRow(db);
    expect(await expireRendering(db, id)).toBeNull();
    await moveStatus(db, id, 'rendering', { wished_status: 'succeeded', billed_status: 'running' });
    expect(await expireRendering(db, id)).toMatchObject({ status: 'done', wished_status: 'succeeded', billed_status: 'failed' });
    expect(await expireRendering(db, id)).toBeNull();
  });
  it('never stores an email: only hashes appear in any column', async () => {
    const db = fakeD1();
    await reserveReading(db, CAPS, A, DAY);
    await insertReading(db, reading(1));
    const dump = JSON.stringify(['visitor_nodes', 'quota_day', 'quota_global', 'quota_month'].map((t) => db.raw.prepare(`SELECT * FROM ${t}`).all()));
    expect(dump).not.toMatch(/@/);
  });
});
