# Cold pickup log

A test of this pack: a newcomer (here a fresh AI agent; see below) who has never seen the project gets only `docs/handover/` and a fresh clone with no history, and is timed while they set it up, run the replay page locally, run the tests and make one change from the checklist. Every stall is logged with its time, the pack is fixed, and a new newcomer starts again, until no blocking stall is left.

**Who picked it up.** A fresh AI coding agent (Claude Sonnet 5.5, medium effort), chosen on purpose as a capable mid-level newcomer rather than the strongest model available. It had no conversation history, no access to the author, no paid keys, and nothing outside the clone and its own scratch folder. No person has run this pickup yet. A person would read more slowly; the pack's README estimates about one working day for a first full pass.

**The tasks, the same each round.**
1. Set up and run the unit tests, type check and lint as the pack says.
2. Run the replay page locally, prove it serves, and run its end-to-end tests.
3. Make checklist change G3: raise the room's default room-wide readings cap from 10 to 12, update what the pack says must change, and show the web unit tests pass.

**Stall levels.** BLOCKING: the newcomer could not have gone on without leaving the pack or guessing. MINOR: it slowed them, but the pack was enough.

## Round 1 (18 Dec 2026)

Time: 3 min 10 s by the clock of the session that sent it (18:25:49 to 18:28:59 GMT); the agent's own task times were 49, 48 and 75 seconds, and the files it changed carry timestamps inside its task 3 window. Package installs were quick and the Playwright browser was already installed. Result: all three tasks done by the pack's own routes; unit tests engine 576 passed and 1 skipped, web 948 passed; type check and lint clean; the replay page answered 200 on port 4322 and `/room` answered 401, as the checklist says; replay end-to-end 92 passed and 14 skipped, matching the pack; after G3, web 948 passed.

For G3 it changed the default in `web/src/lib/room/db.ts` and `web/wrangler.example.jsonc`, and moved four tests in `db.test.ts` and two assertions in `gen-wrangler.test.ts` to the new cap, each still testing the boundary (the thirteenth reading is refused; two visitors race for the twelfth). Nothing was skipped or deleted.

| # | Task | Time lost | What happened | Level | Fix to the pack |
|---|---|---|---|---|---|
| 1 | 3 | about 1 min | "never over-spends under a crowd of concurrent reservations" in `db.test.ts` still passed at a cap of 12, but with 5 visitors of 2 readings each it could no longer reach the room cap, so it had quietly stopped testing it. G3 did not warn of this; the newcomer spotted it and raised the visitors to 7. | MINOR | G3 now names that test and the rule (visitors × the per-visitor cap must exceed the room cap). |
| 2 | 3 | none | Two lines of the pack itself state the default caps in prose (DESIGN-INTENT.md section 7, checklist F10); G3 did not say to update them. | MINOR | G3 now names both. |
| 3 | 2 | none | One replay end-to-end test (`web/e2e/live.spec.ts`) needs the author's media host to be up. It was, and the test passed; the checklist did not say what to expect offline. | MINOR | C3 says that offline, that file's tests fail and no others. |

Blocking stalls: none. The fixes went in before round 2.

## Round 2 (18 Dec 2026)

A new fresh agent of the same kind, on a new clone holding the fixed pack. Time: 3 min 2 s (18:29:48 to 18:32:50 GMT); task times 46, 40 and 79 seconds, with file timestamps inside the task 3 window. Result: all three tasks done by the pack's own routes (checklist B, C and G3); the same counts as round 1 (engine 576 passed and 1 skipped, web 948 passed, replay end-to-end 92 passed and 14 skipped); `/` answered 200 and `/room` 401; after G3, web 948 passed. It made the same four test changes as round 1, each still testing the boundary at the new cap, raised the crowd test's visitors to 7, and updated the pack's own prose.

| # | Task | Time lost | What happened | Level | Fix to the pack |
|---|---|---|---|---|---|
| 1 | 3 | about 1 min | The configuration table in ARCHITECTURE.md section 6 also states the default caps; G3 named only two of the three places, so it found the third by searching. | MINOR | G3 names all three. |
| 2 | 3 | none | Two tests in `db.test.ts` start "never over-spends under a crowd"; G3 named the affected one by that shared prefix. The newcomer read both and changed the right one. | MINOR | G3 gives the full name and says which. |
| 3 | 2 | about 10 s | No way to stop the preview server was given; npm left child processes, and it found the listener on port 4322 itself. | MINOR | C1 says how to stop it. |
| 4 | 3 | none | Unsure whether to touch `STATUS.md` (which says "10 in all") or the `'10'` in `web/tools/check-stage.test.ts`. It left both, correctly. | MINOR | G3 says to leave both, and why. |

Blocking stalls: none, so the pickup stops here. Its points cost about a minute and were fixed after the round.

## Summary

| Round | Agent's time | Blocking | Minor | Tasks done |
|---|---|---|---|---|
| 1 | 3 min 10 s | 0 | 3 | 3 of 3 |
| 2 | 3 min 2 s | 0 | 4 | 3 of 3 |

An agent's minutes are not a person's: these times show the pack is complete enough to follow without help, not how long a developer would take. Neither round ran the live wish path or deployed the room: those need paid keys and accounts, and were documented, not tested. An outside developer's pickup, if one runs, is logged here as "outside pickup".
