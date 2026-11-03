// GET /api/room: the visitors' lane for the page, its ledger, and this visitor's wishes left today (src/lib/room/wish.ts).
// After the response, the room pass moves anyone's drafts on (ctx.waitUntil), so the page never waits on Runway.
import type { APIRoute } from 'astro';
import { liveDeps, waitUntilOf } from '../../lib/room/live';
import { getRoom } from '../../lib/room/wish';

export const prerender = false;

export const GET: APIRoute = ({ locals }) => getRoom(locals.room, liveDeps(waitUntilOf(locals)));
