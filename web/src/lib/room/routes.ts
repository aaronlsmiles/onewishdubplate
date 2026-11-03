/** What the gate does for a route: a page answers a refusal with a plain page, an api route with JSON. */
export type RouteKind = 'page' | 'api';

/** A routePattern's kind (Astro's file path under src/pages), or undefined for a route that isn't the room's. Anything
 *  under /room is a page and anything under /api an api route, so a new file there is gated without a table to update
 *  (fail closed). The match is exact on the segment: /roomy and /apiary pass through. */
export function roomRouteKind(pattern: string): RouteKind | undefined {
  if (pattern === '/room' || pattern.startsWith('/room/')) return 'page';
  if (pattern === '/api' || pattern.startsWith('/api/')) return 'api';
  return undefined;
}

/** The answer for an /api path with no route (src/pages/api/[...rest].ts): JSON, as every api answer is. */
export const notFoundApi = (): Response =>
  new Response(JSON.stringify({ ok: false, error: 'not_found' }), { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
