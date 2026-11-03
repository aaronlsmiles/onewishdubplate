// The room's middleware as a plain function, so unit tests can drive it with fakes (src/middleware.ts wires in the
// Worker's env and the Access keys). It never reads the bindings itself (only runtime.ts does).
import type { JWTVerifyGetKey } from 'jose';
import type { AccessConfig } from './access';
import { gate, type RoomEnv, type Viewer } from './gate';
import { withRoomHeaders } from './headers';
import { roomRouteKind } from './routes';

/** The slice of Astro's middleware context the room reads. */
export interface RoomContext {
  isPrerendered: boolean;
  routePattern: string;
  request: Request;
  url: URL;
  locals: { room?: Viewer };
}
export interface RoomDeps {
  env: RoomEnv;
  keys: (cfg: AccessConfig) => JWTVerifyGetKey;
  now: () => number;
}

/** Gates every room route: /room (a page) and /api/* (JSON). Other routes pass through untouched.
 *  Astro's own origin check (security.checkOrigin) runs before this and answers a cross-site form POST with a bare 403
 *  that carries none of the room's headers; it carries no room state either, so nothing leaks. A room
 *  route must render on demand: a prerendered one would be a static file no gate stands in front of, so it fails the
 *  build. Every room response, whatever its status and a page that throws included, leaves with the room's headers. */
export async function roomMiddleware(context: RoomContext, next: () => Promise<Response>, deps: RoomDeps): Promise<Response> {
  const kind = roomRouteKind(context.routePattern);
  if (context.isPrerendered) {
    if (kind !== undefined) throw new Error(`room route ${context.routePattern} must not be prerendered`);
    return next();
  }
  if (kind === undefined) return next();
  const result = await gate({ kind, request: context.request, url: context.url, env: deps.env, now: deps.now(), keys: deps.keys });
  if (!result.pass) return withRoomHeaders(result.response);
  context.locals.room = result.viewer;
  let res: Response;
  try {
    res = await next();
  } catch (err) {
    console.error('room render failed', (err as Error | undefined)?.name);
    res = new Response(kind === 'api' ? JSON.stringify({ ok: false, error: 'error' }) : 'Error', {
      status: 500, headers: { 'Content-Type': kind === 'api' ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8' },
    });
  }
  return withRoomHeaders(res);
}
