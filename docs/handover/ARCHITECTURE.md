# Architecture

This page says what One Wish Dubplate is made of and how the parts connect. It is for a developer who has never seen the project. "I" in this page is the AI coding agent that wrote and checked it on 18 December 2026, reading the code as it stands in the commit that added this pack. If a claim here and the code disagree, the code wins: tell the next person.

Every claim names a file. Line numbers drift, so search for the name if a line is off. The reasons behind the odd-looking rules are in [DESIGN-INTENT.md](DESIGN-INTENT.md). What the room stores about visitors is in [TELEMETRY.md](TELEMETRY.md). Neither is repeated here. Steps to run things are in [INTEGRATION-CHECKLIST.md](INTEGRATION-CHECKLIST.md). "The author" is the person who built the project (named in README.md and in code comments).

## 1. What the project is

One Wish Dubplate is an MIT-licensed TypeScript project (`LICENSE`; npm workspaces `engine/` and `web/`, package.json). A visitor types a wish. An arbiter (Claude, through the Anthropic API) reads it against four laws (`laws.md`) and writes two things: the grant and the price. Code, not the arbiter, keeps the ledger of what the world still owes. Two Runway Gen-4.5 video lanes then start from the same frame: the wish as promised and the wish as billed. `engine/` is the command line that does all of this and holds the rules. `web/` is an Astro site on Cloudflare Workers: a prerendered replay page of the author's world, and a "room" behind Cloudflare Access where invited visitors make wishes of their own. The engine's pure modules run in both Node and the Worker.

`p62/` is a separate study (P62, "Does Line Art Hide Less?") that shares the engine through `engine swap`. It is not part of the handover and this pack does not describe it.

## 2. The flow

### Author time (Node, your machine)

```
wish text (+ who pays, + for how long)
   |  engine wish                         engine/src/cli.ts  cmdWish
   v
request.ts builds the request: laws.md + house rules (laws.ts), the start frame as an image,
the standing grants, the running ledger
   |  arbiter.ts buildParams -> Anthropic (model constant in arbiter.ts)
   v
the arbiter's reading, checked by validate() in arbiter.ts (a bad answer is re-asked once)
   v
readback: the terminal shows the reading and the two fields; only typing "take" stamps it  (witness.ts)
   v
apply.ts adds a node: on the trunk if the wish fits, on a new fork if it contradicts a standing grant
ledger.ts recounts; world-store.ts writes world/world.json
   |  engine render <node> --probe|--final    chain.ts plans, runway-node.ts makes the paid call
   v
two lanes, both from the parent's billed last frame (chain.ts)
   wished lane: the grant alone        billed lane: the grant, then the price from 1 or 2 s
   v
world/clips/*.mp4 and world/frames/*-last.png (both gitignored), one row per call in runs/runway-calls.jsonl
   |  engine export --out web/.world-export ; npm run world -w web
   v
web/src/data/world.json, web/src/data/clips.json, web/public/world/thumbs and stills
   |  astro build
   v
the replay page "/" (prerendered into dist/client) + a Worker for /room and /api/*
```

Readback is the default and the project's mode: the wisher sees the reading but cannot reword it (README.md, "Run it with your own keys"). `--witness silent` stamps at call completion and is kept for comparison.

### The room (Cloudflare)

```
visitor -> Cloudflare Access (login, on the host or on the room paths) -> Worker
   web/src/middleware.ts -> lib/room/middleware.ts -> gate.ts
   gate.ts checks the Access token (RS256, issuer, audience), then hashes the email with a secret salt (identity.ts)
   only the hash is kept

POST /api/reading   wish.ts postReading   reserve a reading against the visitor's day and the room's day (D1),
                    read the start frame from R2, ask the arbiter, store the row as "read"
POST /api/take      wish.ts postTake      reserve 60 credits, mark "taken", create two Runway tasks
                    (wished 2 s, billed 3 s), row becomes "rendering"
POST /api/leave     wish.ts postLeave     row becomes "left"; the reading still counts against the day
GET  /api/task/:id  wish.ts getTask       polls Runway for the visitor's own row, at most every 3 s
GET  /api/room      wish.ts getRoom       the visitors' lane for the page
cron, every 15 min  worker.ts -> roomPass polls rendering rows, copies finished drafts to R2, sweeps stuck rows
GET  /room          pages/room.astro      the replay page with a wishbox and the visitors' lane

author, on their own go:
  engine witness vNNN --stage ...   re-asks the arbiter, renders both finals, adds the wish to world.json
                                    as a canonical node (source "visitor"), marks the D1 row "promoted"
  engine room hide vNNN --stage ... marks the row "hidden"; the drafts are deleted from R2 by hand
```

