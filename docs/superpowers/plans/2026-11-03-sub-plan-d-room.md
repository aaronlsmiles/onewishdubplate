# Sub-plan D: the room (Phase 6, 3 Nov 2026)

**Goal.** Invitees behind Cloudflare Access type a wish into the live world. The arbiter reads it back; they take it or leave it. Two Gen-4.5 drafts render, the price on the bill, and the room's ledger moves. Everything else on the page is the replay from sub-plan C.

**Settled by Aaron (hub `docs/p02-calls.md` call 73, with Gate W's call 25):**
- **One start frame.** Every visitor wish starts from n010's billed final frame. Earlier visitors' prices stand in the room's ledger and in the arbiter's text only.
- **Take only, no reword** (Gate W). A reading counts against the visitor's day whether or not they take it.
- **Drafts are Gen-4.5 probes:** 2 s wished, 3 s billed, 60 credits a wish (not Gen-4 Turbo).
- **Caps:**
  - readings: 2 per invitee a day, 10 a day in all;
  - credits: 500 a day (about 8 wishes) and 2,000 a month (about 33).
- **Forks.** A visitor wish that contradicts is recorded as a fork in its reading and on the ledger. The room keeps one visitors' lane, which carries on along the new branch.
- **Promotion.** `engine witness <visitor-node>` re-witnesses a chosen wish against its real start frame. It renders the wish at Gen-4.5 onto a named branch `room` from n010, chained frame to frame, on Aaron's go.
- **The upgrade, not built:** a chain per visitor, with the last frame cut in the visitor's own browser.
- **Opening.** The room opens to invitees after staging passes. Until Gate G the whole host stays behind Access, so the replay page is never public before clearance.

**Base.** The Astro app in `web/` (sub-plan C) and the engine's node-free cores:
- `arbiter.ts`, `apply.ts`, `ledger.ts`, `graph.ts`, `laws.ts`, `banned.ts`, `witness.ts`, `world-core.ts` and `schema.ts`;
- `chain.ts`'s `seedFor`, `secondsFor` and `RENDER_MODEL`;
- `runway.ts`'s request checks.

`frames.ts` and the `*-node.ts` files use Node and never enter the Worker. F5's room (`~/projects/studio/prototypes/studionephele.com/src/lib/room`, `tools/`) supplies the Access, D1 and deploy pieces. Read `~/projects/studio/docs/f5-cloudflare-setup.md` and `docs/f5-calls.md` for why each piece is shaped as it is.

**Run:** one task at a time with a commit each (subagent-driven). The model per task is given below. After D4, three Opus 5.5 · high reviewers read D1–D4 together:
- **spec**;
- **quality**;
- **security**: auth bypass, cost abuse, replay, a stale take, injection through the wish, and secrets reaching the bundle or the browser.

Then the fixes and a re-review. D5 comes after.

**Rules for every task:**
- `npm test`, `npm run check`, the root lint and `npm run build -w web` pass. The P02 scan exits 0: `OWD_BANNED_FILE=tools/p02-banned.txt tools/p02-scan.sh prototypes/onewishdubplate`, run from the studio root. Count its hits only; never print them, and never print the banned file.
- **No paid calls.** Anthropic and Runway are fakes in every test; nothing reaches a real key before D5.
- **No deploy, and no Cloudflare writes,** before D5.
- **Tests never use a real banned word.** Fixtures compile invented patterns (`\bforbiddenword\b`).
- **Secrets never enter the repo, the bundle, a log line or a response:** `ANTHROPIC_API_KEY`, `RUNWAYML_API_SECRET`, `OWD_EMAIL_SALT` and `OWD_BANNED`. The built Worker is grepped for each secret's name used as a value, and `tools/scan-identifiers.sh` runs on `web/dist`.

## Task D1: the room base, from F5 (Sonnet 5.5 · medium)

Files: `web/src/lib/room/`, `web/src/middleware.ts`, `web/tools/`, their tests.

**Copy from F5:**
- from `src/lib/room/`: `access.ts`, `keys.ts`, `origin.ts`, `headers.ts`, `d1.ts`, `runtime.ts`, `middleware.ts` and `testing/fake-d1.ts`;
- from `tools/`: `gen-wrangler.ts`, `cf-api.ts`, `check-stage.ts`, `mask-ids.ts`, `is-main.ts`, `fake-cf.ts`, `d1-migrate.sh`, `d1-ids.sh`, `deploy-staging.sh`, `deploy-production.sh` and `verify-live.sh`;
- each file's tests.

**Rename** `SN_` to `OWD_` and `PUBLIC_SN_STAGE` to `PUBLIC_OWD_STAGE`. The hosts are `onewishdubplate.studionephele.com` and `staging-onewishdubplate.studionephele.com`.

**Leave out** what is F5's own: invites, the statement, watermarks, docs, `accept`. P02's gate is simpler: an Access JWT, verified with jose against the team's certs, gives the email.
- The email becomes `email_hash = HMAC-SHA256(OWD_EMAIL_SALT, lowercased email)`, as hex. The email itself is never stored or logged.
- Routes: `/room` (page) and `/api/*` (JSON). Anything else passes through.
- No JWT, or a bad one, gets 401 on `/api/*` and a plain "This room is for invitees" page on `/room`.
- Every `/api/*` POST must also pass `sameOrigin`.
- The room routes are server-rendered (`prerender = false`); the replay at `/` stays prerendered.

The local JWKS branch exists only when `PUBLIC_OWD_STAGE=local`, and `check-stage.ts` proves it folded away in staging and production builds (F5 call 52).

**Tests:**
- F5's, renamed and passing;
- a forged token, an expired token and a wrong audience each give 401;
- no Origin on a POST gives 403;
- the hash is stable and differs with the salt.

## Task D2: D1 and `db.ts` (Sonnet 5.5 · high)

Files: `web/migrations/0001_room.sql`, `web/src/lib/room/db.ts`, tests on `fake-d1`.

**Tables,** with `typeof` CHECKs as F5 writes them:
- **`visitor_nodes`** has these columns:
  - `id` (`v001`…);
  - `seq` (unique, gapless);
  - `email_hash`, `created_ms`;
  - `status`: `read`, `taken`, `left`, `rendering`, `done`, `failed` or `promoted`;
  - `lane_head_seq`: the lane's last taken seq when the reading was made;
  - `wish_json`, `arbiter_json`, `witnessed_at`, `branch`;
  - per lane: `task_id`, `status`, `clip_key` and `credits`;
  - `claude_in`, `claude_out` (tokens);
  - `last_polled_ms`.
- **`quota_day`:** (email_hash, day), readings.
- **`quota_global`:** (day), readings and credits.
- **`quota_month`:** (month), credits.

**`db.ts`:**
- `reserveReading(hash, day)`: one batch that refuses past 2 for that visitor or 10 in all, and changes nothing when it refuses.
- `refundReading`.
- `reserveCredits(day, month, 60)`: refuses past 500 a day or 2,000 a month. Use conditional `UPDATE … WHERE credits + ? <= cap RETURNING`, so two takes at once can't both pass.
- `refundCredits(lane)`.
- Row reads and writes, and `takenRows()` in seq order.

Caps come from vars (`OWD_CAP_READINGS_VISITOR`, `_ALL`, `OWD_CAP_CREDITS_DAY`, `_MONTH`), so staging can set them to 1. Days and months are UTC.

**Tests:**
- every cap at its edge;
- two concurrent reservations at the last slot, of which exactly one wins;
- refunds;
- `seq` gapless under concurrent writes.

## Task D3: the Worker's wish path (Opus 5.5 · high)

Files: `web/src/lib/room/world.ts`, `web/src/lib/room/arbiter.ts`, `web/src/lib/room/runway.ts`, `web/src/pages/api/reading.ts`, `take.ts`, `task/[id].ts`, `room.ts`, tests.

**`world.ts` (pure).**
- The room's world is the canonical `src/data/world.json` plus every taken visitor row, replayed through `apply()` with `source: "visitor"`. The first row goes on the trunk at n010; each later one goes on the lane's head.
- A contradiction forks as `apply()` does, and the lane follows the new branch.
- Visitor nodes keep their `v` ids. If `apply()` cannot take an id, add an optional `id` to `ApplyInput` in the engine, tested, and say so.
- Exports `laneBranch()`, `standingGrants()` and `ledger()` for the lane.
- Tests: replaying is deterministic; a contradiction forks and the lane follows; the ledger equals the engine's on the same nodes.

**The start frame.** n010's billed final last frame as a 1280×720 JPEG, uploaded with `tools/media.py` to R2 at `onewishdubplate/v1/frames/n010-billed-last.jpg` and given a row in MEDIA.md with its sha256.
- The Worker reads it through the R2 binding: base64 for Claude, a data URI for Runway. Cache it in the isolate.
- In D3 the upload is planned, not run (it is a write). D5 runs it.

**`POST /api/reading`** `{text, paid_by?, term?}`:
1. Checks:
   - `text` is 1–400 characters after trimming; the other two fields are each 0–120;
   - `OWD_ROOM_OPEN` must be `"1"`, otherwise 503 "The room is closed for now.";
   - a banned hit (`wishIsBanned`, with the list compiled from the `OWD_BANNED` secret) gets 422 "That wish can't be made here.", never echoing the word, and no reading is reserved.
2. `reserveReading`. A refusal gets 429 "You have made today's two wishes. Come back tomorrow." (or the room-wide line).
3. The arbiter call: the engine's `buildParams` with the bundled `laws.md` (`?raw`), the frame image, and the lane's standing grants and totals. It goes through the engine's re-call-on-violation loop with the compiled list.
   - `ArbiterDeclined` and `ArbiterInvalid` each get a plain message, and the reading stays spent.
   - A network failure refunds the reading.
4. The row is stored as `read` with `lane_head_seq`.
5. The response carries `{id, reading, paid_by, term, verdict, forks_from?}`, with no prompts.

**`POST /api/take`** `{id}`:
1. The row must belong to this visitor and be in `read`.
2. If the lane has moved since the reading (`lane_head_seq` is stale), the answer is 409: "Another visitor's wish landed first, so this reading no longer fits the world. It doesn't count against your day." The row goes to `left`, and the reading is refunded.
3. `reserveCredits(60)`. A refusal gets 429 "The room has spent today's budget. Come back tomorrow."
4. Stamp `witnessed_at`, then make two Runway `image_to_video` creates:
   - `gen4.5`, the frame's data URI, the arbiter's two prompts;
   - 2 s wished and 3 s billed;
   - `seedFor(id, 0)`, ratio `1280:720`.

   If a create fails, refund that lane's credits and mark the lane `failed`. Never resubmit.
5. The row goes to `rendering`.

The Worker calls Runway with `fetch`, against the API version the engine pins, and runs the bodies through the engine's request checks.

**`GET /api/task/:id`:**
- The visitor's own row only, polled at most once every 3 s per row (`last_polled_ms`).
- For each lane, `tasks.retrieve`. On SUCCEEDED, stream the output into the R2 binding at `onewishdubplate/room/<id>-<lane>.mp4`, using a `FixedLengthStream` when the length is known, and record `clip_key`.
- When both lanes are done, the row goes to `done`. A FAILED lane is marked and never resubmitted.
- The response carries the lanes' status and public URLs (`https://media.studionephele.com/onewishdubplate/room/…`).

**`GET /api/room`:** the lane for the page: rows in `done` or `promoted`, each with wish, reading, fields, verdict, clip URLs and "a visitor"; the lane's ledger; and today's remaining readings for this visitor.

**Kill switch.** `OWD_ROOM_OPEN` is a var. Setting it to `0` and redeploying closes the room without touching anything else.

**Fact to check first** (context7 or Cloudflare's docs; record the answer in LOG.md): how long a Worker may wait on an upstream `fetch` while the client stays connected. The arbiter can think for tens of seconds.
- If there is a limit under about 120 s, `/api/reading` returns 202 and the page polls, the call moving into a Durable Object or a Queue.
- Say which one and why before building it.

**Tests (all fakes):**
- the happy path from reading to take to two tasks to SUCCEEDED, ending with clips in fake R2 and the ledger moved;
- every refusal path and its message;
- a banned wish makes no Claude call and spends no reading;
- a stale take gets 409 and a refund;
- a create failure refunds;
- a second take of the same row is refused;
- another visitor's row gets 404;
- no prompt and no secret appears in any response body.

## Task D4: the room page and `engine witness` (Sonnet 5.5 · high)

Files: `web/src/pages/room.astro`, `web/src/islands/wishbox.ts`, `web/src/components/Wishbox.astro`, the tab's visitors' lane, `engine/src/cli.ts`, tests.

**The page.** `/room` is the replay with the wishbox above the tab. The page is server-rendered with `/api/room`'s data, so it works without script.

**The wishbox:**
- **Fields.** The wish (required), "Who pays" and "For how long" (optional, as the CLI has them).
- **Consent line** above the button: "Your wish and its reading appear on this page as 'a visitor'. Your email is never shown or kept."
- **What it shows:**
  - "1 of 2 wishes left today";
  - the reading and its two fields;
  - **Take it** and **Leave it**;
  - then progress while the two drafts render (about a minute or two), polling `/api/task` with backoff;
  - then the two clips in the player.
- **Motion and gold.** The wish taking is the one animation that earns gold (DESIGN.md's gold list gains it): a single 640 ms fill. Reduced motion just fills.
- **Errors.** Every refusal shows the server's plain line.
- Without script, the form posts and the page re-renders.

**The visitors' lane.**
- It is drawn beneath the canonical graph, from n010.
- Each visitor node is an ink tile with its number (`v1`), not a thumbnail. Its first frame is n010's, so a thumbnail would repeat the same picture.
- The lane's forks and stopped ticks follow sub-plan C's rules. Selecting a tile plays its two drafts. Its poster is n010's still (both drafts start from it).

**`engine witness <visitor-node> [--world PATH] --yes --max-credits N`:**
1. Pulls the row through `cf-api.ts` (a D1 query by the API).
2. Creates the canonical branch `room` from n010 on first use: a named branch with no contradiction. Add `engine branch new <id> --name <name> --from <node>` if the CLI lacks it.
3. Re-asks the arbiter with the visitor's words at the branch head, against that head's real billed frame (B3). Readback, take only.
4. Renders finals (120 credits) through the engine's spend gate.
5. Marks the row `promoted` via the API, then exports.

Aaron redeploys. The node's `source` is `visitor`, and its email hash is kept out of `world.json`'s export (check the export).

**Tests:**
- the wishbox's states with a fake API;
- the no-script form path;
- the lane's layout with 0, 1, 3 and 12 visitor nodes, and with a fork;
- `engine witness` against `fake-cf` and the fake clients;
- Playwright on `/room`, with a local Access token (`PUBLIC_OWD_STAGE=local`), at 1440 and 390 px, light and dark, console clean.

## Task D5: Gate A and staging (Sonnet 5.5 · high; stops for Aaron)

1. **Gate A, Aaron.** He creates the Access app, the whole host first (call 73):
   - `onewishdubplate.studionephele.com` and `staging-onewishdubplate.studionephele.com`;
   - the policy "Room invitees", reusing F5's invitee group or a new one: his choice;
   - both AUDs stored in 1Password with `op-new.sh`, the vault named in TOOLING.md.

   Claude never holds that permission.
2. **Claude: the setup.**
   - Creates the D1 databases (staging, production) and migrates them.
   - Puts the secrets with `op run --env-file=… -- wrangler secret put`. `OWD_BANNED` is piped from `tools/p02-banned.txt` and `OWD_EMAIL_SALT` comes from `openssl rand -hex 32`; neither is ever echoed.
   - Uploads the start frame and adds the custom domains.
   - Deploys to staging with every cap at 1.
3. **Verification.** `verify-live.sh` runs the forged-token probes, which must all end at the login. `curl -sIL` on `/` gives the Access login (the whole host is gated).
4. **One real wish end to end on staging,** by Aaron as the invitee: 60 credits and one Claude call, on his go.
5. **Production.** It needs Aaron's go on the invitee list. Deploy with the real caps (`GO_LIVE=yes`), with the room open behind Access, and make the same probes.
6. **Records.** STATUS, LOG and call notes.

## Out of scope

- Option C (a chain per visitor).
- Narrowing Access to `/room*` and `/api/*`, and taking off `noindex`: both are Gate G.
- Phase 7's design pass, including the 75 px gap at 1440, which gets the price in words, and break-ui on the room.
- The film and the essay.

## Notes from D1 (3 Nov, `04d3ea7`)

For the later tasks:
- **The gate's output.** `locals.room` is `{ emailHash }` (`Viewer` in `gate.ts`). `RoomEnv` has no `DB` yet; D2 adds it and the D1 accessor in `runtime.ts`. Migrations go in `web/migrations/`; `fake-d1` applies every `.sql` there in order.
- **Secrets are read at run time only,** from the Worker's env (the bindings), never through `import.meta.env`. Astro and Vite inline `import.meta.env` values at build time, and the stage build runs under `op run` with the model keys in its environment.
  - D3 adds a test that no server module reads a secret through `import.meta.env`.
  - D5 splits the env file, so the build gets only the Cloudflare and Access values, and greps the built Worker for each secret's value. It prints counts only, never a value.
- **CSP.** `ROOM_HEADERS` still has F5's no-script CSP. D4 adds `script-src 'self'`, `connect-src 'self'` and `media-src https://media.studionephele.com`, and updates `headers.test.ts`.
- **Request bodies.** `origin.ts`'s `acceptableJson` and `readBody` (4 KiB cap) are for D3's POSTs.
- **Before Gate G, production is verified as staging is** (the whole host behind Access). `verify-live.sh`'s production mode assumes a public home page, which is only true after Gate G.
- **The stage scripts have only stub tests.** D5 runs them for real for the first time; read them before running.

## D3's fact, checked (3 Nov, controller; Cloudflare's Workers limits page via context7)

- **No wall-clock limit while the client stays connected.** An HTTP-triggered Worker has no duration limit while its client is connected, and a subrequest `fetch` has no time limit of its own. `ctx.waitUntil()` extends work for only 30 s after the response.
- **So `/api/reading` stays one synchronous request.** No Durable Object, no Queue. The page shows "The witness is reading your wish…" and sets no client timeout shorter than three minutes.
- **A dropped client cancels the call,** and nothing runs after it. The reading was reserved before the call, so it stays spent; the visitor dropped it. This is the honest, simple rule. Put it in the room's help line. The arbiter call itself must never move into `waitUntil`.

## Controller's rulings before D3 (3 Nov, after D2 `a6c4db7`)

- **Freshness is taken before the arbiter is asked.** `lane_head_seq` is read in the same snapshot as the standing grants and the totals the arbiter sees, before the call. D2's note to read it after the arbiter answers would let a take made during the call go unnoticed.
- **A take refused for budget never enters the world.** The visitor gets the 429 line; the row ends `failed`. A read-only budget pre-check before the atomic take keeps the brief `taken` window rare.
- **A witnessed wish stays in the world even if its drafts fail** (law 1: a wish exists as its witnessed record). Row `failed` means the take never happened. A witnessed row goes `rendering`, then `done` once both lanes are terminal, each lane `succeeded` or `failed`. So the lane head never moves back after a take.
- **Credits.**
  - A create that makes no task is refunded.
  - A task that fails later keeps its credits counted. The counter is a spend guard and must over-count, never under-count.
  - The page says a failed draft in plain words.
- **Room clips have unguessable keys:** `onewishdubplate/room/<id>-<lane>-<128-bit random hex>.mp4`. The media host is public and `v001` is guessable. The room's clips are unreviewed visitor work; only a promoted wish reaches the canonical `v1/` prefix.

## Controller's rulings for D4 (3 Nov, after `c5e2683`, `428f3a9`)

D4 runs as two tasks, one after the other: **D4b** (engine: visitor branch ids, `engine branch new`, `engine witness`), then **D4a** (the room page).
- **Visitor forks get their own ids.** They are `vb1`, `vb2`, … (an optional branch id on `ApplyInput`, like the node id). Today they take the next canonical `bN`, so a canonical `room` branch would renumber every visitor fork. `RowView.branch` comes from the replay.
- **The canonical world never holds an email hash.** `world.json` goes public at Gate G. A promoted node has `source: "visitor"` and no `visitor` field; the link from the room's row to the canonical node lives only in D1 (`promoted_as`).
- **The canonical branch is found by its name, "Room",** never by an assumed id.
- **Visitor drafts are unequal:** 2 s wished, 3 s billed. On a visitor node the scrubber spans the longer clip, and the promise holds its last frame after it ends. Otherwise the bill's last second, where a price at 2 s lands, would never show.
- **Upstream base URLs** (Anthropic, Runway) can be changed only in a `PUBLIC_OWD_STAGE=local` build, and `check-stage` proves the override folded away, as the local JWKS does.

## Review round (3 Nov): spec COMPLIANT WITH FIXES, quality APPROVE WITH FIXES, security SHIP WITH FIXES

The controller's triage. Fixes run as **R1** (backend correctness and security, Opus 5.5 · high), then **R2** (page polish and boundaries, Sonnet 5.5 · high), then one re-review.

**R1: backend**
1. **The double take at the budget edge** (security M1 and quality 1, reproduced by both reviewers). `moveStatus` takes an explicit `from` set. The early refusal moves only from `read`, the late one only from `taken`. Refund only when the move happened, the stale branch included. Regression test at a credit cap of 60.
2. **The sweeper never lets an unpaid take into the world** (quality 2). A `taken` row with no credits recorded goes to `failed` and its reading is refunded; with credits, it goes to `rendering`. `postTake` from the take onward catches a failure and does the same.
3. **Polls work from the claimed row** (quality 3). `claimPoll` returns the row, and polling uses that row. A clip key is written only `WHERE <lane>_clip_key IS NULL` and then read back.
4. **A rendering deadline.** 30 minutes after `witnessed_at`, any open lane goes `failed` with its credits kept, and the row goes `done`. The island stops polling on terminal states.
5. **`storeClip`.**
   - It streams only with a `Content-Length` and no `Content-Encoding`.
   - Otherwise it buffers into a `Blob` without the copy.
   - The cap is 16 MiB.
   - Room clips get `Cache-Control: public, max-age=3600`, not immutable, so a takedown lands within the hour.
6. **`reserveCredits` reason `row`** refunds the reading and answers a line that says so. The refunded budget lines add "Come back tomorrow." or "Come back next month."
7. **One bad row never takes the room down.**
   - `roomPass` contains each row, as `advance` already does.
   - A row that fails to parse or apply is skipped in the replay and logged by id. It is a bug, and the room keeps working.
8. **The banned check folds before matching** (security M2), in the engine, used everywhere it checks.
   - The fold: NFKD, strip `\p{M}`, `\p{Default_Ignorable_Code_Point}` and `\p{Cf}`, then NFKC, then lower-case.
   - The cleaned wish also drops Default_Ignorable and Cf characters, so stored and shown text never hides one.
   - A word that mixes Latin with Cyrillic or Greek is refused with a plain line.
   - Accepted residual: spaced-out letters, since the arbiter's output is checked too.
9. **A room-wide arbiter-call cap** (security M3). A new migration adds a `calls` counter on `quota_global`. It goes up per reading, is never refunded, and is checked in `reserveReading`. `OWD_CAP_CALLS_DAY` defaults to 20.
10. **A drafting visitor's clip URLs stay hidden** (security L1) until the row is ready, or unless it is the viewer's own.
11. **Takedown** (security L2).
    - A `hidden` status, reachable from `done`, `promoted` and `rendering`, leaves the lane. Aaron's moderation overrides the witness rule, and that is recorded.
    - `engine room hide <v-id> --stage …` sets it through the API and prints the R2 keys.
    - A `tools/media.py` command deletes them.
    - It goes in the runbook in the README.
12. **Staging writes under `onewishdubplate/room-staging/`** (security L3), by a per-stage var that `check-stage` enforces. Production stays `onewishdubplate/room/`. A separate staging bucket is not needed now.
13. **The arbiter's user turn quotes `paid_by` and `term`** with `JSON.stringify`, as it already does `text` (security L6).
14. **An unknown `/api/*` path** gets a gated JSON 404 with the room headers (security L8).
15. **`mine` is the latest row in `read`, `taken` or `rendering`** (spec 1). `justDone` keeps the unfiltered latest row.
16. **`/room` reads the room once** (it advances its own row first only when that row is rendering). `open` is worked out from config, without building the API clients.
17. **`check-stage` fails if `upload_source_maps` is true** (spec 5).

**R2: page and boundaries**
- **The island.** Screen-reader lines are cleared and set a frame apart. A `room_day` refusal updates the count and disables the form. No focus on the status element at load.
- **No script.** The refresh link while rendering goes to `/room?w=<id>#drafts`.
- **Boundaries.**
  - `cf-api.ts` and the D1 names move to the engine as one module; web imports them, and the copy and its equality test go.
  - `web/src/lib/facts.ts` uses the engine's `ledgerAt`.
  - `visitorLaneWorld` runs once.
  - One visitor-id pattern, one `plainDraft`, one `wishes()`.
  - Provenance says `v1`, not `v001`.
  - Stale comments are fixed (`whoami.ts`, `d1-migrate.sh`).
- **Accepted and recorded, not changed:**
  - the replay's theme script and CSS are now linked files, a side effect of the room's no-inline setting; behaviour and goldens are unchanged;
  - a no-script reading that is refused loses its typed text;
  - no host allowlist on the Runway output fetch: the API is pinned and `global_fetch_strictly_public` is on.

**D5 gains, from the reviews:**
- Staging caps: readings 1 and 1, credits 60 a day and 60 a month (a 60-credit take needs them), calls 2.
- Aaron sets a spend limit on the Anthropic workspace for this key, and a Runway credit limit, as backstops (his settings).
- D5 checks which Workers plan the account is on, read-only. The Free plan's 10 ms CPU may be too tight for `/room`; measure it.
- `wrangler deploy --dry-run`, remote migrations, and a real-D1 smoke test of the reservation batches (`RETURNING` inside `batch()`).
- The double-submitted take on staging.
- `FixedLengthStream`, `waitUntil` and the cron, checked live.
- Every path spelling and forged-token probe ends at the Access login or a 401 with `private, no-store`.
- No cache hit on `/room` or `/api/room`; r2.dev access off.
- Logs keep no email or JWT.
- With the kill switch at `0`, no upstream call is made.
- Never two builds in `web/` at once.
- After `upload_source_maps: false` (R3 item 1), `stage.sh` passes `check-stage` and the deployed Worker has no source maps.
- Take a D1 bookmark, then apply migrations 0003 and 0004 BEFORE the new Worker goes up, and confirm a seeded staging row survives 0004 whole.
- "Kill switch at 0" means no create and no arbiter call. Polls of rendering rows still happen, and are free.
- A staging takedown: hide a rendering row mid-upload, confirm the object is deleted and no key is recorded, run `room-delete --row` (`tools/media.py`), and confirm the media host's edge cache honours `max-age=3600` (no Cache Rule overriding the Edge TTL), or purge.
- With the calls cap at 2, a third reading is refused even after refunds.
- A staging spot-check of the fold with an invented look-alike (a small-capital or negative-squared spelling of an invented pattern).

### R3 (after the re-review)

The re-review of R1 and R2 found these, and R3 fixed them (the last round).

1. **Source maps.** `@cloudflare/vite-plugin` writes `upload_source_maps: true` and emits `.map` files when the input config leaves it unset, so `check-stage` refused every real stage build. `renderConfig` now sets `upload_source_maps: false` at the top level (staging inherits it), mirrored in `wrangler.example.jsonc` and `wrangler.jsonc`; `check-stage` requires exactly `false` and refuses any `*.map` under `dist/server`. Proved on a staging build from a rendered config: 0 `.map` files and `checkStage` returned `[]`; with the key left out, the same build wrote `true`, emitted 25 maps and the check failed.
2. **Look-alike letters.** `bannedHits` now runs a second pass over a small ASCII skeleton (`engine/src/banned.ts`, `skeletonForMatch`): negative-squared, negative-circled and parenthesised letters, the regional indicators, small capitals and IPA letters, the dotless ı, and a hair-thin space inside a word. A hit in either pass is a hit. `stripControls` also turns every `\p{Zs}` and U+2800 into U+0020, so stored text shows a real space.
3. **"a 5µm wire".** The script check reads a canonical fold (NFD, marks and ignorables gone, NFC), not NFKC, so the micro sign is no longer a Greek mu.
4. **The arbiter's output** gets the mixed-script check in `validate`; the violation never echoes the text.
5. **`take_broke` answers 409** (the island offers Take again only on a lost connection or a 5xx, now `readingStands`).
6. **A refund lost to a D1 error.** If `refundReadingRow` throws after the late refusal moved the row to `failed`, the catch in `postTake` refunds again (idempotent) before it answers.
7. **Takedown gaps.** `engine room hide` on an already-hidden row prints its keys and the steps (exit 0, nothing changed). `tools/media.py room-delete --row <vid> --stage <stage>` deletes every object under `<stage prefix><vid>-`; the runbook says to run it a few minutes after hiding a rendering row, since the Worker's own delete of a late draft only warns when it fails.
8. **`room_day` wording.** A refusal for the room's day no longer sets the visitor's own count to 0: the count line stays as it was, the form is disabled, and the room's line (`MESSAGES.room_day`) shows beside it.

**The calls cap counts readings, not API calls.** One reading can make up to `CALLS_PER_ANSWER_WORST` calls (2: the answer and one re-call), so a day of 20 readings can mean up to 2 × 20 = 40 arbiter calls. The Anthropic workspace's spend limit (D5) is the backstop for that.


## D5 so far (3 Nov, controller)

- **Gate A done** (Aaron). Both audiences are in 1Password (64 hex each, distinct). Live, the staging host hands out the staging audience (`kid` compared under `op run`, never printed). The login page is the email form only, with no other identity provider. The deploy token has no Access read scope, so the policy is taken from Aaron's setup.
- **The Workers plan is unread:** the token has no billing scope. CPU per request is measured from the Worker's logs once a signed-in request has run.
- **The env file is split.** `tools/onewishdubplate-deploy.env.op` in the hub holds only the Cloudflare and Access values, the staging caps and the kill switch, and the stage build runs under it (`ENV_OP=…`). The model keys, salt and banned list never reach `astro build`: none of the four is set in that environment. The secrets are put from the full `tools/onewishdubplate.env.op`.
- **D1 `onewishdubplate-room-staging`** was created and migrated 0001 to 0004. No database existed before 0004, so the "a seeded row survives 0004" check has nothing to protect; the production database will also start fresh. No bookmark was needed.
- **Start frame** `v1/frames/n010-billed-last.jpg`: uploaded, and the served bytes match the sha256 (MEDIA.md).
- **Staging deployed closed** (`OWD_ROOM_OPEN=0`, caps 1/1/60/60/2, prefix `room-staging/`).
  - The pre-deploy gates passed: check-stage, the dry run, the identifier scan, and the tracked-ids check on both repos.
  - The secrets are put (4) and listed by name.
  - The built bundle holds 0 secret values, 0 banned patterns and 0 `.map` files; the P02 scan of `dist` exits 0.
- **`verify-live` staging: 13 of 13 OK.** Every path spelling and both forged sign-ins end at Access (302), and both workers.dev addresses answer 404.
  - The first run was inconclusive: the Mac had cached "no such host" from probes made before the custom domain existed.
  - The rerun pinned the address with a scratch `.curlrc` (`resolve`).
- **Real-D1 smoke test, 15 of 15 OK.** It ran `db.ts` through a remote binding (`getPlatformProxy`), with a fake visitor on 2099-01-01, and the rows were deleted after; the staging D1 holds 0 rows. It covered:
  - the batches with `RETURNING`;
  - a third reading refused for calls after two refunds;
  - the double take: two concurrent moves, one moved; two concurrent paid reservations at the 60 cap, one ok;
  - the clip key written once;
  - lane and row refunds, once each.
- **The media edge and takedowns** (a finding for Aaron before production):
  - The edge caches a room `.mp4` (GET HIT; a HEAD always shows DYNAMIC) and kept serving it after the R2 delete.
  - The zone's Browser Cache TTL is 14400, so viewers receive `max-age=14400`, not the 3600 R2 stores: a browser can hold a taken-down draft for up to 4 hours.
  - The deploy token cannot purge (10000).
  - The fix is Aaron's: a Cache Rule on `media.studionephele.com/onewishdubplate/room*` with Browser TTL "respect origin" (or the zone setting "Respect Existing Headers"), and either Cache Purge on the token or a manual purge in the takedown runbook.
- **`r2.dev` is unread** (the token has no R2 scope): Aaron checks R2 → `stilldrawn-media` → Settings → Public Development URL is Disabled.
- **Still to do, signed in** (Aaron signs in; Claude drives the tab):
  - `/room` and `/api/room` headers, with no cache hit;
  - a closed-room reading makes no upstream call;
  - CPU from the logs;
  - the logs hold no email or JWT;
  - then the room is opened and his one real wish runs, with the double-submitted take.
- **Signed in** (Aaron signed in; Claude drove his tab):
  - `/room`, `/api/room`, `/api/whoami` and an unknown `/api/*` path return `private, no-store`, `noindex` and the CSP, with no `cf-cache-status`; `whoami` carries no email.
  - With the room closed, a reading gets 503 "closed" and D1 stays at 0 rows.
  - The logs over the hour hold 0 email addresses, 0 JWT-shaped strings and 0 Access cookie names.
  - CPU on `/room` was 30, 47 and 103 ms, every one `ok`; the cron pass took 4 ms. The Free plan's 10 ms would not hold these, so the account is likely on Workers Paid; Aaron can confirm under Workers & Pages → Plans.
- **Media cache, after Aaron's fixes:** his cache rule makes viewers get the stored `max-age=3600`. The token still cannot purge, so the takedown runbook (README) now has a dashboard Custom Purge step.
- **Opened:** `OWD_ROOM_OPEN_STAGING=1`, redeployed (`d308bdc8`), `verify-live` 13 of 13. `/api/room` says open. A mixed-script wish is refused with its plain line (422) before anything is reserved, and D1 stays empty.
- **Aaron's one real wish** (on his go; "I wish for a million dollars!"):
  - **The reading:** one Opus call with the start frame, 24 s wall and 83 ms CPU, 4,308 tokens in and 1,974 out. The verdict was accretes, blank fields reading as nearest and forever.
  - **The double take:** on his word "take", Claude sent `/api/take` twice at once from his tab. One got 200, the other 409 `taken`. D1 shows 60 credits for the day and the month (24 wished + 36 billed), one reading and one call.
  - **The drafts:** both succeeded, stored as `room-staging/v001-<lane>-<32 hex>.mp4`. Served as `video/mp4` with `max-age=3600`; 1280×720, 2.04 s and 3.04 s.
  - **On the page:** the room shows "1 wish from visitors so far". `?w=v001` plays both drafts, and the visitors' bill reads 8 wishes, 7 standing, 23 charge-wishes and 2,076 credits.
  - **The cron finished the row** (17:15:10, 19 ms CPU), so the cron and `roomPass` are proved live. The tab never polled, because its island never saw the scripted take. The island's own polling is proved by the first real Take click in production.
  - **The logs** over the wish hold 0 email addresses, 0 JWT-shaped strings and 0 key-shaped strings.
  - **Cost:** about £0.53 (60 credits ≈ £0.48; the Opus call about £0.05, estimated from the earlier per-call rate).
- **Not done on staging:**
  - the mid-upload takedown (wait for Aaron's word: it would hide his wish and delete its clips; the race itself is covered by tests);
  - the look-alike spot-check of a real banned word (it would print a listed word into the transcript; the mixed-script refusal and the unit tests cover the fold).
