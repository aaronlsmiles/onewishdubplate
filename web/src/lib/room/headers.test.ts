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
  const policy = () => Object.fromEntries(ROOM_HEADERS['Content-Security-Policy']!.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

  it('lets only the page\'s own scripts run, and no page frame the room', () => {
    expect(policy()['script-src']).toEqual(["'self'"]);
    expect(policy()['default-src']).toEqual(["'none'"]);
    expect(policy()['frame-ancestors']).toEqual(["'none'"]);
    expect(policy()['base-uri']).toEqual(["'none'"]);
  });
  it('lets the page fetch its own api, play the media host\'s clips and load its own fonts, and nothing else', () => {
    expect(policy()['connect-src']).toEqual(["'self'"]);
    expect(policy()['media-src']).toEqual(['https://media.studionephele.com']);
    expect(policy()['font-src']).toEqual(["'self'"]);
    expect(policy()['form-action']).toEqual(["'self'"]);
    expect(Object.keys(policy()).sort()).toEqual(['base-uri', 'connect-src', 'default-src', 'font-src', 'form-action', 'frame-ancestors', 'img-src', 'media-src', 'script-src', 'style-src']);
  });
  it('allows nothing inline: styles come only from linked sheets, scripts only from linked files, and no source is a wildcard', () => {
    expect(policy()['style-src']).toEqual(["'self'"]);
    expect(ROOM_HEADERS['Content-Security-Policy']).not.toMatch(/unsafe-inline|unsafe-eval|sha256-|nonce-|\*/);
  });
});
