import { describe, expect, it } from 'vitest';
import { ROOM_HEADERS, withRoomHeaders } from './headers';

describe('withRoomHeaders', () => {
  it.each([200, 303, 403, 404, 503])('puts every room header on a %i', async (status) => {
    const res = withRoomHeaders(new Response(status === 303 ? null : 'x', { status, headers: status === 303 ? { Location: '/room' } : {} }));
    expect(res.status).toBe(status);
    for (const [k, v] of Object.entries(ROOM_HEADERS)) expect(res.headers.get(k), k).toBe(v);
    if (status === 303) expect(res.headers.get('location')).toBe('/room');
  });
  it("overrides a page's own caching", () => {
    expect(withRoomHeaders(new Response('x', { headers: { 'Cache-Control': 'public, max-age=60' } })).headers.get('cache-control')).toBe('private, no-store');
  });
  it('works on a response whose headers are immutable', () => {
    expect(withRoomHeaders(Response.redirect('https://onewishdubplate.studionephele.com/room', 303)).headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });
  it('lets no script run and no page frame the room', () => {
    expect(ROOM_HEADERS['Content-Security-Policy']).toMatch(/default-src 'none'/);
    expect(ROOM_HEADERS['Content-Security-Policy']).not.toMatch(/script-src/);
    expect(ROOM_HEADERS['Content-Security-Policy']).toMatch(/frame-ancestors 'none'/);
  });
  it('allows no inline style either: styles come only from the linked sheet', () => {
    expect(ROOM_HEADERS['Content-Security-Policy']).toMatch(/style-src 'self';/);
    expect(ROOM_HEADERS['Content-Security-Policy']).not.toMatch(/unsafe-inline/);
  });
});
