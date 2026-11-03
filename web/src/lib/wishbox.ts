// The wishbox's small pure parts, kept apart from the island so they can be tested.

/** No client timeout under three minutes: the witness can think for a long while, and a dropped request would still count the reading. */
export const READING_TIMEOUT_MS = 300_000;

export type DraftStatus = 'pending' | 'running' | 'succeeded' | 'failed' | null;
export type Lanes = Record<'wished' | 'billed', { status: DraftStatus; url?: string } | undefined>;

/** A draft's progress in plain words. */
export function plainDraft(s: DraftStatus): string {
  return s === 'succeeded' ? 'ready' : s === 'failed' ? 'did not render' : s === 'running' ? 'rendering' : 'waiting to start';
}

/** The line for a refusal: the server's own message when it sent one, else a plain line for the bare answers the gate gives (401, 403, 503) or a lost connection. */
export function errorLine(status: number, body: { message?: unknown } | null): string {
  if (typeof body?.message === 'string' && body.message !== '') return body.message;
  if (status === 401) return 'Your sign-in has run out. Reload the page to sign in again.';
  if (status === 403) return 'The room refused that request. Reload the page and try again.';
  if (status === 503) return 'The room is unavailable just now. Try again in a minute.';
  if (status === 0) return 'The room could not be reached. Check your connection and try again.';
  return 'Something went wrong. Reload the page and try again.';
}

/** Whether a refused take or leave leaves the reading standing, so the visitor may try again: a server that could not be reached (0) or
 *  failed (5xx). Any other refusal ends the reading, and a 4xx never offers the take a second time. */
export function readingStands(status: number): boolean {
  return status === 0 || status >= 500;
}

/** Polling backs off by 40% a try from the server's own gap, to at most 10 s. */
export function nextDelay(base: number, tries: number): number {
  return Math.min(10_000, Math.round(base * 1.4 ** Math.max(0, tries - 1)));
}

/** What a poll of the drafts answers the island: open them (done, or promoted since), keep polling (still taken or
 *  rendering), or stop (any other status is final: the wish failed, was left or was taken down), so no answer keeps
 *  the island polling for ever. */
export function afterPoll(status: unknown): 'open' | 'poll' | 'stop' {
  if (status === 'done' || status === 'promoted') return 'open';
  if (status === 'rendering' || status === 'taken') return 'poll';
  return 'stop';
}
export const STOPPED_LINE = 'Your wish’s drafts have stopped. Reload the page to see where it stands.';

/**
 * The live region's voice. A screen reader hears a change of text, so the same line said twice would be silent the second time: the region is
 * cleared, and the new text is set a frame later (`frame` runs it). A newer line replaces one still waiting for its frame.
 */
export function voice(region: { textContent: string | null }, frame: (run: () => void) => unknown): (text: string) => void {
  let latest = 0;
  return (text) => {
    const mine = ++latest;
    region.textContent = '';
    frame(() => {
      if (mine === latest) region.textContent = text;
    });
  };
}

/** How many wishes a visitor has left, from an answer's body: the server's own count, or undefined when the answer says nothing of it. A refusal that is the
 *  room's (room_day) says nothing of the visitor's own count, so it leaves it alone; see roomSpent. */
export function leftFrom(body: { left?: unknown } | null): number | undefined {
  return typeof body?.left === 'number' ? body.left : undefined;
}

/** Whether an answer says the room itself has heard all it can today (room_day): the form shuts for the day, and the visitor's own count stays what it was. */
export function roomSpent(body: { error?: unknown } | null): boolean {
  return body?.error === 'room_day';
}
