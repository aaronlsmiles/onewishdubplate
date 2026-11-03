// POST /api/reading {text, paid_by?, term?}: the arbiter reads a wish back (src/lib/room/wish.ts).
import type { APIRoute } from 'astro';
import { liveDeps } from '../../lib/room/live';
import { postReading } from '../../lib/room/wish';

export const prerender = false;

export const POST: APIRoute = ({ request, locals }) => postReading(request, locals.room, liveDeps());
