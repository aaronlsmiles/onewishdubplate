// Wires the room's middleware (src/lib/room/middleware.ts) to the Worker: its bindings and the Access keys. The
// middleware also runs once per prerendered page at build time; roomMiddleware passes those through, and fails the
// build if one of them is a room route.
import { defineMiddleware } from 'astro:middleware';
import { accessKeys } from './lib/room/keys';
import { roomMiddleware } from './lib/room/middleware';
import { roomEnv } from './lib/room/runtime';

export const onRequest = defineMiddleware((context, next) =>
  roomMiddleware(context, () => next(), { env: roomEnv, keys: (cfg) => accessKeys(cfg.certsUrl, roomEnv), now: Date.now }),
);