Every visitor wish starts from one fixed place: node `n010` on the trunk, and its billed last frame, held in R2 (web/src/lib/room/world.ts, `ROOM_START`; web/src/lib/room/store.ts, `START_FRAME_KEY`). The room replays the canonical world with every standing visitor wish added on top, through the engine's own `apply()` (web/src/lib/room/world.ts). The Worker bundles `laws.md` at build time (web/src/lib/room/arbiter.ts), so editing the laws changes the room only after a rebuild and a deploy.

## 3. Modules

### engine/src (Node and, where marked "pure", the Worker)

The engine's `package.json` `exports` list the modules the Worker imports (apply, arbiter, banned, cf-api, chain, graph, laws, ledger, request, runway, schema, witness, world-core). `engine/src/index.ts` is empty.

| File | What it does |
|---|---|
| `cli.ts` | The command line. One function per command, the usage text, exit codes (0 ok, 1 failed, 2 usage, 3 refused, 4 pending). The biggest file (about 2,370 lines). |
| `schema.ts` | zod schemas for the world, nodes, lanes, clips, the arbiter's answer and the wish form. `stripControls` cleans wish text. |
| `world-core.ts` | Pure. New world, stable serialisation (keys sorted, two-space indent), next node and branch ids, the visitor id pattern. |
| `world-store.ts` | Node. Load and atomic save of `world/world.json`. |
| `apply.ts` | Pure. Adds a node to a world: accrete or fork, standing grants, branch opening, `addBranch`. |
| `graph.ts` | Pure. Walks of the branch tree: `branchOf`, `nodeOf`, `ownNodes`, `history`, `head`. |
| `ledger.ts` | Pure. The four totals (wishes, standing, charge-wishes, credits) per branch, and `LEDGER_RULES` (a charge a fork contradicted stops: reading B, the default). The reasoning is in `docs/readings.md`. |
| `arbiter.ts` | Pure. The Anthropic request (`buildParams`: model, structured JSON output, the cached system block), the answer's checks (`validate`), the re-ask (`callArbiter`), the banned-word and mixed-script refusals. The model ID and the beta header are constants at the top. |
| `request.ts` | Pure. Builds the arbiter's request for a wish on a branch; the CLI and the Worker both use it so they ask the same way. |
| `laws.ts` | Pure. The house rules (`HOUSE_RULES`), the genesis frame line, `systemText`. Taste lives here, never in `laws.md`. |
| `laws-node.ts` | Node. Reads `laws.md`. |
| `witness.ts` | Pure. Stamps (`t_grant`, `t_price`) and the readback text. |
| `chain.ts` | Pure. Plans the next render for a node and lane: seconds per lane and kind, seeds, clip and frame paths, the one-regeneration rule for finals, and which frame each lane starts from. |
| `runway.ts` | Pure. Prices (credits per second), the spend guard `requireYes`, the spend-log arithmetic `spentCredits`, the image-to-video request body, the hard stop and default `--max-credits`. |
| `runway-node.ts` | Node. The paid call and its three log rows (`pre`, `created`, `final`), the wait, the download, the SDK client, and `fetchTask` behind `engine fetch`. |
| `frames.ts` | Node. ffmpeg: the genesis crop, a clip's last and first frame, the frame sent to the arbiter. |
| `banned.ts` | Pure. Compiles and applies the banned list (one case-insensitive regex per line). |
| `banned-node.ts` | Node. Reads the file named by `OWD_BANNED_FILE`. |
| `seeds.ts` | Node. Loads `seeds.yaml`. |
| `transcript.ts` | Renders the readback and silent markdown transcripts of a seeds or rewish run. |
| `strict-schema.ts` | Removes the JSON-schema keywords the structured-output endpoint does not accept. |
| `log.ts` | Appends one JSON line with a UTC `time`, then fsyncs. |
| `cf-api.ts` | Node. The Cloudflare API calls for the room's D1 (look up, create, query). The token and account id come from the environment. |
| `promote.ts` | Node. `engine witness` and `engine room hide`: read a visitor row, decide if it may be promoted, mark it, and the local log (`runs/witness.jsonl`) that lets a stopped run carry on. |
| `swap.ts` | P62's frame swap. Not part of the handover. |

### web/src

