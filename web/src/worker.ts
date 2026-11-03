// The Worker's entry: the Cloudflare adapter's own fetch handler, unchanged, plus a cron that runs the room pass
// (src/lib/room/wish.ts roomPass), so drafts finish and stuck takes are swept even when nobody loads the page.
import { handle } from '@astrojs/cloudflare/handler';
import { liveDeps } from './lib/room/live';
import { roomPass } from './lib/room/wish';

/** The slice of the scheduled event's context the cron uses. */
interface ScheduledCtx { waitUntil(p: Promise<unknown>): void }

export default {
  fetch: handle,
  scheduled(_controller: unknown, _env: unknown, ctx: ScheduledCtx): void {
    ctx.waitUntil(roomPass(liveDeps()).catch((err: unknown) => console.warn('room cron', (err as Error | undefined)?.name ?? '')));
  },
};
