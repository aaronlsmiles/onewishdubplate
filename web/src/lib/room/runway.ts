// The Worker's Runway client: image_to_video create and task retrieve over fetch, against the API the engine pins
// (RUNWAY_API_BASE, RUNWAY_API_VERSION). Bodies are built by the engine's imageToVideoBody, so its request checks run
// before anything is sent. Never retried: a create carries no idempotency key, so a second POST could bill a second task.
import { RUNWAY_API_VERSION, submitRefused, type ImageToVideoBody } from '@owd/engine/runway';
import { runwayBase } from './upstream';

/** A create that did not answer with a task. `refused` is true only when Runway said no before making one (the engine's
 *  REFUSED_SUBMIT_STATUSES): only then are the lane's credits given back. Anything else (a network error, a 5xx, a
 *  timeout, an answer with no id) may have made a task, so its credits stay counted. */
export class RunwayCallError extends Error {
  readonly status: number | null;
  readonly refused: boolean;
  constructor(status: number | null) {
    super(`runway call failed (status ${status ?? 'none'})`);
    this.name = 'RunwayCallError';
    this.status = status;
    this.refused = submitRefused(status);
  }
}

/** Runway's task statuses, as GET /v1/tasks/{id} gives them. */
export type RunwayStatus = 'PENDING' | 'THROTTLED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
const STATUSES: readonly string[] = ['PENDING', 'THROTTLED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'];
export interface RunwayTask {
  status: RunwayStatus;
  /** The first output URL, for a SUCCEEDED task. */
  output?: string;
}

export interface RoomRunway {
  create(body: ImageToVideoBody): Promise<{ id: string }>;
  retrieve(taskId: string): Promise<RunwayTask>;
}

const TASK_ID = /^[A-Za-z0-9-]{1,128}$/;
const CALL_TIMEOUT_MS = 30_000;

/** A client for this env's key, or null when the key is missing (the room then stays closed). */
export function runwayFor(env: { RUNWAYML_API_SECRET?: unknown; LOCAL_RUNWAY_BASE?: unknown }, doFetch: typeof fetch = (u, i) => fetch(u, i)): RoomRunway | null {
  const key = env.RUNWAYML_API_SECRET;
  if (typeof key !== 'string' || key.trim() === '') return null;
  const base = runwayBase(env);
  const headers = { Authorization: `Bearer ${key}`, 'X-Runway-Version': RUNWAY_API_VERSION };
  const call = async (path: string, init: RequestInit): Promise<unknown> => {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, { ...init, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) });
    } catch {
      throw new RunwayCallError(null);
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new RunwayCallError(res.status);
    }
    try {
      return await res.json();
    } catch {
      throw new RunwayCallError(null);
    }
  };
  return {
    async create(body) {
      const r = (await call('/v1/image_to_video', { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })) as { id?: unknown };
      if (typeof r?.id !== 'string' || !TASK_ID.test(r.id)) throw new RunwayCallError(null);
      return { id: r.id };
    },
    async retrieve(taskId) {
      if (!TASK_ID.test(taskId)) throw new RunwayCallError(null);
      const r = (await call(`/v1/tasks/${taskId}`, { method: 'GET', headers })) as { status?: unknown; output?: unknown };
      if (typeof r?.status !== 'string' || !STATUSES.includes(r.status)) throw new RunwayCallError(null);
      const out = Array.isArray(r.output) && typeof r.output[0] === 'string' ? r.output[0] : undefined;
      return { status: r.status as RunwayStatus, ...(out !== undefined ? { output: out } : {}) };
    },
  };
}