| Path | What it does |
|---|---|
| `worker.ts` | The Worker's entry: the Astro adapter's fetch handler, plus `scheduled()` which runs the room pass. |
| `middleware.ts` | Wires the room's gate to the Worker's bindings and the Access keys. |
| `pages/index.astro` | The replay page, prerendered. Footer credits are here. |
| `pages/room.astro` | The room page, server-rendered on demand. Works without script (forms post to `/room`). |
| `pages/api/reading.ts`, `take.ts`, `leave.ts`, `room.ts`, `task/[id].ts` | Thin routes over `lib/room/wish.ts`. |
| `pages/api/whoami.ts` | A gate probe: answers `{ ok: true }` to anyone the gate let through. |
| `pages/api/[...rest].ts` | A JSON 404 for any other `/api` path, so it is gated like the rest. |
| `components/` | Astro components: `Tab` (the branching drawing), `Player` (two clips, one scrubber), `Bill`, `Reading`, `Provenance`, `PlainWords`, `Wishbox`. |
| `islands/` | Browser scripts: `tab`, `select`, `reveal`, `player`, `chain` (play the trunk), `theme`, `plain-words`, `wishbox`. |
| `layouts/Base.astro`, `RoomBase.astro` | Page shells. The room's has no inline script or style (its policy forbids them). |
| `content/plainwords.ts` | The plain-words layer's text, set from `docs/plain-words-copy.md`. |
| `lib/world.ts` | Reads `src/data/world.json` and validates it with the engine's schema. |
| `lib/media.ts` | The one place the media host and the clip key prefix are named; clip, thumbnail and still URLs. |
| `lib/` (the rest) | Pure helpers: `facts`, `bill`, `wishes`, `label`, `format`, `timeline` (SVG layout of the tab), `player`, `keys`, `scroll`, `breakpoints`, `state` (the `?w=` selection), `plain` (`?plain=`), `robots`, `wishbox`. |
| `lib/room/` | The room. See the next table. |
| `data/world.json` | The exported world the page renders from. Identical to `world/world.json` today; nothing checks that. |
| `data/clips.json` | The current finals' R2 rows (key, bytes, sha256), from `MEDIA.md`. |
| `data/regen-notes.json` | Why two finals were regenerated, shown on the page. |
| `styles/` | CSS. Geist fonts are in `public/fonts` (OFL). |
| `public/boot.js` | The room's two head scripts as one linked file. |
| `public/world/thumbs`, `stills` | WebP thumbnails and posters made from Runway output. Not covered by the licences (see the checklist's section on media). |

### web/src/lib/room

| File | What it does |
|---|---|
| `runtime.ts` | The only file that reads the Worker's bindings (`cloudflare:workers`). Unit tests never import it. |
| `gate.ts` | The gate. Fails closed: no token or a bad one is 401; missing config, a short salt or unloadable keys is 503; a state-changing call from another origin is 403. |
| `access.ts`, `keys.ts` | Access token checks (RS256 only, issuer and audience pinned) and the Access keys. `keys.ts` has a local-only branch for the e2e that a stage build folds away. |
| `identity.ts` | The keyed hash of the email (HMAC-SHA256 with `OWD_EMAIL_SALT`). The email itself is never stored. |
| `origin.ts` | Same-origin and a 4 KiB JSON body limit for POSTs. |
| `routes.ts` | Anything under `/room` is a page, anything under `/api` is an api route, so a new file there is gated without a table to update. |
| `middleware.ts` | The gate as a plain function, so unit tests can drive it. A room route that is prerendered fails the build. |
| `headers.ts` | The room's response headers and its Content-Security-Policy (no inline script or style; media only from the media host). |
| `wish.ts` | The wish path: reading, take, leave, task, room, the cron's `roomPass`, the caps' messages. The largest room file. |
| `db.ts` | D1 queries: quotas, rows, the status moves (`MOVES_INTO`), refunds, the caps (`DEFAULT_CAPS`, `CAP_VARS`). Every decision is inside one SQL statement. |
| `d1.ts` | The slice of D1's API the room uses, so tests can fake it. |
| `store.ts` | R2: the start frame (read) and the visitors' drafts (written). |
| `prefix.ts` | Where each stage writes drafts in the bucket (`onewishdubplate/room/` or `.../room-staging/`). |
| `arbiter.ts`, `runway.ts`, `upstream.ts` | The Worker's two clients. `upstream.ts` pins both API base URLs; only a local e2e build may point them at fakes. |
| `world.ts` | Replays visitor rows on top of the canonical world. |
| `page.ts`, `form.ts`, `messages.ts`, `csp-html.ts` | The room page's data, the no-script form path, the lines the room shows, and a checker that holds the built page to its policy. |
| `live.ts` | The wish path's real dependencies (env, clock, world, laws, clients). |
| `testing/` | `fake-d1.ts` (node:sqlite), `fakes.ts`, `pre-promotion.ts`: test helpers. |

### Other folders

| Path | What |
|---|---|
| `web/tools/` | Stage and deploy scripts and their tests: `stage.sh`, `deploy.sh`, `deploy-staging.sh`, `deploy-production.sh`, `d1-ids.sh`, `d1-migrate.sh`, `verify-live.sh`, `gen-wrangler.ts`, `check-stage.ts`, `mask-ids.ts`, `tracked-ids.ts`, `ids.ts`, `cf-api.ts` (a command line over the engine's `cf-api`), plus the room e2e's helpers (`e2e-setup.ts`, `e2e-fakes.ts`, `e2e-servers.ts`, `e2e-seed.ts`) and `room-shot.ts` (screenshots). |
| `web/scripts/build-world.mjs` | `npm run world -w web`: turns an export into the page's thumbnails, stills, `world.json` and `clips.json`. Needs `cwebp`. |
| `web/migrations/` | The D1 schema, four files. |
| `tools/media.py` | Mirrors clips, the start frame and films to R2, and deletes room drafts. Needs `uv` and R2 keys. `tools/test_media.py` tests it. |
| `docs/` | `DESIGN.md` (the replay page's design direction), `readings.md` (choices the laws left open), `plain-words-copy.md`, `superpowers/plans/` (the author's build plans). |
| `film/` | The author's film pipeline (script, edit script, facts tests). Not needed to run the project; I did not check it. |
| `plans/` | Two small design plans for the wishbox and the tab hover. |
| `STATUS.md`, `LOG.md`, `THESIS.md` | The author's working record and write-up. They name tools and folders in the author's private setup that you cannot follow. |
| `MEDIA.md` | Where the media came from, the genesis frame's licence, and the tables of what is on the media host. `build-world.mjs` reads one of its tables. |

## 4. Data shapes

### world/world.json

Defined by `World` in engine/src/schema.ts. Stable bytes: keys sorted, two-space indent, trailing newline (`serializeWorld`, world-core.ts). The committed file holds 11 nodes and five branches.

- `version` (always 1), `slug` (always `"onewishdubplate"`).
- `genesis`: `{ panel, frame, mode }`. `frame` is `world/frames/genesis.png`; `mode` is `readback` or `silent`.
- `branches[]`: `{ id, name, from_node, inherited }`. `trunk` has `from_node: null`. A fork opens at a node and `inherited` is what it owes (wishes, standing, charge_wishes, credits). Ids: `trunk`, then `b1`, `b2`, and so on (`nextBranchId`).
- `nodes[]`: `{ id, branch, parent, order, wish, arbiter, witnessed_at, t_grant, t_price, lanes, status, source, visitor? }`. Ids are `n001`, `n002`, and so on.
  - `wish`: `{ text, paid_by, term }`. Each field is cleaned of control characters and held to 500 characters (schema.ts, `WISH_MAX_CHARS`).
  - `arbiter`: the answer: `reading`, `fields` (`paid_by`, `term`), `verdict` (`accrete` or `fork`), `contradicts`, `grant` and `price` (each with text and a video prompt; the price also has `taken_from` and `at_seconds`), `debt.kind` (`once` or `standing`), `reasoning`.
  - `lanes`: `{ wished, billed }`, each `{ frame_in, probe?, final?, frame_out? }`. A clip is `{ path, url?, task_id, model, seconds, seed, credits, regen, answer_at? }`. `answer_at` ties a clip to the answer it shows.
  - `status`: `unrendered`, `probed` or `final`. `source`: `seed` or `visitor`.
  - `visitor.email_hash` is allowed by the schema, but `engine export` refuses a world that holds one (cli.ts, `cmdExport`), and `engine witness` never writes one.
- A world with a duplicate id, or a branch that forks from a wish on itself, is refused by name (schema.ts, the `superRefine`).

### seeds.yaml

`{ version: 1, seeds: [{ id, text, paid_by, term, role, expect }] }` (engine/src/seeds.ts). Only `text`, `paid_by` and `term` reach the arbiter. `role` and `expect` are for the write-up. The file holds ten seeds.

### The logs in runs/

All are JSON lines unless noted, with a UTC `time` first (engine/src/log.ts). They are committed.

| File | Written by | Rows |
|---|---|---|
| `runway-calls.jsonl` | every paid render | Three rows per call: `pre` (the estimate), `created` (the task) and `final` (the cost), joined by `call_id`; `submit_error` when Runway refused. `spentCredits` (runway.ts) adds them up. |
| `arbiter-calls.jsonl` | `wish`, `seeds run`, `rewish`, `witness` | One row per call: model, tokens, cache use, stop reason, attempt, label. |
| `seeds-answers.jsonl`, `round0-answers.jsonl`, `rewish-answers.jsonl` | `seeds run`, `rewish` | Every parsed answer and any violations. |
| `*-readback.md`, `round0-silent.md` | `seeds run`, `rewish` | The transcripts (markdown). |
| `witness.jsonl` | `engine witness` | `witnessed` and `marked` rows per visitor row and stage. |

### The D1 tables (web/migrations)

Four files, applied in order (`0001_room.sql` to `0004_hidden.sql`). Times are Unix milliseconds in UTC; days are `YYYY-MM-DD`.

- `visitor_nodes`: one row per reading. `id` is `v` and the sequence as three digits (`v001`); `seq` is gapless (rows are never deleted); `email_hash` (64 hex); `status`; `lane_head_seq` (the lane's last taken row when the reading was made: a take is stale if the lane moved); `wish_json`, `arbiter_json`; `witnessed_at`, `branch`; per lane (`wished_`, `billed_`): `task_id`, `status`, `clip_key`, `credits`, `refunded_ms`; `credits_day`, `credits_month`; `reading_refunded_ms`, `refund_token`; `claude_in`, `claude_out`; `last_polled_ms`; `promoted_as` (added by 0002; the canonical node, or null).
- `quota_day`: readings per visitor per day, keyed `(email_hash, day)`.
- `quota_global`: the room's day: `readings`, `credits`, `calls` (0003; arbiter calls, never refunded), `last_token`.
- `quota_month`: credits per month.
- Statuses and where each may come from (web/src/lib/room/db.ts, `MOVES_INTO`): `read`; `taken` from `read`; `left` from `read`; `rendering` from `taken`; `done` from `rendering`; `promoted` from `done`; `failed` from `read`, `taken` or `rendering`; `hidden` from `done`, `promoted` or `rendering` (0004, a rebuild of the table).

### R2 keys (the shared media bucket)

| Key | Holds | Set in |
|---|---|---|
| `onewishdubplate/v1/clips/<name>.mp4` | The canonical clips (immutable, cached for a year). | web/src/lib/media.ts `MEDIA_KEY_PREFIX`; tools/media.py |
| `onewishdubplate/v1/frames/n010-billed-last.jpg` | The room's start frame. The room stays closed without it. | web/src/lib/room/store.ts `START_FRAME_KEY` |
| `onewishdubplate/films/v1/...` | The author's film files. | tools/media.py |
| `<prefix><id>-<lane>-<32 hex>.mp4` | A visitor's draft. The 32 hex characters are 128 random bits, so the public URL cannot be guessed. The prefix is `onewishdubplate/room/` (production) or `onewishdubplate/room-staging/` (staging). | web/src/lib/room/wish.ts, prefix.ts |

## 5. CLI commands

Run from the repository root as `npm run engine -- <command>` (the `engine` script in package.json runs `node engine/src/cli.ts`). `engine --help` is not a command: with no command the usage text prints and the exit code is 2. Usage text: `USAGE` in engine/src/cli.ts.

Every command except `ledger`, `branch`, `fetch` and `room hide` needs `OWD_BANNED_FILE` (cli.ts, `needsList`); without it the command exits 3 before anything else. Every paid command prints its estimate first and refuses without `--yes`.

| Command | Paid? | What it writes |
|---|---|---|
| `wish "<text>" [--paid-by X] [--term Y] [--witness readback\|silent] [--branch ID] [--world PATH] --yes` | One Claude call, about 5 cents; worst case two calls. | Appends a node to the world at `--world` (default `world/world.json`, the committed world); a row in `runs/arbiter-calls.jsonl`. |
| `seeds run <seeds.yaml> --witness ... --dry [--out DIR] --yes` | Claude calls (text only, no Runway). | `--dry`: transcripts and answers in `--out` (default `runs/`), the world untouched. Without `--dry`: writes the world, one seed after another; it refuses a world that already has nodes (`--force` moves it aside first, unless it has clips). |
| `rewish --from <node> \| --only <node> --witness ... [--dry] --yes` | Claude calls. | Re-asks the arbiter for a node (and the ones after it) in place, keeping clips. Stops with exit 3 if an answer would change a verdict. |
| `ledger [--branch ID] [--world PATH]` | No. | Nothing. Prints the totals per branch. |
| `render <node> --probe\|--final [--lane ...] [--regen --reason "..."] [--max-credits N] --yes` | Runway, 12 credits a second (`COST` in runway.ts). A probe is 2 s wished + 3 s billed (60 credits); a final is 5 s on each lane (120). | `world/clips/<node>-<lane>-<kind>-<regen>.mp4`, the last frame in `world/frames/`, the world, `runs/runway-calls.jsonl`. Never overwrites a clip. |
| `render ... --adopt [--task-id ID]` | No. | Records a clip already paid for and on disk, from the spend log. |
| `fetch --task ID --out PATH [--log PATH]` | No credits: a task lookup and a download. Needs `RUNWAYML_API_SECRET`. | Re-downloads a finished Runway task's output to `--out` (it never replaces a file) and appends an `event: "fetch"` row to the spend log (default `runs/runway-calls.jsonl`); `render ... --adopt --task-id ID` then records the clip at that row's cost (engine/src/cli.ts, `cmdFetch`; engine/src/runway-node.ts, `fetchTask`). The hint printed after a render timeout or a failed download is this command, runnable as printed from the repo root. |
| `eval [--world PATH] --yes` | Runway, one 2 s probe on the genesis frame (24 credits). | A clip in `world/clips/`; the world is untouched. |
| `export [--world PATH] [--out DIR]` | No. | `world.json`, `frames/` and `posters/` in `--out`. Needs the clips on disk and ffmpeg. **The default `--out` is `web/public/world`, a served folder** (cli.ts, `cmdExport`); use `--out web/.world-export` as the checklist says. |
| `branch new --name N --from <node> [--world PATH]` | No. | A named branch with no wish. |
| `witness <vNNN> --stage staging\|production [--max-credits N] --yes` | One Claude call and 120 Runway credits. | The world, `runs/witness.jsonl`, `web/.world-export`, and the room's D1 row (marked `promoted`). Reads the row through the Cloudflare API. |
| `room hide <vNNN> --stage ... --yes` | No paid call. | The room's D1 row (`hidden`). Prints the row's R2 keys. |
| `swap ask`, `swap render` | Paid. | P62's. Not part of the handover. |

Limits in the engine: a hard stop at 7,000 credits across everything in `runs/runway-calls.jsonl` (`HARD_STOP_CREDITS`, engine/src/runway.ts:36), and `--max-credits` on every paid Runway command, 400 unless given (`DEFAULT_MAX_CREDITS`, :38). The committed log already holds about 3,084 credits of the previous owner's spend (I summed it with `spentCredits`), so the stop leaves about 3,900. Exit codes: `EXIT` in cli.ts.

The Python helper `tools/media.py` has its own commands (`plan`, `verify`, `manifest`, `upload`, `frame-plan`, `frame`, `films-plan`, `films`, `films-manifest`, `room-delete`). `upload`, `frame`, `films` and `room-delete` write to R2 and need `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` in the environment.

## 6. Configuration

### Environment the engine reads

| Variable | Used by | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | `wish`, `seeds run`, `rewish`, `witness`, `swap ask` | Read by the Anthropic SDK. |
| `RUNWAYML_API_SECRET` | `render`, `eval`, `witness`, `swap render` | Read by the Runway SDK. |
| `OWD_BANNED_FILE` | all commands in the table above except four (`ledger`, `branch`, `fetch`, `room hide`) | A path to a file of regexes, one per line; an empty file is fine. Unset, unreadable, or a pattern that matches the empty string: exit 3 (engine/src/banned-node.ts, banned.ts). |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | `witness`, `room hide`, the stage scripts | engine/src/cf-api.ts. |
| `OWD_LIVE=1` | One test | Makes one paid Claude call in the unit tests (engine/test/arbiter.test.ts). Leave it unset. |

### Worker vars and secrets

Read at run time from the Worker's bindings, never through `import.meta.env` (web/src/lib/room/runtime.ts).

| Name | Kind | Meaning |
|---|---|---|
| `TEAM_DOMAIN`, `POLICY_AUD` | var | The Access team host (`<team>.cloudflareaccess.com`) and this stage's application audience (64 hex). A bad value fails the gate closed (access.ts). |
| `OWD_CAP_READINGS_VISITOR`, `OWD_CAP_READINGS_ALL`, `OWD_CAP_CREDITS_DAY`, `OWD_CAP_CREDITS_MONTH`, `OWD_CAP_CALLS_DAY` | var | The room's ceilings. Defaults 2, 10, 500, 2000, 20 (`DEFAULT_CAPS`, web/src/lib/room/db.ts:23). A var that is present but not a whole number closes that cap to 0. |
| `OWD_ROOM_OPEN` | var | The kill switch. The wish path runs only when it is `"1"` (wish.ts:123). `"0"` unless the stage says otherwise. |
| `OWD_ROOM_PREFIX` | var | Where this stage writes drafts in R2. Must be one of the two prefixes in prefix.ts. |
| `DB` | D1 binding | The room's database. |
| `MEDIA` | R2 binding | The shared media bucket. |
| `ANTHROPIC_API_KEY`, `RUNWAYML_API_SECRET`, `OWD_EMAIL_SALT`, `OWD_BANNED` | **secrets** (`wrangler secret put`) | The salt must be at least 16 characters (identity.ts) or the gate answers 503. `OWD_BANNED` is the banned list's text. `check-stage.ts` fails a build that carries any of these as a plain var. The room opens only when the switch is on and the keys, the list, D1, R2 and the prefix are all present (wish.ts, `missingFrom`). |

### Deploy-time environment

Read by `web/tools/gen-wrangler.ts`, `ids.ts`, `d1-ids.sh` and `verify-live.sh`, under `op run`: `OWD_TEAM_DOMAIN`, `OWD_POLICY_AUD`, `OWD_POLICY_AUD_STAGING`, `OWD_CAP_*` and `OWD_CAP_*_STAGING`, `OWD_ROOM_OPEN` and `OWD_ROOM_OPEN_STAGING`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. The D1 ids are looked up by name and exported as `OWD_D1_ID` and `OWD_D1_ID_STAGING`; they are never stored. `verify-live.sh` also reads `OWD_WHOLE_HOST`. `GO_LIVE=yes` is required for any production deploy or production D1 change.

### Wrangler configs

| File | Tracked? | Purpose |
|---|---|---|
| `web/wrangler.jsonc` | Yes | The plain local build. No routes, no bindings, no secrets. `npm run preview -w web` uses the built copy of it. |
| `web/wrangler.example.jsonc` | Yes | The stage template with placeholders (`<D1_DATABASE_ID>`, `<TEAM_DOMAIN>`, `<POLICY_AUD>`). `web/tools/gen-wrangler.test.ts` holds it equal to what `gen-wrangler.ts` generates. |
| `web/wrangler.stage.jsonc` | No (gitignored) | Generated from the environment by `gen-wrangler.ts` for a stage build. Never edit or commit it. |
| `web/wrangler.e2e.jsonc` | Yes | The room e2e only: local D1 and R2, test Access vars, two fake-server addresses. `check-stage.ts` refuses a stage build that carries any of it. |

Where the caps are set: the defaults in `db.ts`; each stage's values from the deploy environment, written into the generated config's `vars`; the e2e's in `wrangler.e2e.jsonc`.

## 7. Tests and CI

There is no CI in the repository (no `.github/`). Nothing runs the tests for you.

| Command | What | Count I saw |
|---|---|---|
| `npm test` | Runs both workspaces' unit tests (vitest). | engine: 26 files, 577 tests, 1 skipped (the live smoke). web: 38 files, 948 tests. Both pass on a fresh depth-1 clone (22 s together). |
| `npm run check` | `tsc --noEmit` (engine) and `astro check` (web). | 0 errors, 0 warnings, 146 Astro files checked. |
| `npm run lint` | `eslint .` | No output. |
| `npm run e2e -w web` | Replay page, Playwright, desktop (1440x900) and phone (390x844). Builds and previews on port 4322. | 106 tests in 6 files: 92 passed and 14 skipped (tests that run on one viewport only skip on the other), 18 s on a fresh clone. |
| `npm run e2e:worst -w web` | The break-ui harness: the page built from a worst-case world (`web/test/worst/`) with `OWD_WORST=1`, on port 4323. | 30 passed, 28 s on a fresh clone. |
| `npm run e2e:room -w web` | The room against local fakes. Builds with `PUBLIC_OWD_STAGE=local` and `wrangler.e2e.jsonc`, starts `tools/e2e-fakes.ts` (fake Anthropic and Runway on 127.0.0.1) and seven local Workers on ports 4401 to 4407 (`web/tools/e2e-servers.ts`), each with its own local D1 and R2, at four sizes (desktop and phone, light and dark). Nothing leaves the machine. | 224 tests in 4 files: 222 passed, 2 skipped, about 7 minutes on a fresh clone. Its fakes print `RunwayCallError` warnings on purpose; they are not failures. |
| `node web/tools/check-stage.ts <stage>` | Not a test: the pre-deploy check of a built `dist/` (see the checklist, section F). Its own unit tests are `web/tools/check-stage.test.ts`. | |
| `python3 -m unittest discover -s tools -p 'test_media.py'` | `tools/media.py`, with R2 mocked. | 24 tests, OK. |

The engine's tests need `ffmpeg` on the PATH (engine/test/frames.test.ts and others call it). The web unit tests include the deploy scripts' tests (`web/tools/*.test.ts`) and the room's (`web/src/lib/room/*.test.ts`), all on fakes.

Every suite in this table was run on 18 December 2026 in a fresh depth-1 clone with no keys, on Node 26, with the Playwright browsers already installed. That is how gap (a) was found and then fixed.

## 8. Known gaps

Found while writing this pack. Each was checked against the file on 18 December 2026. Only (a) was fixed while the pack was written; nothing else here is.

**a. Fixed on 18 December 2026: the timeout hint pointed outside the repo.** After a Runway timeout or a failed download the engine used to print a re-download command for a script in the author's own setup, four folders above `engine/src`, and engine/test/render-cli.test.ts asserted that the script existed, so `npm test` failed on any other clone. The repo now has its own free `engine fetch` (section 5), the hint prints it, and a test runs the printed command through the CLI and adopts its row. One behaviour differs from the old script: `fetch` never replaces a file already at `--out`; move it aside first.

**b. The deploy scripts assume the author's folder layout.** `web/tools/deploy.sh:12-24` and `web/tools/d1-migrate.sh:19-20` look for `tools/onewishdubplate-deploy.env.op`, `tools/onewishdubplate.env.op` and `tools/scan-identifiers.sh` two folders above the repo (`OWD_HUB`, and `ENV_OP` for the env file). None of the three is in the repo. `deploy.sh:41` also runs `tracked-ids.ts` over that folder as a second git repo. You need your own equivalents, or to edit the scripts. I did not run any deploy script.

**c. README's quick start cannot work on a clean clone.** `npm run engine -- wish "Let it rain." --yes` uses the committed world, whose head needs a last frame that `.gitignore` excludes (`world/frames/*-last.png`). It stops with exit 2: "... is not on disk". If it did run, it would write into the committed world. Give it a world of your own: `--world <a new path>` starts from the genesis frame, which is tracked.

**d. `engine export` writes into a served folder by default.** `--out` defaults to `web/public/world` (cli.ts:1945) and engine/test/render-cli.test.ts pins that. `web/scripts/build-world.mjs` says to use `--out web/.world-export`, and says `world.json` carries the prompts and must never be served from `public/`. Nothing stops you forgetting.

**e. The unit tests are pinned to the author's world.** `web/test/plainwords.test.ts:33` expects the trunk's totals to be `[10, 7, 6, 17]`, and its later tests expect node ids and words (`n002` is the river, `n010` is last). Swapping the world breaks them on purpose: they check that the plain-words text matches the data. Other tests pin the world's shape too (the golden snapshot in engine/test/golden.test.ts reads `world/world.json`). Plan to update them with the world.

**f. The author's media host is wired into the code, the tests and the room's policy.** See the checklist's section on media. One replay e2e test, `web/e2e/live.spec.ts`, loads a real clip from that host with no mocking, so it needs the host to be up and serving the author's clips. Every other replay test serves a local fixture clip in its place (web/e2e/helpers.ts).

**g. The deploy hostnames and the media bucket name are constants.** `HOSTS` and `R2_BUCKET` in web/tools/gen-wrangler.ts:14,22 name the author's domain and bucket; `web/tools/check-stage.ts` refuses a build that differs, and several tests pin the same strings. Changing them means changing the generator, its tests and `web/wrangler.example.jsonc` together.

**h. The room is bound to node `n010`.** `ROOM_START` (web/src/lib/room/world.ts:15), `ROOM_FROM` (engine/src/promote.ts:17) and the start-frame key (store.ts:17) all say `n010`. A world without an `n010`, or one whose trunk grows past it, needs those three changed together; world.ts has a comment saying the room then needs its own branch.

**i. How the Worker secrets are set is not scripted or written down in the repo.** `check-stage.ts` lists the four names (`SECRET_NAMES`) and `wrangler.example.jsonc` says to use `wrangler secret put`. The only description of how it was done is in `docs/superpowers/plans/2026-11-03-sub-plan-d-room.md` (task D5), which also names the author's private setup. The checklist's section F gives the commands in general form; I did not run them.

**j. The Access applications are not scripted.** Creating them, the policy and the two audiences were done by hand in the Cloudflare dashboard. The same plan file (task D5) records what was made. The code never creates or reads an Access application; it only checks tokens against the audience you give it.

**k. Two copies of the world.** `world/world.json` (the engine's) and `web/src/data/world.json` (the page's) are byte-identical today (I compared them) and are meant to be copied by hand (`engine export`, then `npm run world -w web`). No test checks that they match.

**l. Different limits in the CLI and the room.** The CLI allows 500 characters per field (`WISH_MAX_CHARS`, schema.ts:96). The room allows 400 for the wish and 120 for each other field (`WISH_TEXT_MAX`, `WISH_FIELD_MAX`, wish.ts:192-193), and `MESSAGES.wish_length` and `field_length` repeat those numbers as text (web/src/lib/room/messages.ts). Change one and you must change the other by hand.

**m. A stale name in STATUS.md.** It says the monthly credit ceiling is the var `OWD_MONTHLY_CREDITS`. The code reads `OWD_CAP_CREDITS_MONTH` (db.ts). The code is right.

**n. README and the laws can drift.** `laws.md` is the file the arbiter reads, and a test pins its four headings (engine/test/laws.test.ts). README.md prints the same laws as text; nothing compares the two.

**o. No CI.** package.json asks for Node 24 or later (`engines`; `.nvmrc` says 24). Nothing in the repo runs the tests on a push. The first thing a team should add is a workflow that runs the checklist's section B.

**p. The `export` command also needs `OWD_BANNED_FILE`, which README does not say.** README says "the paid commands" need it (README.md, "Run it with your own keys"); the code also requires it for `export` (cli.ts:2312-2321) and the usage text says so.

**q. A deprecation warning on every web test and build.** `web/astro.config.mjs:15` sets `session: { driver: 'null' }`, and Astro prints "Using deprecated `session.driver` string signature". The reason for switching sessions off is in the comment above it (no session KV binding); the replacement syntax is not recorded. It is harmless today.

**r. Reasons not recorded.** The arbiter request carries a beta header and a fallback setting (engine/src/arbiter.ts:12 and `buildParams`); the repo does not say what happens if that beta is retired. The model ID is a constant at arbiter.ts:11.

**s. The footer's credit lines are pinned by tests.** `web/src/pages/index.astro` (the footer), `web/test/footer.test.ts` and `web/e2e/page.spec.ts` all hold the start-frame credit line word for word. Keep the CC BY credit when you change the page; change the tests with it.
