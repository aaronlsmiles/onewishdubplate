// The only module that reads the Worker's bindings (cloudflare:workers exists only in workerd). The middleware imports
// it; unit tests never do: they hand gate() their own env.
import { env } from 'cloudflare:workers';
import type { RoomEnv } from './gate';

export const roomEnv = env as unknown as RoomEnv;
