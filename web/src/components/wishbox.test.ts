import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import Wishbox from './Wishbox.astro';
import { inlineContent } from '../lib/room/csp-html';
import type { RoomPage } from '../lib/room/page';

const base = { open: true, left: 2, perDay: 2, error: null, justDone: null, wishbox: { kind: 'idle' } } as unknown as RoomPage;
const render = async (room: Partial<RoomPage>) => (await AstroContainer.create()).renderToString(Wishbox, { props: { room: { ...base, ...room } } });

describe('the wishbox markup (what the page without script gets)', () => {
  it('is a form that posts to /room, with the three fields labelled, their limits in words and the two lines the room asks for', async () => {
    const html = await render({});
    expect(html).toMatch(/<form[^>]*method="post"[^>]*action="\/room"/);
    expect(html).toContain('name="action" value="reading"');
    expect(html).toMatch(/<label for="wb-text">Make a wish<\/label>[\s\S]*Up to 400 characters/);
    expect(html).toMatch(/<textarea[^>]*id="wb-text"[^>]*maxlength="400"[^>]*required[^>]*aria-describedby="wb-text-limit"/);
    expect(html).toMatch(/<label for="wb-paid">Who pays[\s\S]*Optional, up to 120 characters/);
    expect(html).toMatch(/<input[^>]*id="wb-paid"[^>]*maxlength="120"/);
    expect(html).toMatch(/<label for="wb-term">For how long[\s\S]*up to 120 characters/);
    expect(html).toContain('Your wish and its reading appear on this page as ‘a visitor’, and may later join the public replay. Your words go to Claude, and video prompts written from them go to Runway. Your email signs you in and is never shown; your wishes are stored under a scrambled fingerprint of it. To have a wish taken out of the room, write to hello@studionephele.com; one that has joined the public replay may not be fully removable.');
    expect(html).toContain('counts as one of today’s wishes whether or not you take it, and closing the page during a reading still counts it');
    expect(html).toContain('2 of 2 wishes left today');
    expect(html.indexOf('wb-consent')).toBeLessThan(html.indexOf('data-submit'));
  });

  it('has exactly one live region, polite, and no link or form that needs script', async () => {
    for (const box of [{ kind: 'idle' }, { kind: 'read', id: 'v001', reading: 'r', paid_by: 'nearest', term: 'forever', verdict: 'accrete', wish: 'w', after: 'n010', contradicts: null }, { kind: 'rendering', id: 'v001', reading: 'r', paid_by: 'nearest', term: 'forever', verdict: 'accrete', wish: 'w', after: 'n010', contradicts: null, lanes: { wished: 'pending', billed: 'running' } }]) {
      const html = await render({ wishbox: box as never });
      expect((html.match(/<[^>]*(aria-live=|role="(status|alert|log)")[^>]*>/g) ?? []).length).toBe(1);
      expect(html).toMatch(/aria-live="polite"/);
      expect(inlineContent(html).filter((x) => !x.startsWith('a script from elsewhere'))).toEqual([]);
    }
  });

  it('says, before Take it, the visitor\'s own words, what the wish would do to the world and what taking it makes', async () => {
    const fork = await render({ wishbox: { kind: 'read', id: 'v009', reading: 'The witness reads: y', paid_by: 'nearest', term: 'forever', verdict: 'fork', wish: 'Let the rain stop.', after: 'v008', contradicts: 'v004' } });
    expect(fork).toMatch(/Your wish: <q[^>]*>Let the rain stop\.<\/q>/);
    expect(fork).toContain('It can’t be true beside v4, so it starts a new branch from v8, and v4’s price stops there.');
    expect(fork).toMatch(/<p class="wb-effect" id="wb-effect">Taking it makes its two short films/);
    expect(fork).toMatch(/data-take-button aria-describedby="wb-effect"/);
  });
  it('shows the reading with Take it and Leave it as forms of their own, and the way to refresh while the drafts render', async () => {
    const read = await render({ wishbox: { kind: 'read', id: 'v007', reading: 'The witness reads: x', paid_by: 'nearest', term: 'forever', verdict: 'accrete', wish: 'w', after: 'n010', contradicts: null } });
    expect(read).toMatch(/name="action" value="take"[\s\S]*name="id" value="v007"/);
    expect(read).toMatch(/name="action" value="leave"[\s\S]*name="id" value="v007"/);
    expect(read).toContain('The witness reads: x');
    expect(read).toMatch(/<form[^>]*data-form="reading"[^>]*hidden/);
    const busy = await render({ wishbox: { kind: 'rendering', id: 'v007', reading: 'r', paid_by: 'a', term: 'b', verdict: 'accrete', wish: 'w', after: 'n010', contradicts: null, lanes: { wished: 'succeeded', billed: 'running' } } });
    expect(busy).toContain('<a href="/room?w=v007#drafts" data-refresh>Refresh to see the drafts</a>');
    // Already on that wish's address: no fragment, so following the link reloads the page instead of only scrolling.
    const again = await render({ selected: 'v007', wishbox: { kind: 'rendering', id: 'v007', reading: 'r', paid_by: 'a', term: 'b', verdict: 'accrete', wish: 'w', after: 'n010', contradicts: null, lanes: { wished: 'succeeded', billed: 'running' } } });
    expect(again).toContain('<a href="/room?w=v007" data-refresh>Refresh to see the drafts</a>');
    expect(busy).toMatch(/data-draft="wished">ready</);
    expect(busy).toMatch(/data-draft="billed">rendering</);
    expect(busy).toContain('wb-take is-set');
    expect(read).not.toContain('is-set');
  });

  it('says a refusal in the live region, and shuts the form for a closed room or a spent day', async () => {
    const e = await render({ error: { code: 'banned', message: "That wish can't be made here." } });
    expect(e).toMatch(/<p[^>]*data-status[^>]*>That wish can&#39;t be made here\.<\/p>/);
    const closed = await render({ open: false });
    expect(closed).toContain('The room is closed for now.');
    expect(closed).toMatch(/<textarea[^>]*disabled/);
    expect(closed).toMatch(/<button[^>]*data-submit[^>]*disabled/);
    const spent = await render({ left: 0 });
    expect(spent).toContain('0 of 2 wishes left today');
    expect(spent).toMatch(/<button[^>]*data-submit[^>]*disabled/);
    expect(spent).toContain('Come back tomorrow.');
    expect(await render({ perDay: 1, left: 1 })).toContain('1 of 1 wish left today');
  });
});
