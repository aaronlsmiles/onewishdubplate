// POST /api/take {id}: the visitor takes their reading, and its two drafts start (src/lib/room/wish.ts).
import type { APIRoute } from 'astro';
import { liveDeps } from '../../lib/room/live';
import { postTake } from '../../lib/room/wish';

export const prerender = false;

export const POST: APIRoute = ({ request, locals }) => postTake(request, locals.room, liveDeps());
