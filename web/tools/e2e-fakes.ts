// The room's e2e stand-ins for Anthropic and Runway, one small server on 127.0.0.1 (sub-plan D4a). The Worker is pointed at it only in a local build
// (src/lib/room/upstream.ts). Nothing here touches the network, and nothing is a real key or a real answer: the arbiter's words are invented from the wish.
//
// Anthropic  POST /v1/messages          a valid answer for the wish. A wish containing "declineme" is refused, "slowme" is answered after 2.5 s, "badshape" is not JSON.
// Runway     POST /v1/image_to_video    a task per call (2 s is the wished draft, 3 s the billed one). A prompt containing "FAILDRAFT" makes that task fail.
//            GET  /v1/tasks/:id         PENDING, then RUNNING, then SUCCEEDED (or FAILED) on the third look.
//            GET  /output/:id.mp4       a small clip of the right length.
// Test API   GET /health, GET /_calls (what was asked, without any key), POST /_reset.
// Usage: node tools/e2e-fakes.ts   (the room's Playwright config starts it)
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { isMain } from './is-main.ts';

export const FAKES_PORT = 4390;
const fixture = (n: string) => readFileSync(fileURLToPath(new URL(`../e2e/fixtures/${n}`, import.meta.url)));

interface Task { lane: 'wished' | 'billed'; looks: number; fail: boolean }
interface Calls { anthropic: { wish: string }[]; runway: { duration: number; image: boolean; seed: number | null; ratio: string | null; model: string | null }[]; looks: number }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Json = Record<string, unknown>;
function readJson(req: IncomingMessage): Promise<Json> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { resolve({}); }
    });
  });
}

const send = (res: ServerResponse, status: number, body: unknown, type = 'application/json') => {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': type, 'content-length': Buffer.byteLength(data) });
  res.end(data);
};

/** The arbiter's answer to a wish, in the invented words the e2e looks for. The price quotes the wish itself, so the engine's own validation passes it. */
export function answerFor(wish: string) {
  return {
    reading: `The witness reads: ${wish}`,
    fields: { paid_by: 'nearest', term: 'forever' },
    verdict: 'accrete',
    contradicts: null,
    grant: { text: 'The wish is granted in the next room.', prompt: 'FAKE-GRANT-PROMPT a slow pan across the yard. No text on screen.', at_seconds: 0 },
    price: { text: 'Every later wish pays a little more.', taken_from: wish, prompt: 'FAKE-PRICE-PROMPT the same pan, a lamp going dark after one second. No text on screen.', at_seconds: 1 },
    debt: { kind: 'standing' },
    reasoning: 'FAKE-REASONING',
  };
}

export function createFakes() {
  const tasks = new Map<string, Task>();
  let n = 0;
  const calls: Calls = { anthropic: [], runway: [], looks: 0 };
  const reset = () => { tasks.clear(); calls.anthropic = []; calls.runway = []; calls.looks = 0; };

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      if (url.pathname === '/_calls') return send(res, 200, calls);
      if (url.pathname === '/_reset' && req.method === 'POST') { reset(); return send(res, 200, { ok: true }); }

      if (req.method === 'POST' && url.pathname === '/v1/messages') {
        const body = await readJson(req);
        const content = (body.messages as { content?: unknown }[] | undefined)?.[0]?.content;
        const text = Array.isArray(content) ? (((content as { type?: string; text?: string }[]).find((b) => b.type === 'text')?.text) ?? '') : String(content ?? '');
        const line = /^Wish: (".*")$/m.exec(text)?.[1];
        const wish: string = line ? JSON.parse(line) : '';
        calls.anthropic.push({ wish });
        if (wish.includes('slowme')) await sleep(2500);
        const usage = { input_tokens: 900, output_tokens: 700, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
        const base = { id: 'msg_fake', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_sequence: null, usage };
        if (wish.includes('declineme')) return send(res, 200, { ...base, content: [], stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'other', explanation: null } });
        const out = wish.includes('badshape') ? 'this is not json' : JSON.stringify(answerFor(wish));
        return send(res, 200, { ...base, content: [{ type: 'text', text: out }], stop_reason: 'end_turn', stop_details: null });
      }

      if (req.method === 'POST' && url.pathname === '/v1/image_to_video') {
        const body = await readJson(req);
        const lane = body.duration === 2 ? 'wished' : 'billed';
        const id = `fk-${lane}-${++n}`;
        tasks.set(id, { lane, looks: 0, fail: String(body.promptText ?? '').includes('FAILDRAFT') });
        calls.runway.push({ duration: Number(body.duration), image: typeof body.promptImage === 'string' && body.promptImage.startsWith('data:image/jpeg;base64,'), seed: typeof body.seed === 'number' ? body.seed : null, ratio: typeof body.ratio === 'string' ? body.ratio : null, model: typeof body.model === 'string' ? body.model : null });
        return send(res, 200, { id });
      }

      const task = /^\/v1\/tasks\/([A-Za-z0-9-]+)$/.exec(url.pathname);
      if (req.method === 'GET' && task) {
        const t = tasks.get(task[1]!);
        if (!t) return send(res, 404, { error: 'no such task' });
        calls.looks++;
        t.looks++;
        if (t.looks === 1) return send(res, 200, { id: task[1], status: 'PENDING' });
        if (t.looks === 2) return send(res, 200, { id: task[1], status: 'RUNNING' });
        if (t.fail) return send(res, 200, { id: task[1], status: 'FAILED' });
        return send(res, 200, { id: task[1], status: 'SUCCEEDED', output: [`https://runway-output.test/${task[1]}.mp4`] });
      }

      const out = /^\/output\/(fk-(wished|billed)-\d+)\.mp4$/.exec(url.pathname);
      if (req.method === 'GET' && out) return send(res, 200, fixture(out[2] === 'wished' ? 'draft-2s.mp4' : 'draft-3s.mp4'), 'video/mp4');

      return send(res, 404, { error: 'not here' });
    } catch {
      return send(res, 500, { error: 'fake failed' });
    }
  });
}

if (isMain(import.meta.url)) {
  createFakes().listen(FAKES_PORT, '127.0.0.1', () => console.log(`e2e fakes on http://127.0.0.1:${FAKES_PORT}`));
}
