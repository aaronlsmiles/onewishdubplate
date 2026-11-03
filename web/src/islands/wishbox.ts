// The wishbox with script: ask for a reading, take it or leave it, watch the two drafts render, then open them. Every step is also a plain
// form post to /room (no script needed); this does the same through /api without leaving the page, until the drafts are done, when the page
// reloads onto the new wish (the tab is drawn on the server, so the lane needs the reload to gain its tile).
//
// One live region (the wishbox's [data-status]) speaks, and only for a change of state: a reading arrived, it was taken, left or refused, the
// drafts finished. Polling, typing and the lanes' own progress never speak.
import { wishes } from '../lib/format';
import { MESSAGES } from '../lib/room/messages';
import { afterPoll, errorLine, leftFrom, nextDelay, plainDraft, READING_TIMEOUT_MS, readingStands, roomSpent, STOPPED_LINE, voice } from '../lib/wishbox';
import type { Lanes } from '../lib/wishbox';

type State = 'idle' | 'asking' | 'read' | 'taking' | 'rendering';
type Json = Record<string, unknown>;
interface Reply { ok: boolean; status: number; body: Json | null }

const root = document.querySelector<HTMLElement>('[data-wishbox]');
if (root) {
  const q = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const status = q('[data-status]');
  const leftLine = q('[data-left-line]');
  const roomNote = q('[data-room-note]');
  const readForm = q<HTMLFormElement>('[data-form="reading"]');
  const submit = q<HTMLButtonElement>('[data-submit]');
  const wait = q('[data-wait]');
  const textEl = q<HTMLTextAreaElement>('#wb-text');
  const paidEl = q<HTMLInputElement>('#wb-paid');
  const termEl = q<HTMLInputElement>('#wb-term');
  const readBlock = q('[data-block="reading"]');
  const progress = q('[data-block="progress"]');
  const takeActions = q('[data-take-actions]');
  const takeForm = q<HTMLFormElement>('[data-form="take"]');
  const leaveForm = q<HTMLFormElement>('[data-form="leave"]');
  const takeLine = q('[data-take]');
  const refresh = q('[data-refresh]').parentElement!;
  const open = root.dataset.open === '1';
  const perDay = Number(root.dataset.perDay);
  let left = Number(root.dataset.left);
  let state = root.dataset.state as State;
  let id = root.dataset.id ?? '';
  let busy = false;
  let timer = 0;
  // The room's own day is spent (room_day): the form stays shut until the page is loaded again. The visitor's count is theirs and does not change.
  let roomShut = false;

  // With script the page follows the drafts itself; the refresh link is only for the page without it.
  refresh.hidden = true;

  /** The one voice. The region is cleared and the new text set a frame later, so a line said twice is heard twice. */
  const say = voice(status, (run) => requestAnimationFrame(run));
  document.addEventListener('owd:say', (e) => say((e as CustomEvent<{ text: string }>).detail.text));

  function setLeft(n: unknown) {
    if (typeof n !== 'number') return;
    left = n;
    root!.dataset.left = String(n);
    leftLine.textContent = open ? `${n} of ${perDay} ${wishes(perDay)} left today` : 'The room is closed for now.';
  }
  const usable = () => open && left > 0 && !roomShut;
  /** The room has heard all it can today: the form shuts, and the room's line (not the visitor's count) is shown beside it. */
  function shutForRoom() {
    roomShut = true;
    roomNote.textContent = MESSAGES.room_day;
    roomNote.hidden = false;
    fieldsEnabled(false);
  }
  function fieldsEnabled(on: boolean) {
    for (const el of [textEl, paidEl, termEl, submit]) el.disabled = !on;
  }

  function set(next: State) {
    state = next;
    root!.dataset.state = next;
    readForm.hidden = !(next === 'idle' || next === 'asking');
    readBlock.hidden = !(next === 'read' || next === 'taking' || next === 'rendering');
    takeActions.hidden = next !== 'read' && next !== 'taking';
    progress.hidden = next !== 'rendering';
    for (const b of [...takeForm.querySelectorAll('button'), ...leaveForm.querySelectorAll('button')]) b.disabled = next === 'taking';
    wait.hidden = next !== 'asking';
    fieldsEnabled(next === 'idle' && usable());
    if (next === 'asking') for (const el of [textEl, paidEl, termEl, submit]) el.disabled = true;
  }

  async function call(path: string, body: unknown, timeout = 60_000): Promise<Reply> {
    try {
      const res = await fetch(path, {
        method: body === null ? 'GET' : 'POST',
        credentials: 'same-origin',
        ...(body === null ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeout),
      });
      let parsed: Json | null = null;
      try { parsed = await res.json(); } catch { /* a bare 401 or 403 from the gate, or a login page */ }
      return { ok: res.ok && parsed?.ok === true, status: res.status, body: parsed };
    } catch {
      return { ok: false, status: 0, body: null };
    }
  }

  function showReading(b: Json) {
    id = String(b.id);
    q('[data-reading-text]').textContent = String(b.reading);
    q('[data-reading-paid]').textContent = String(b.paid_by);
    q('[data-reading-term]').textContent = String(b.term);
    for (const f of root!.querySelectorAll<HTMLInputElement>('[data-id-field]')) f.value = id;
    takeLine.classList.remove('is-set', 'is-taking');
  }
  const focusHeading = (which: 'reading' | 'progress') => q<HTMLElement>(`[data-focus="${which}"]`).focus();

  function lanesText(lanes: Lanes | undefined) {
    for (const lane of ['wished', 'billed'] as const) q(`[data-draft="${lane}"]`).textContent = plainDraft(lanes?.[lane]?.status ?? null);
  }

  // ---- asking ----
  readForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || state !== 'idle' || !usable()) return;
    if (textEl.value.trim() === '') {
      say('Write a wish of 1 to 400 characters.');
      textEl.focus();
      return;
    }
    busy = true;
    set('asking');
    say('The witness is reading your wish…');
    const r = await call('/api/reading', { text: textEl.value, paid_by: paidEl.value, term: termEl.value }, READING_TIMEOUT_MS);
    busy = false;
    setLeft(leftFrom(r.body));
    if (roomSpent(r.body)) shutForRoom();
    if (r.ok) {
      showReading(r.body!);
      set('read');
      say('The witness has read your wish. Take it or leave it.');
      focusHeading('reading');
      return;
    }
    set('idle');
    say(errorLine(r.status, r.body));
  });

  // ---- taking ----
  takeForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || state !== 'read') return;
    busy = true;
    set('taking');
    say('Taking your wish…');
    const r = await call('/api/take', { id });
    busy = false;
    if (r.ok) {
      // The one gold animation: the line under the reading fills once from the left.
      void takeLine.getBoundingClientRect();
      takeLine.classList.add('is-taking');
      lanesText(r.body!.lanes as Lanes);
      set('rendering');
      say('Taken. Your two drafts are rendering.');
      focusHeading('progress');
      follow(r.body!.status === 'done' ? 0 : 3000);
      return;
    }
    setLeft(leftFrom(r.body));
    if (r.body?.error === 'taken') {
      location.reload(); // it went through while the answer was lost: let the page show where it stands
      return;
    }
    say(errorLine(r.status, r.body));
    // A server that could not be reached, or failed, leaves the reading standing; any other refusal ends it.
    if (readingStands(r.status)) set('read');
    else set('idle');
  });

  // ---- leaving ----
  leaveForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy || state !== 'read') return;
    busy = true;
    set('taking');
    const r = await call('/api/leave', { id });
    busy = false;
    setLeft(leftFrom(r.body));
    if (r.ok) {
      set('idle');
      say('Left. That reading still counts as one of today’s wishes.');
      textEl.focus();
      return;
    }
    say(errorLine(r.status, r.body));
    set(readingStands(r.status) ? 'read' : 'idle');
  });

  // ---- the drafts ----
  /** Polls the task from `first` ms, backing off, until both drafts are in a final state. */
  function follow(first: number) {
    window.clearTimeout(timer);
    let tries = 0;
    const step = async () => {
      const r = await call(`/api/task/${id}`, null);
      if (r.ok) {
        lanesText(r.body!.lanes as Lanes);
        const next = afterPoll(r.body!.status);
        if (next === 'open') return finish(r.body!.lanes as Lanes);
        if (next === 'stop') return say(STOPPED_LINE);
        tries++;
        timer = window.setTimeout(step, nextDelay(Number(r.body!.retry_ms) || 3000, tries));
        return;
      }
      if (r.status === 401 || r.status === 403 || r.status === 404) {
        say(errorLine(r.status, r.body));
        return;
      }
      tries++;
      timer = window.setTimeout(step, nextDelay(3000, tries));
    };
    timer = window.setTimeout(step, first);
  }

  function finish(lanes: Lanes) {
    const failed = (['wished', 'billed'] as const).filter((l) => lanes[l]?.status === 'failed');
    say(failed.length === 0 ? 'Your drafts are ready. Opening them in the player.' : failed.length === 1 ? 'One of your drafts did not render. Its credits still count. Opening what there is.' : 'Neither draft rendered. Their credits still count. Opening your wish.');
    const to = new URL(location.href);
    to.searchParams.set('w', id);
    to.hash = 'drafts';
    // A moment for the line to finish and the message to be heard, then the page reloads onto the new tile with the drafts in the player.
    window.setTimeout(() => location.assign(to), 900);
  }

  // ---- start ----
  set(state);
  if (state === 'rendering') follow(0);
  if (location.hash === '#drafts') document.getElementById('drafts')?.focus();
}
