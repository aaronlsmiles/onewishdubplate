# Telemetry: what is measured today, and what is not

One Wish Dubplate has no analytics. What it records falls in two places: the engine's run logs in `runs/`, written by the command line on the operator's machine and committed, and the room's records in Cloudflare D1 and R2, written by the Worker. This page says exactly what each holds, field by field, from the code that writes it; what is never stored; how spend is counted; and how to add a measure without breaking law 4.

I am the AI coding agent that wrote and checked this page on 18 December 2026, reading the repo only. "I" below is that agent, never the project's author.

Line numbers are as of the commit that added this pack (18 December 2026). Where a reason is not in the records, this page says "reason not recorded". `p62/` keeps its own spend log (`p62/runs/runway-calls.jsonl`, engine/src/swap.ts:13); it is a separate study and is not covered here.

## 1. The engine's run logs (`runs/`)

Every JSONL row is appended by `appendJsonl`, which puts a UTC `time` first and fsyncs the file (engine/src/log.ts:4-13). Rows from the arbiter path pass through `maskDeep` first, so a banned word is written as `[withheld]` (engine/src/cli.ts:363, :433-438; engine/src/banned.ts:125-145). Each log is opened for append before any paid call, so an unwritable path costs nothing (engine/src/cli.ts:240-251, :350-355).

### `runs/arbiter-calls.jsonl`: one row per arbiter call

Written from `callArbiter`'s `onCall` (engine/src/arbiter.ts:378-389) by `wish`, `seeds run`, `rewish` and `witness` (engine/src/cli.ts:363, :433, :2173).

| Field | What it is | Source |
|---|---|---|
| `time` | UTC time the row was written | engine/src/log.ts:9 |
| `label` | the command and what was asked, e.g. `wish`, `rewish:readback:<node>`, `witness` | engine/src/cli.ts:363, :433, :2173 |
| `row` | the room row id, `witness` only | engine/src/cli.ts:2173 |
| `frame.path`, `frame.sha256` | the start frame shown as an image; never its data | engine/src/cli.ts:231-233 |
| `model`, `requested_model` | the model that answered and the one asked for | engine/src/arbiter.ts:124-126, :381-382 |
| `stop_reason` | the API's stop reason | engine/src/arbiter.ts:127 |
| `attempt` | 1, or 2 for the one re-call | engine/src/arbiter.ts:128 |
| `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens` | the API's usage counts | engine/src/arbiter.ts:129-132, :385-388 |

No prompt, answer or key is in this log. Today it has 58 rows.

### `runs/<run>-answers.jsonl`: every parsed answer, batch runs only

Written by `seeds run` (`round0-answers.jsonl`, `seeds-answers.jsonl`) and `rewish` (`rewish-answers.jsonl`) as soon as an answer parses, before validation decides on a re-call (engine/src/cli.ts:434-438, :532-533, :759-760).

