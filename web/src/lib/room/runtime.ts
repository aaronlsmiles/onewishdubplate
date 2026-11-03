// The only module that reads the Worker's bindings (cloudflare:workers exists only in workerd). The middleware imports
// it; unit tests never do: they hand gate() their own env.
import { env } from 'cloudflare:workers';
import { dbFrom } from './db';
import type { D1Like } from './d1';
import type { RoomEnv } from './gate';

export const roomEnv = env as unknown as RoomEnv;

/** The room's D1, or a throw naming the missing binding (never a value). */
export const roomDb = (): D1Like => dbFrom(roomEnv);
