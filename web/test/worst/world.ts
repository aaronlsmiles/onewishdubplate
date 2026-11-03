/**
 * The worst-case world: the real export with the realistic worst values pushed through the same boundary the page reads
 * (`src/data/world.json`), for the break-ui harness. It is never in the production build: astro.config.mjs aliases the
 * world to `./world-json.ts` only when OWD_WORST=1 (`npm run dev:worst`, `npm run e2e:worst`).
 *
 * Every value is schema-backed or plausible (the wishes it adds are named by role in WORST; their ids follow the real
 * world's, as the engine numbers them, so a wish promoted into the real world never collides with one of them):
 * - wish text: up to WISH_MAX_CHARS (500), the form's cap; a visitor's run-on wish runs close to it (n001, last, longFork);
 * - price, reading and reasoning text: unbounded in the schema, so an arbiter's long answer (n002, clock);
 * - "taken from" words that are not in the wish (clock), and a one-word wish (stay);
 * - ten standing prices on one branch (the trunk at last) and two more forks than the real world has (at stay and clock);
 * - credits: unbounded; a clip regenerated 47 times with no logged reason carries 1,180,000 (signal, billed);
 * - a task id that was never recorded (last, wished: an empty string passes the schema). A missing seed cannot reach the
 *   page: the schema refuses it, and test/worst.test.ts holds that.
 * New wishes reuse n010's clips, so provenance finds their sha256 in MEDIA.md's rows; their thumbnails and posters do not
 * exist, which is a worst case of its own (a frame with no picture).
 */
import { World, WISH_MAX_CHARS } from '@owd/engine/schema';
import type { Branch, Node } from '@owd/engine/schema';
import { worstIdsAfter, type WorstIds } from './ids';
// `?raw`: the real file, read past the OWD_WORST alias (which matches the plain `.json` specifier only).
import raw from '../../src/data/world.json?raw';

const ZERO = { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 };

export const LONG_WISH =
  'Let the night train that used to stop here every evening come back exactly as it was, with the same driver waving from the cab, the same green lamps along the platform, the same smell of rain on hot iron, and let it stop long enough for everyone who ever waited on this platform to climb aboard, even the ones who gave up waiting years ago and went home, and let nobody have to buy a ticket or explain where they are going or why they stayed away so long.';
export const LONG_PRICE =
  'The train comes back, but it never leaves again: it stands at the platform with its doors open and its engine running, and every later wish has to be granted around it. Its lamps burn the platform lights out one by one, its exhaust settles over the yard as a grey film on every rail and sleeper, and the people who climbed aboard stay in the carriages, so the yard fills slowly with their luggage, their coats and their waiting. Nothing on this line runs on time again, and the timetable boards along the platform show only this one train, forever due, never departing.';
const LONG_READING =
  'The wish asks for the return of a train in every particular, and for free passage for everyone who ever waited, so it is read as broadly as its words allow. Paid by and term are blank, so they read as nearest and forever. The nearest thing the wish holds is the platform itself, and forever means the charge stands and is billed again at every later wish on this branch, under reading B, until a fork contradicts it.';

const clone = <T>(x: T): T => structuredClone(x);

export function worstWorld(): World {
  return build();
}

/** The ids worstWorld() gives its own wishes and forks. */
export function worstIds(): WorstIds {
  return worstIdsAfter(World.parse(JSON.parse(raw)));
}

function build(): World {
  const w = World.parse(JSON.parse(raw));
  const ids = worstIdsAfter(w);
  const byId = (id: string) => w.nodes.find((n) => n.id === id)!;
  const template = byId('n010');

  const make = (id: string, branch: string, parent: string, wish: string, contradicts: string | null = null): Node => {
    const n = clone(template);
    n.id = id;
    n.branch = branch;
    n.parent = parent;
    n.order = Math.max(...w.nodes.map((x) => x.order)) + 1;
    n.wish = { text: wish, paid_by: null, term: null };
    n.arbiter.verdict = contradicts ? 'fork' : 'accrete';
    n.arbiter.contradicts = contradicts;
    n.arbiter.debt = { kind: 'standing' };
    n.arbiter.price.text = `The yard pays for ${wish.toLowerCase().replace(/\.$/, '')}: the nearest rails carry it at every later wish.`;
    n.arbiter.price.taken_from = wish.split(' ').slice(0, 2).join(' ');
    w.nodes.push(n);
    return n;
  };
  const fork = (id: string, at: string, first: string): void => {
    w.branches.push({ id, name: `fork at ${first}`, from_node: at, inherited: ZERO } satisfies Branch);
  };

  // The worst text on the wishes the page opens near.
  byId('n001').wish.text = LONG_WISH.slice(0, WISH_MAX_CHARS);
  byId('n002').arbiter.price.text = LONG_PRICE;
  byId('n002').arbiter.reasoning = `${LONG_READING} ${LONG_READING}`;

  make(ids.stay, 'trunk', 'n010', 'Stay.');
  fork(ids.forkAtStay, ids.stay, ids.birds);
  make(ids.birds, ids.forkAtStay, ids.stay, 'Let the birds go quiet again.', 'n005');
  const clock = make(ids.clock, 'trunk', ids.stay, 'Make the platform clock run backwards.');
  clock.arbiter.reading = LONG_READING;
  clock.arbiter.price.text = LONG_PRICE;
  clock.arbiter.price.taken_from = 'the hands of the station clock'; // not in the wish: the reading says so instead of marking it
  fork(ids.forkAtClock, ids.clock, ids.longFork);
  make(ids.longFork, ids.forkAtClock, ids.clock, LONG_WISH.slice(0, 480), 'n007');
  const signal = make(ids.signal, 'trunk', ids.clock, 'Let the signal box light up green for every train.');
  signal.lanes.billed.final!.credits = 1_180_000;
  signal.lanes.billed.final!.regen = 47;
  const last = make(ids.last, 'trunk', ids.signal, LONG_WISH.slice(0, 440));
  last.lanes.wished.final!.task_id = '';
  return World.parse(w);
}
