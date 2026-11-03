/**
 * The room page's policy. Everything it loads is a file from its own host (the islands, the stylesheets, the fonts, the stills) except the visitors'
 * and the replay's clips, which come from the media host and are named in full. There is no 'unsafe-inline' and no inline script or style: the build emits
 * every script and style as a file, the two head scripts are one linked file (public/boot.js), and a test holds the built page to it.
 * `connect-src 'self'` is for the wishbox's fetches to /api.
 */
export const MEDIA_HOST = 'https://media.studionephele.com';
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  `media-src ${MEDIA_HOST}`,
  "font-src 'self'",
  "img-src 'self' data:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join('; ');

/** On every room response, whatever its status. _headers never reaches a Worker
 *  response, so the middleware sets these. */
export const ROOM_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': CSP,
};

/** A copy of res with the room's headers set (a copy, because a redirect's headers are immutable). */
export function withRoomHeaders(res: Response): Response {
  const out = new Response(res.body, { status: res.status, statusText: res.statusText, headers: new Headers(res.headers) });
  for (const [k, v] of Object.entries(ROOM_HEADERS)) out.headers.set(k, v);
  return out;
}
