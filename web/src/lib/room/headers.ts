/** On every room response, whatever its status. _headers never reaches a Worker
 *  response, so the middleware sets these. */
export const ROOM_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

/** A copy of res with the room's headers set (a copy, because a redirect's headers are immutable). */
export function withRoomHeaders(res: Response): Response {
  const out = new Response(res.body, { status: res.status, statusText: res.statusText, headers: new Headers(res.headers) });
  for (const [k, v] of Object.entries(ROOM_HEADERS)) out.headers.set(k, v);
  return out;
}
