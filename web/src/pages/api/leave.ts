// POST /api/leave {id}: the visitor leaves their reading; it still counts against their day (src/lib/room/wish.ts).
import type { APIRoute } from 'astro';
import { liveDeps } from '../../lib/room/live';
import { postLeave } from '../../lib/room/wish';

export const prerender = false;

export const POST: APIRoute = ({ request, locals }) => postLeave(request, locals.room, liveDeps());