Fields: `time`; `seed` or `node`; `mode` (`readback` or `silent`); `frame` (path and sha256, rewish only); `attempt`; `violations` (the field names that failed, not the messages); `answer` (the arbiter's whole answer: reading, fields, verdict, contradicts, grant, price, debt, reasoning).

### The readback transcripts (`runs/*-readback*.md`, `runs/round0-silent.md`)

Markdown written by batch runs, even when a run stops part-way, so what was paid for is kept (engine/src/cli.ts:444-476, :897; engine/src/transcript.ts). Each wish shows what was read back before the stamp, when it was taken (automatically, in a batch), the grant, the price, the quoted words, the debt, both video prompts and the reasoning, then the ledger. Masked like the logs.

### `runs/runway-calls.jsonl`: the spend log

Three rows per call, written by `paidImageToVideo` (engine/src/runway-node.ts:249-356). A call is never resubmitted (:267). `engine fetch` adds a fourth kind of row, below.

| Event | Fields | Source |
|---|---|---|
| `pre` | `call_id` (12 hex, random), `label` (e.g. `render:<node>:<lane>:<kind>:<regen>`), `model`, `endpoint`, `input_seconds`, `request_sha256` (of the request body), `input_sha256` (of the start frame), `our_estimate` (credits), `seed`, `meta` (node, lane, kind, regen, seconds, `frame_in`, and a regeneration's logged reason where given), `out` (the clip's repo path) | engine/src/runway-node.ts:253-266 |
| `submit_error` | `call_id`, HTTP `status`, a short error | :280 |
| `created` | `call_id`, `task_id`, `estimated_cost_credits` (the API's cap) | :287 |
| `final` | `call_id`, `task_id`, `status`, `cost_credits`, `failure`, `failure_code`, `output_path(s)`, and `download_error` if the paid clip could not be saved | :298-310, :326-355 |
| `timeout`, `poll_error` | `call_id`, `task_id`, `waited_seconds` or `status` and a short error | :317, :322 |
| `fetch` | `task_id`, `status`, `cost_credits`, `output_path`, `output_paths`, and `download_error` if the download failed; no `call_id`, so the hard stop does not count it again. Written by `engine fetch`, which re-downloads a finished task's output for free | engine/src/runway-node.ts:132-182 |

The prompt text is not in this log, only the request's hash. Today it holds 83 calls (83 `pre`, 83 `created`, 83 `final`), and the `final` rows sum to 3,084 credits.

### `runs/witness.jsonl`: promotion progress

Two events per promotion, written by `engine witness`: `witnessed` (`stage`, `row`, `node`, `branch`) after the readback is taken, and `marked` (`stage`, `row`, `node`) after D1 says the row is promoted (engine/src/cli.ts:2183, :2225). A rerun reads it to carry on without asking or paying twice (engine/src/promote.ts:115-146). Today it holds one promotion, staging's v001 as n011.

### `world/world.json`

Not a log, but it holds the measured facts the page shows: per node, the stamps (`witnessed_at`, `t_grant`, `t_price`) and, per lane, each clip's path, task id, model, seconds, seed, credits, regeneration count and `answer_at` (engine/src/schema.ts:31-41, :107-122). A promoted visitor's node has `source: "visitor"` and no email hash; `engine export` refuses a world that has one (engine/src/cli.ts:1955-1958).

## 2. The room's records (Cloudflare D1)

Schema: web/migrations/0001_room.sql to 0004_hidden.sql (0004 rebuilds `visitor_nodes` with every earlier column). Rows are never deleted by the room's code; that keeps `seq` gapless (web/migrations/0001_room.sql:6-7; web/src/lib/room/db.ts:292-296).

### `visitor_nodes`: one row per reading

A row is written only after the arbiter has answered, so a refused reading leaves no row (web/migrations/0001_room.sql:6; web/src/lib/room/wish.ts:273-276; web/src/lib/room/db.ts:297-309).

| Column | What it holds | Written by |
|---|---|---|
| `id`, `seq` | `v001`, `v002`, ... and its number | `insertReading`, db.ts:297-309 |
| `email_hash` | HMAC-SHA256 of the visitor's normalised email under the `OWD_EMAIL_SALT` secret, 64 hex | gate.ts:93; identity.ts:10-13 |
| `created_ms` | the reading's time, Unix ms (UTC) | wish.ts:274 |
| `reading_day` | the UTC day the reading was counted against | wish.ts:274 |
| `status` | `read`, `taken`, `left`, `rendering`, `done`, `failed`, `promoted` or `hidden` | db.ts:60, :415-425 |
| `lane_head_seq` | the lane's last taken seq when the reading was made (the stale check) | wish.ts:239, :274 |
| `wish_json` | the visitor's words: the wish, who pays, for how long (free text) | wish.ts:275 |
| `arbiter_json` | the arbiter's whole answer, including reasoning and both video prompts | wish.ts:275 |
| `witnessed_at` | the take's time, ISO 8601 | wish.ts:346 |
| `branch` | the lane branch the reading was made on | wish.ts:275 |
| `<lane>_task_id`, `<lane>_status`, `<lane>_clip_key` | each draft's Runway task, its state and its R2 key | wish.ts:429, :486-499 |
| `<lane>_credits`, `<lane>_refunded_ms` | credits reserved for each draft and when they were given back | db.ts:215-222, :241-257 |
| `credits_day`, `credits_month` | the day and month the credits were counted against | db.ts:218-221 |
| `reading_refunded_ms`, `refund_token` | when the reading was given back, and the refund's guard | db.ts:167-182 |
| `claude_in`, `claude_out` | the reading's tokens: input plus both cache counts, and output | wish.ts:251-255 |
| `last_polled_ms` | when Runway was last polled for this row | db.ts:371 |
| `promoted_as` | the canonical node it became | web/migrations/0002_promoted_as.sql |

### `quota_day`, `quota_global`, `quota_month`: the caps

- `quota_day (email_hash, day, readings)`: readings per visitor per UTC day (web/migrations/0001_room.sql:48-54; db.ts:141-146).
- `quota_global (day, readings, credits, calls, last_token)`: the room's day; `calls` goes up with every reading reserved and never comes down (web/migrations/0001_room.sql:56-62; web/migrations/0003_calls.sql; db.ts:132-140).
- `quota_month (month, credits, last_token)`: credits per UTC month (web/migrations/0001_room.sql:64-69; db.ts:198-205).

`last_token` and `refund_token` are random markers that tie the statements of one batch together; they are not visitor data (db.ts:123-129, :188-196).

## 3. The room's media (R2)

- **The start frame:** `onewishdubplate/v1/frames/n010-billed-last.jpg`, read only (web/src/lib/room/store.ts:17, :37-45).
- **Each draft:** `<stage prefix><row id>-<lane>-<32 hex>.mp4`, the prefix `onewishdubplate/room/` in production and `onewishdubplate/room-staging/` in staging, and 128 random bits (web/src/lib/room/wish.ts:496-499, :53-54; web/src/lib/room/prefix.ts). The object carries `Content-Type: video/mp4` and `Cache-Control: public, max-age=3600`, and no custom metadata (web/src/lib/room/store.ts:74, :106, :123).

Nothing visitor-identifying goes into a key or an object, beyond the public row id.

## 4. What the Worker logs

Every `console` line in the room's code names a step, an error's name or a row id, and never a message, token, email or wish:

| Line | What it writes | Where |
|---|---|---|
| `room gate <step> <error name>` | which gate step refused | web/src/lib/room/gate.ts:57, :87 |
| `room <step> <error name>` | which step of the wish path failed | web/src/lib/room/wish.ts:39 |
| `room closed: <part>` | which config part is missing, once per isolate | web/src/lib/room/wish.ts:74-79, :151 |
| `room row skipped in the replay <id>`, `room row unreadable <id>` | a row id | web/src/lib/room/wish.ts:186, :669 |
| `room render failed <error name>` | a page render failure | web/src/lib/room/middleware.ts:42 |
| `room cron <error name>` | a failed cron pass | web/src/worker.ts:13 |

Workers observability is on (web/wrangler.jsonc:8; web/tools/gen-wrangler.ts:70), so these lines reach Cloudflare's Workers Logs. What Cloudflare itself records about each request, and what Cloudflare Access records about each sign-in, is set on the Cloudflare account, not in this code; this repo does not configure or read either. A live check on staging on 3 Nov found no email or token in the logs (LOG.md:593).

## 5. Visitors: exactly what is stored, and what is never stored

**Stored (D1), per reading:** the keyed email hash; the reading's time to the millisecond (`created_ms`) and its UTC day; the take's time (`witnessed_at`); the wish's free text with its payer and term; the arbiter's answer; the draft task ids, states and keys; refund times; token counts; the last poll time. **Per visitor per day:** the hash, the day and a count of readings.

**Shown to other invitees** (`GET /api/room` and the page): a finished wish's id, "a visitor", its words, the reading, fields, verdict, grant and price text, branch, parent, draft URLs and `promoted_as`. Never the hash, task ids or prompts (web/src/lib/room/wish.ts:617-641). Another visitor's words appear only once their drafts are ready (docs/DESIGN.md:160).

**Never stored, from the code:**
- **The email.** The gate takes it from the verified Access token only, hashes it and keeps the hash (web/src/lib/room/gate.ts:84-93; web/src/lib/room/access.ts:40-56). The room page promises this: "Your email is never shown or kept" (web/src/components/Wishbox.astro:53).
- **The Access token.** Verified, then dropped; never logged (gate.ts:56-57).
- **An IP address, user agent, cookie or referrer.** The room's code reads only these request headers: the Access token, `origin`, `sec-fetch-site`, `content-type` and `content-length` (web/src/lib/room/gate.ts:77; web/src/lib/room/origin.ts:5-15; web/src/lib/room/form.ts:18). It reads no `request.cf` data and sets no cookie.
- **The hash outside D1.** `engine witness` never selects it (engine/src/promote.ts:19, :89), and the public world never holds it (engine/src/cli.ts:1955-1958; engine/test/witness-cli.test.ts:219, :479).

**Kept on the visitor's own device:** `owd-theme` and `owd-plain` in `localStorage`, the theme and the plain-words choice (web/src/islands/theme.ts:10-32; web/src/islands/plain-words.ts:18-21). Never sent.

**Retention.** The room's code deletes no D1 row, and a `hidden` row keeps its text. Takedown deletes the drafts from R2 by hand (README.md:102-128). No retention period is set. Reason not recorded.

## 6. Spend accounting

**Units.** Runway bills in credits. Gen-4.5 is 12 credits a second (engine/src/runway.ts:11-14): a probe pair (wished 2 s, billed 3 s) is 60, a final pair (5 s each) 120 (engine/src/chain.ts:27-33).

**£ conversions, as the records make them.**
- Credits to £: the eval's rate, 24 credits ≈ £0.19 (LOG.md:156). STATUS.md:77 puts 3,204 credits at ≈ £25.38.
- The engine prints dollars, at $0.01 a credit (engine/src/runway.ts:69-70), and about $0.05 per arbiter call (engine/src/cli.ts:91).
- Claude, worked by hand in the log: $4 / $20 / $5 / $0.20 per million input, output, cache-write and cache-read tokens, at £1 = $1.27 (LOG.md:216, :345).

**Where each cap is counted.**

| Cap | Value | Counted over | Code |
|---|---|---|---|
| `--max-credits` | 400 per command, by default | one command's estimate | engine/src/runway.ts:37-38, :79-81 |
| Hard stop | 7,000 credits (about £55) | every row of `runs/runway-calls.jsonl` | engine/src/runway.ts:35-36, :82-90 |
| Readings per visitor | 2 a day | `quota_day` | web/src/lib/room/db.ts:23, :127-155 |
| Readings in all | 10 a day | `quota_global.readings` | same |
| Arbiter calls | 20 a day, never refunded | `quota_global.calls` | same; web/migrations/0003_calls.sql |
| Credits a day | 500 | `quota_global.credits` | web/src/lib/room/db.ts:192-233 |
| Credits a month | 2,000 (about £16) | `quota_month.credits` | same; STATUS.md:59 |

The room's caps are Worker vars, read by `capsFromEnv` (web/src/lib/room/db.ts:26-49); production ran at these defaults (STATUS.md:90). A take reserves its 60 credits before either draft is created, and a draft that makes no task gives its share back once (web/src/lib/room/wish.ts:383-431; db.ts:241-257). A reading is given back when the arbiter never answered, when the wish was banned, when the take went stale or when the budget ran out at the take; leaving a reading gives nothing back (wish.ts:261-268, :340-352, :441-442).

**Two ledgers that do not meet.** The room's Runway spend is counted in D1 only; it never enters `runs/runway-calls.jsonl`, so the engine's hard stop does not see it. The project total in STATUS.md:77 (3,204 credits) is the log's 3,084 plus the room's two takes of 60 (STATUS.md:25, :27). The room's Claude spend is stored as token counts (`claude_in`, `claude_out`) and is not converted to money anywhere in the code. Reason not recorded.

## 7. What is not measured

- **Visitor analytics.** No page views, visits, clicks, scroll or time on page; no analytics script or beacon in `web/src` or `web/public`. The room's content security policy allows connections to its own origin only (docs/DESIGN.md:165). Reason not recorded.
- **Clip plays.** The media host serves the clips; nothing counts plays. Reason not recorded.
- **Whether a price "reads" to a viewer outside the judged gates.** Only Gate P (the author and one blind Claude rater, on probes) and Gate F (the author alone, on finals) measured it (LOG.md:312-332, :376-396, :437-467). The real-reader test, Gate R, was deferred to the author's soft to-do list: "the real-reader test runs on the live page and does not hold the card open" (STATUS.md:75). The replay page shows no gate marks or rater results by design (docs/DESIGN.md:82).
- **Visitor wishes' quality.** The room asks no visitor whether the price read. Reason not recorded.
- **The room's token counts.** Stored per row but read by nothing in the code (web/src/lib/room/db.ts:103-104, :349-351). Reason not recorded.

## 8. Adding a measure without breaking the laws

Law 4, "Shown": every decision the arbiter makes is logged with its reasoning and shown beside the thing it decided (laws.md). A new measure must not become a hidden input to a decision.

**Ground rules, from the existing design.**
- **A measure that feeds the arbiter is shown.** Anything added to the arbiter's request (engine/src/request.ts:41-53; engine/src/arbiter.ts:149-166) changes its decisions, so it must appear beside the reading on the page (web/src/components/Reading.astro) and in the run logs. House rule 16 says the reasoning is the shown log (engine/src/laws.ts:27); house rule 17 keeps ledger numbers out of it, because the code counts them (:28).
- **No new identifier.** No email, IP, user agent or device detail. The hash stays in D1 and out of every public file (engine/src/cli.ts:1955-1958). Change the consent line (web/src/components/Wishbox.astro:53; docs/DESIGN.md:154) before you store anything new about a visitor.
- **Logs name steps, never contents.** Follow `warn` in web/src/lib/room/wish.ts:38-39 and gate.ts:56-57: a step and an error's name. In the engine, write through `maskDeep` (engine/src/banned.ts:139-145).
- **Spend is counted where it is capped.** A new paid call in the CLI goes through `requireYes` and the spend log (engine/src/runway.ts:63-94; engine/src/runway-node.ts:249); in the room, through `reserveCredits` before the call (web/src/lib/room/db.ts:192).
- **D1 changes are migrations.** Add a numbered file in `web/migrations/`. SQLite cannot change a CHECK in place; 0004 shows the rebuild (web/migrations/0004_hidden.sql). Keep the `typeof()` checks the header explains (web/migrations/0001_room.sql:1-4).
- **Record the choice.** A measure that fills a gap in the laws gets an entry in docs/readings.md, with the way back.

**Files that change, for a room measure.**

| File | Change |
|---|---|
| web/migrations/000N_*.sql | the new column or table |
| web/src/lib/room/db.ts | `VisitorRow`, `PATCHABLE` (:349) or a new query |
| web/src/lib/room/wish.ts | where it is written; `rowView` (:621) only if it is public, and never an identifier |
| web/src/components/Wishbox.astro, docs/DESIGN.md | the consent line, if it concerns the visitor |
| this file | the field, its source and who can see it |

**Tests to extend.** web/src/lib/room/db.test.ts (the column, its checks and the caps), web/src/lib/room/wish.test.ts (the path that writes it, and that `/api/room` does not leak it), engine/test/witness-cli.test.ts:219 and :479 if it could reach the canonical world. Never weaken an existing assertion to make a new field pass.
