// The room page's no-script path. A form on /room posts urlencoded fields; this turns one into the JSON request the api takes and runs
// the api's own handler (wish.ts), so the page and the api can never disagree about a rule. The answer is where to send the visitor:
// back to /room, with ?e=<code> when the room refused (the page shows MESSAGES[code]). Nothing is returned that the api would not say.
import type { Viewer } from './gate';
import { readBody } from './origin';
import { MESSAGES, postLeave, postReading, postTake, type WishDeps } from './wish';

export const ROOM_PATH = '/room';
/** A wish of 400 characters, two fields of 120 and an id, percent-encoded at up to nine characters a character, stay well under this. */
export const FORM_MAX_BYTES = 16_384;

const asJson = (body: Record<string, unknown>): Request =>
  new Request('https://room.invalid/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** Where to send the visitor after a form post. The gate has already held the post to this host (sameOrigin). */
export async function handleForm(request: Request, viewer: Viewer, d: WishDeps): Promise<string> {
  const refused = (code: string) => `${ROOM_PATH}?e=${code}`;
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/x-www-form-urlencoded') return refused('bad_request');
  const text = await readBody(request, FORM_MAX_BYTES);
  if (text === null) return refused('bad_request');
  const f = new URLSearchParams(text);
  const get = (k: string) => f.get(k) ?? undefined;
  let res: Response;
  switch (f.get('action')) {
    case 'reading':
      res = await postReading(asJson({ text: get('text'), paid_by: get('paid_by'), term: get('term') }), viewer, d);
      break;
    case 'take':
      res = await postTake(asJson({ id: get('id') }), viewer, d);
      break;
    case 'leave':
      res = await postLeave(asJson({ id: get('id') }), viewer, d);
      break;
    default:
      return refused('bad_request');
  }
  const body = (await res.json().catch(() => null)) as { ok?: unknown; error?: unknown } | null;
  if (res.ok && body?.ok === true) return ROOM_PATH;
  const code = typeof body?.error === 'string' && (Object.hasOwn(MESSAGES, body.error) || body.error === 'visitor_day') ? body.error : 'bad_request';
  return refused(code);
}
