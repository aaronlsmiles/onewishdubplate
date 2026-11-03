// Any /api path with no route of its own: a JSON 404. Its pattern is under /api, so the room's middleware gates it like
// every other api route (no token, a 401) and puts the room's headers on, rather than Astro's ungated 404 page answering.
import type { APIRoute } from 'astro';
import { notFoundApi } from '../../lib/room/routes';

export const prerender = false;

export const ALL: APIRoute = () => notFoundApi();
