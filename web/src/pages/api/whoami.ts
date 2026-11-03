// A gate probe: it answers { ok: true } to anyone the middleware let through. It carries nothing of the viewer (not the
// email, not the hash), so there is nothing here to leak. D3 adds the real routes beside it.
import type { APIRoute } from 'astro';

export const prerender = false;

export const GET: APIRoute = () => Response.json({ ok: true });
export const POST: APIRoute = () => Response.json({ ok: true });
