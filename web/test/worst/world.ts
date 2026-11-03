/**
 * The worst-case world: the real export with the realistic worst values pushed through the same boundary the page reads
 * (`src/data/world.json`), for the break-ui harness. It is never in the production build: astro.config.mjs aliases the
 * world to `./world-json.ts` only when OWD_WORST=1 (`npm run dev:worst`, `npm run e2e:worst`).
 *
 * Every value is schema-backed or plausible:
 * - wish text: up to WISH_MAX_CHARS (500), the form's cap; a visitor's run-on wish runs close to it (n001, n014, n016);
 * - price, reading and reasoning text: unbounded in the schema, so an arbiter's long answer (n002, n012);
 * - "taken from" words that are not in the wish (n012), and a one-word wish (n011);
 * - ten standing prices on one branch (the trunk at n014) and five forks (b1-b5; b4 and b5 open at n011 and n012);
 * - credits: unbounded; a clip regenerated 47 times with no logged reason carries 1,180,000 (n013, billed);
 * - a task id that was never recorded (n014, wished: an empty string passes the schema). A missing seed cannot reach the
 *   page: the schema refuses it, and test/worst.test.ts holds that.
 * New wishes reuse n010's clips, so provenance finds their sha256 in MEDIA.md's rows; their thumbnails and posters do not
 * exist, which is a worst case of its own (a frame with no picture).
 */
import { World, WISH_MAX_CHARS } from '@owd/engine/schema';
import type { Branch, Node } from '@owd/engine/schema';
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
  const w = World.parse(JSON.parse(raw));
  const byId = (id: string) => w.nodes.find((n) => n.id === id)!;
  const template = byId('n010');

  const make = (id: string, branch: string, parent: string, order: number, wish: string, contradicts: string | null = null): Node => {
    const n = clone(template);
    n.id = id;
    n.branch = branch;
    n.parent = parent;
    n.order = order;
    n.wish = { text: wish, paid_by: null, term: null };
    n.arbiter.verdict = contradicts ? 'fork' : 'accrete';
    n.arbiter.contradicts = contradicts;
    n.arbiter.debt = { kind: 'standing' };
    n.arbiter.price.text = `The yard pays for ${wish.toLowerCase().replace(/\.$/, '')}: the nearest rails carry it at every later wish.`;
    n.arbiter.price.taken_from = wish.split(' ').slice(0, 2).join(' ');
    return n;
  };

  // The worst text on the wishes the page opens near.
  byId('n001').wish.text = LONG_WISH.slice(0, WISH_MAX_CHARS);
  byId('n002').arbiter.price.text = LONG_PRICE;
  byId('n002').arbiter.reasoning = `${LONG_READING} ${LONG_READING}`;

  const n011 = make('n011', 'trunk', 'n010', 11, 'Stay.');
  const n015 = make('n015', 'b4', 'n011', 12, 'Let the birds go quiet again.', 'n005');
  const n012 = make('n012', 'trunk', 'n011', 13, 'Make the platform clock run backwards.');
  n012.arbiter.reading = LONG_READING;
  n012.arbiter.price.text = LONG_PRICE;
  n012.arbiter.price.taken_from = 'the hands of the station clock'; // not in the wish: the reading says so instead of marking it
  const n016 = make('n016', 'b5', 'n012', 14, LONG_WISH.slice(0, 480), 'n007');
  const n013 = make('n013', 'trunk', 'n012', 15, 'Let the signal box light up green for every train.');
  n013.lanes.billed.final!.credits = 1_180_000;
  n013.lanes.billed.final!.regen = 47;
  const n014 = make('n014', 'trunk', 'n013', 16, LONG_WISH.slice(0, 440));
  n014.lanes.wished.final!.task_id = '';

  w.nodes.push(n011, n015, n012, n016, n013, n014);
  const fork = (id: string, at: string, first: string): Branch => ({ id, name: `fork at ${first}`, from_node: at, inherited: ZERO });
  w.branches.push(fork('b4', 'n011', 'n015'), fork('b5', 'n012', 'n016'));
  return World.parse(w);
}
