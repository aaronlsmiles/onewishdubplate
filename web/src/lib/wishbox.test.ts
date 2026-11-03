import { describe, expect, it } from 'vitest';
import { afterPoll, consequence, errorLine, leftFrom, nextDelay, plainDraft, READING_TIMEOUT_MS, readingStands, roomSpent, voice } from './wishbox';

describe('the wishbox\'s small parts', () => {
  it('says what a reading would do before it is taken: joins the lane, or forks and stops a price, with ids as the page writes them', () => {
    expect(consequence('accrete', 'v008', null)).toBe('It fits the world: it joins the visitors’ lane after v8.');
    expect(consequence('accrete', 'n010', null)).toBe('It fits the world: it joins the visitors’ lane after n010.');
    expect(consequence('fork', 'v008', 'v004')).toBe('It can’t be true beside v4, so it starts a new branch from v8, and v4’s price stops there.');
    expect(consequence('fork', 'n010', 'n002')).toBe('It can’t be true beside n002, so it starts a new branch from n010, and n002’s price stops there.');
    expect(consequence('fork', 'v003', null)).toMatch(/^It can’t be true beside a wish already made/);
  });
  it('sets no client timeout under three minutes', () => {
    expect(READING_TIMEOUT_MS).toBeGreaterThanOrEqual(180_000);
  });
  it('shows the server\'s own line when there is one, and a plain line for the gate\'s bare answers and a lost connection', () => {
    expect(errorLine(429, { message: "You have made today's two wishes. Come back tomorrow." })).toBe("You have made today's two wishes. Come back tomorrow.");
    expect(errorLine(401, null)).toMatch(/sign-in has run out/);
    expect(errorLine(403, { ok: false } as never)).toMatch(/refused that request/);
    expect(errorLine(503, null)).toMatch(/unavailable/);
    expect(errorLine(0, null)).toMatch(/could not be reached/);
    expect(errorLine(500, {})).toMatch(/Something went wrong/);
    expect(errorLine(401, { message: '' })).toMatch(/sign-in/);
  });
  it('offers the take again only when the server could not be reached or failed, never after a refund (409) or a refusal (4xx)', () => {
    expect([0, 500, 502, 503].map(readingStands)).toEqual([true, true, true, true]);
    expect([200, 400, 401, 403, 404, 409, 422, 429].map(readingStands)).toEqual(Array(8).fill(false));
  });
  it('stops polling on every final status, and opens the drafts only once they are done', () => {
    expect(['done', 'promoted'].map(afterPoll)).toEqual(['open', 'open']);
    expect(['rendering', 'taken'].map(afterPoll)).toEqual(['poll', 'poll']);
    expect(['failed', 'left', 'hidden', 'read', undefined, 'anything'].map(afterPoll)).toEqual(Array(6).fill('stop'));
  });
  it('backs polling off by 40% a try from the server\'s gap, to 10 s', () => {
    expect([1, 2, 3, 4].map((n) => nextDelay(3000, n))).toEqual([3000, 4200, 5880, 8232]);
    expect(nextDelay(3000, 50)).toBe(10_000);
    expect(nextDelay(3000, 0)).toBe(3000);
  });
  it('says each draft state in plain words', () => {
    expect([null, 'pending', 'running', 'succeeded', 'failed'].map((s) => plainDraft(s as never))).toEqual(['waiting to start', 'waiting to start', 'rendering', 'ready', 'did not render']);
  });
  it('clears the live region and sets the new line a frame later, so a repeated line is read again', () => {
    const region = { textContent: '' as string | null };
    const frames: (() => void)[] = [];
    const say = voice(region, (run) => frames.push(run));
    say('Left.');
    expect(region.textContent).toBe('');
    frames.shift()!();
    expect(region.textContent).toBe('Left.');
    say('Left.');
    expect(region.textContent).toBe('');
    frames.shift()!();
    expect(region.textContent).toBe('Left.');
  });
  it('lets a newer line win over one still waiting for its frame', () => {
    const region = { textContent: '' as string | null };
    const frames: (() => void)[] = [];
    const say = voice(region, (run) => frames.push(run));
    say('first');
    say('second');
    for (const f of frames.splice(0)) f();
    expect(region.textContent).toBe('second');
  });
  it('takes the server\'s count of a visitor\'s wishes, and says nothing of it when the answer does not', () => {
    expect(leftFrom({ error: 'declined', left: 1 } as never)).toBe(1);
    expect(leftFrom({ ok: true, left: 0 } as never)).toBe(0);
    expect(leftFrom({ error: 'bad_request' } as never)).toBeUndefined();
    expect(leftFrom({ left: '1' } as never)).toBeUndefined();
    expect(leftFrom(null)).toBeUndefined();
  });
  it('leaves a visitor\'s own count alone when the room has spent its day, and says the room is spent', () => {
    // The room's refusal carries no count of the visitor's, and even one that did would be theirs, not the room's.
    expect(leftFrom({ error: 'room_day' } as never)).toBeUndefined();
    expect(roomSpent({ error: 'room_day' })).toBe(true);
    expect(roomSpent({ error: 'visitor_day', left: 0 } as never)).toBe(false);
    expect(roomSpent({ error: 'budget_day' })).toBe(false);
    expect(roomSpent({ ok: true } as never)).toBe(false);
    expect(roomSpent(null)).toBe(false);
  });
});
