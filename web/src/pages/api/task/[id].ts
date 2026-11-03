// GET /api/task/:id: the drafts of the visitor's own row, polled at Runway at most every 3 s (src/lib/room/wish.ts).
import type { APIRoute } from 'astro';
import { liveDeps } from '../../../lib/room/live';
import { getTask } from '../../../lib/room/wish';

export const prerender = false;

export const GET: APIRoute = ({ params, locals }) => getTask(params.id ?? '', locals.room, liveDeps());
