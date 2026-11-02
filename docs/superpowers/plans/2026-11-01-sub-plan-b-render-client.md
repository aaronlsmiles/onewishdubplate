# Sub-plan B: render client (Runway SDK, spend log, hard stop, frames, chain, render, eval, export, seeds run) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Dispatch each task at the model and effort on its **Run** line.
>
> **No paid call in any task.** Every test mocks the Runway SDK and the Claude client. Nobody runs `engine eval --yes`, `engine render --yes` or a real `engine seeds run --yes` while building this plan: those are master plan 3.5 (Gate T first) and Phase 4, and they belong to Aaron.

**Goal:** The engine's render client. A Runway client that ports the studio's spend guard and spend-log rows, with a hard stop at 7,000 credits; ffmpeg helpers for the genesis crop and each clip's last and first frames; a chain planner that gives every node and lane its first frame, seed and prompt; and the CLI commands `render`, `eval`, `export` and a real (non-dry) `seeds run` that writes the canonical `world/world.json`.

**Architecture:** `runway.ts` is pure and Worker-safe: prices, the spend guard, the spend-log arithmetic, the request body and a create-only call for the Worker. `runway-node.ts` is the CLI's paid call: it writes `pre`, `created` and `final` rows to `runs/runway-calls.jsonl`, chains the SDK's wait helper on the unawaited `create()`, and downloads the clip at once. `frames.ts` wraps three ffmpeg commands. `chain.ts` is pure: `planRender()` works out the next clip for a node and a lane, and `recordRender()` puts a finished one into the world. The CLI wires them together and refuses every paid call without `--yes`, over `--max-credits` (default 400) or past the hard stop.

**Tech Stack:** Node 24 (runs `.ts` directly), TypeScript 6.0.3 strict, npm workspaces, vitest 4.1.12, zod 4.6.7, @runwayml/sdk 4.24.0 (new), ffmpeg 9.0.2 on PATH.

Master plan: `prototypes/plans/p02-onewishdubplate/plan-2026-11-01.md` in the studio hub (Phase 3, tasks 3.2–3.4; Architecture; D7, D10, D12, D13; "The world contract"; "Facts the build relies on"; Phase 4; Criteria). Sub-plan A: `docs/superpowers/plans/2026-11-01-sub-plan-a-engine-core.md` (its decisions 1–30 stand; this plan cites them by number).

---

## Decisions baked in

Numbers continue from nothing; "A15" means sub-plan A's decision 15. **[money]** marks a decision that spends or guards credits, **[stop]** one that touches the hard stop, **[world]** one that touches the world contract.

From the controller's brief:

1. **Scope.** Master plan 3.2–3.4, plus a real `seeds run` so Phase 4 can open. 3.5 (Gate T, then `engine eval --yes`) is a separate paid step. No task makes a paid call.
2. **SDK pin: `@runwayml/sdk` 4.24.0**, the `latest` dist-tag on 1 Nov 2026 (checked with `npm view @runwayml/sdk version` at 23:27 UTC; the package was last published 23 Oct 2026). It is the only new dependency.
3. **The key.** The SDK reads `RUNWAYML_API_SECRET` (ai-context.md; the SDK's `ClientOptions.apiKey` defaults to it). At run time it comes only from `op run --env-file="$STUDIO/tools/onewishdubplate.env.op" -- …`, where `$STUDIO` is the studio hub; that file maps `RUNWAYML_API_SECRET` and `RUNWAY_API_KEY` to the same item. The engine never reads, prints or logs the key, and builds the client only after `--yes`.
4. **[money] `--max-credits` defaults to 400** on `render` and `eval`. It must be a positive number (exit 2 otherwise).
5. **[stop] The hard stop is 7,000 credits** across `runs/runway-calls.jsonl` (criteria: "hard stop in the engine at 7,000 credits (£55)").

Made while writing this sub-plan (the reviewer checks these):

6. **[money] `COST` is the studio's two video rows only:** `gen4.5` 12 credits a second and `gen4_turbo` 5 (`runway_gen.py` L51, rows `gen4_turbo` and `gen4.5`). `estimate(model, seconds)` is `estimate_simple` (L156–163): rate × seconds, 5 seconds when none is given, `null` for a model not in the table. The CLI prices through `videoCredits(model, seconds)`, typed to the table's models, so no unknown cost reaches the guard.
7. **[money] `requireYes()` keeps the studio's order and words** (`require_yes`, L858–870): the estimate line; refuse when `--max-credits` is set and the cost is unknown; refuse over `--max-credits`; refuse without `--yes`. Every line goes to stderr, as the studio's do. It throws `SpendRefused` and the CLI exits 3 (L41). It is a function, not `sys.exit`, so tests can call it.
8. **[stop] The hard-stop check sits inside `requireYes()`, after `--max-credits` and before `--yes`,** so a look without `--yes` already says no. It refuses when `spent + estimate > 7000`; landing exactly on 7,000 is allowed ("would pass"). The message is new: "Refusing: N credits are already logged in runs/runway-calls.jsonl; this estimate would take the total to M, past the hard stop of 7000."
9. **[stop] How the spent figure is counted** (`spentCredits()`), rows joined on `call_id`:
   - a `final` row with a numeric `cost_credits` counts that cost (a failed task's billed cost included);
   - a `submit_error` with an HTTP 4xx status counts 0 (Runway refused the request, so no task exists);
   - every other call with a `pre` row holds its `our_estimate` as a reservation: no `final` yet, a `final` with no cost, a 5xx or network submit error (the task may exist), a `timeout`, a `poll_error`;
   - rows with no matching `pre` (the studio's `fetch` rows) are ignored;
   - a `pre` row without a numeric `our_estimate`, or a line that is not a JSON object, refuses the run (exit 3): an unreadable log cannot be counted. *Superseded in part after review: see R1–R3 below.*
10. **[stop] The check runs once per command, on the whole command's estimate** (both lanes of a render). The CLI is the only writer of the log, so there is no re-check between lanes.
11. **[money] No retries on the create POST: `create(body, { maxRetries: 0 })`.** The SDK retries 408, 409, 429, 5xx and connection errors twice by default (`client.ts`, `maxRetries` default 2) and sets no idempotency header (`idempotencyHeader` is never assigned), so a retried POST could create and bill a second task. The studio client never resends a POST after a 5xx (L104–105). The SDK's own poll GETs keep its default retries.
12. **[money] The wait is the SDK's, chained on the unawaited `create()`:** `const pending = create(…); const done = pending.waitForTaskOutput({ timeout });` then `await pending` (for the `created` row) and `await done`. There is no poll loop of ours. The timeout is 30 minutes, the studio's `VIDEO_TIMEOUT` (L37); the SDK's default is 10 minutes (api-details/sdks). The helper polls every 6 s ± 1.5 s (`src/lib/polling.ts`), within the docs' "no more often than every 5 seconds".
13. **The three rows keep the studio's field names and order** (`paid_call`, L732–734, L753, L775–778): `pre` = `event, call_id, label, model, endpoint, input_seconds, request_sha256, input_sha256, our_estimate, seed, meta, out`; `created` = `event, call_id, task_id, estimated_cost_credits`; `final` = `event, call_id, task_id, status, cost_credits, failure, failure_code, output_path, output_paths` (plus `download_error` when the download fails). Each row starts with a UTC `time` and is fsynced (`appendJsonl`, A26). Values: `call_id` is 12 hex characters; `endpoint` is `/image_to_video`; `input_seconds` is `null` (the studio fills it for video-to-video only); `request_sha256` is the studio's `sha256_json` of the whole body (sorted keys, no spaces, non-ASCII kept; data URI included); `input_sha256` is the input PNG's file hash; `seed` is the integer sent; `meta` is `{node, lane, kind, regen, frame_in}` plus `reason` when given; `out` is the repo-relative clip path. `time` has millisecond precision (JavaScript's `toISOString`), where Python writes microseconds; the field is the same.
14. **The studio's other events are ported too:** `submit_error` (`status`, `error`; status 0 for a network error), `timeout` (`task_id`, `waited_seconds`) and `poll_error` (`task_id`, `status`, `error`). The Ctrl-C rows (`submit_interrupted`, `interrupted`) are not: Node exits on SIGINT, and the `pre` row already holds the estimate (decision 9).
15. **[money] Failures are logged once and never resubmitted** (runway-dev skill; master plan "Facts"). `TaskFailedError` (status FAILED or CANCELLED; `taskDetails` carries `failure`, `failureCode`, `cost.credits`) writes the `final` row with them and exits 1. `TaskTimedOutError` writes `timeout`, exits 4 and says the task is not cancelled. Any other error while waiting writes `poll_error` and exits 4. A success whose download fails, or that has no output URL, writes `final` with `download_error` and exits 1 with the studio's fetch hint (`tools/runway/runway.sh fetch --task ID --out PATH --log runs/runway-calls.jsonl`). In every case the slot in `world.json` stays as it was and `render` stops before the next lane. *Superseded in part after review: see R5, R6 below.*
16. **[money] A repeat needs a reason.** If the spend log already has a `pre` row for the same node, lane, kind and regen (a failed, timed-out or lost call), `render` refuses (exit 2) unless `--reason "..."` is given; the reason goes into `meta`. A deliberate re-send is Aaron's call, never the engine's. *Superseded in part after review: see R6, R10 below.*
17. **The download** uses the global `fetch` with no headers (no credentials go to the CDN), writes `dest.part`, fsyncs, then renames (`_download`, L119–131). Clips are 2–5 MB, so the body is read whole. Tests use `data:` URLs, which Node's `fetch` reads with no network. *Superseded in part after review: see R4 below.*
18. **`promptImage` is the PNG as a data URI.** The SDK's type docs allow "up to 5MB"; the engine reads that as 5,000,000 characters and refuses past it before any call. The genesis frame is 1.30 MB, 1.73 MB as a data URI.
19. **The module split.** `runway.ts` imports nothing at all: `COST`, `estimate`, `requireYes`, the spend arithmetic, `imageToVideoBody`, the `RunwayClient` slice and `createTask()` (create only, `maxRetries: 0`, never waits: the Worker path for sub-plan D). `runway-node.ts` holds the SDK construction, the rows, the wait and the download. The boundary test (A23) gains `runway` and `chain`.
20. **`RunwayClient` is a structural slice of the SDK.** `new RunwayML()` satisfies it (`runwaySdk()` makes `tsc` check that), and the tests pass `fakeRunway()`, which throws the SDK's own `TaskFailedError` and `TaskTimedOutError`.
21. **The request is checked before it is sent** against api.md's `gen4.5` block: ratio `1280:720`, duration a whole number 2–10, seed 0–4294967295, `promptText` 1–1,000 UTF-16 units. A miss is a `RequestError` (exit 2).
22. **`frames.ts` runs ffmpeg through `execFile`** with `-v error -y`. `lastFrame`: `-sseof -0.05 -i clip -frames:v 1 out.png` (master plan 3.3); on the fixture it returns frame 47 of 48, checked by pixel md5. `firstFrame`: `-i clip -frames:v 1` (the poster). `cropGenesis`: MEDIA.md's command, `crop=1280:720:(in_w-1280)/2:(in_h-720)/2`. A test reproduces `world/frames/genesis.png` byte for byte (sha256 `f7ee2734…`) from the StillDrawn panel when it is on disk (`$HOME/projects/stilldrawn/dataset/panels/est-line-2.png`, or `OWD_GENESIS_PANEL`); elsewhere it skips, and a synthetic crop test always runs. Checked 1 Nov with ffmpeg 9.0.2: same bytes. *Superseded in part after review: see R11 below.*
23. **The fixture `engine/test/fixtures/clip-2s.mp4`** is ffmpeg's `testsrc` at 128×72, 24 fps, 2 s, H.264 with a 12-frame GOP, no audio, no metadata: about 10 KB, committed. The test checks its shape, not its hash, so another ffmpeg build can regenerate it.
24. **[world] How a lane chains.** A lane's `frame_out` is its final's last frame once it has a final, else its probe's. A probe starts from the parent's `frame_out` on that lane, and refuses until the parent has one. A final starts from the parent's final last frame, and refuses until the parent has a final on that lane; it also needs the node's own probe on that lane (D12). So **yes:** in round 1 each probe chains from the parent's probe last frame, and in round 2 the finals re-chain from final last frames as each one lands. The first node starts from `genesis.frame`. A fork's first node has its `from_node` as parent (`apply.ts`), so a branch starts from the fork point's lane frames. `frame_in` records the frame the lane's newest render started from; a probe regenerated after the lane's final leaves `frame_in` and `frame_out` on the final. The probe's own input stays in its spend-log row (`meta.frame_in`, `input_sha256`).
25. **[world] One seed per node and regeneration,** shared by the wished and billed pair and by the probe and the final with the same regen number, so the probe previews the final: FNV-1a 32-bit over `"<node>:<regen>"`. It is fixed, so lanes rendered on different days still share it, and it sits inside Runway's 0–4294967295. `seedFor("n001", 0)` is pinned at 1025600226 in a test. *Superseded in part after review: see R9 below.*
26. **[world] D10 holds:** the wished lane sends `arbiter.grant.prompt`, the billed lane `arbiter.price.prompt`. `at_seconds` never reaches Runway; both clips start at frame 0 and the page offsets the price clip on playback.
27. **[world][money] Regeneration.** A filled slot refuses a new clip unless `--regen` (with `--reason`) is given; an empty slot refuses `--regen`. The new clip's `regen` is the old one's plus 1, with a new seed and new file names (`world/clips/<node>-<lane>-<kind>-<regen>.mp4`, `world/frames/<node>-<lane>-<kind>-<regen>-last.png`); the old files stay on disk. `Clip.credits` is the slot's old credits plus this call's (A15). A final's regeneration is refused once a child has chained its own final from that lane, since the child would be orphaned. Probes may be regenerated after their children's probes (Gate P re-probes). *Superseded in part after review: see R8, R9 below.*
28. **[world] Status and credits.** A node is `final` when both lanes have a final, `probed` when both have a probe or a final, else `unrendered`. The clip's credits are `cost.credits` from the task, or the estimate when Runway gives none. `world.json` is saved after each lane's clip and last frame land, so a failure on the billed lane keeps the wished one. A last-frame failure leaves the paid clip on disk and `world.json` unchanged (exit 1). *Superseded in part after review: see R5, R7 below.*
29. **The banned list on the render path.** `render`, `eval` and `export` join `wish` and `seeds run` in loading `OWD_BANNED_FILE` at start, with A24's handling (unset, unreadable, a bad regex or an empty-matching pattern: exit 3, the line named, the list never printed). `render` scans every prompt it is about to send before it builds a client; a hit exits 3 naming the lane, never the word. `eval` scans its fixed prompt. `export` refuses (exit 3) a world whose text hits the list, since `web/public` goes public. *Superseded in part after review: see R10 below.*
30. **`render` runs the lanes one after the other,** wished then billed (tier 1 allows one concurrent video task; master plan "Facts"). `--lane both` is the default; exactly one of `--probe` or `--final` is required.
31. **`eval`** is one 2 s `gen4.5` call, seed 1, on `world.genesis.frame` (or `DEFAULT_GENESIS.frame` before `world.json` exists), with a neutral prompt that ends "No text on screen." (A30). The clip and its last frame go to `world/clips/eval-<UTC stamp>.mp4` and `…-last.png` (gitignored), `meta` is `{kind: "eval", frame_in}`, and `world.json` is never written. It proves the key, the tier, the download and ffmpeg in one 24-credit call.
32. **[world] `export`** is free. It loads `world.json` (parsing it against `World`), refuses (exit 1) when any clip or any frame a rendered lane uses is missing (clips are gitignored), then writes `web/public/world/world.json` (the same stable bytes, re-read and parsed against `World`), `frames/<basename>` for the genesis frame and every rendered lane's `frame_in` and `frame_out`, and `posters/<clip stem>.png` (each clip's first frame). Paths inside `world.json` stay repo-relative. **For sub-plan C:** `world/frames/X.png` is served at `/world/frames/X.png`, a clip's poster at `/world/posters/<clip stem>.png`, and the clip itself from `Clip.url` once 4.4 mirrors it to R2. *Superseded in part after review: see R14 below.*
33. **[world] The real `seeds run`** (`engine seeds run seeds.yaml --witness readback --yes`) reuses the `--dry` loop: A26's error handling, A24's masking, the logs opened after `--yes` and before the client. It takes one mode (`--witness readback` or `silent`; `both` or none exits 2), and readback takes automatically (A7, A29). Seeds go to the trunk one after another (A26). Its files are `runs/seeds-<mode>.md` and `runs/seeds-answers.jsonl`, with `seeds:<mode>:<id>` labels in `runs/arbiter-calls.jsonl`. The genesis comes from `world.json` if it exists, else `DEFAULT_GENESIS`, with the run's mode. `world.json` is saved after every applied seed, so a stop part-way keeps what was paid for. About 10 Claude calls: it never runs in this plan.
34. **[world] `--force`.** A real run refuses (exit 3) a `world.json` that already has nodes, before the cost line. `--force` moves it aside to `world/world-before-seeds-<UTC stamp>.json` after `--yes` (never deletes it), and still refuses (exit 3) when any node holds a clip: rendered, paid work is never moved by a flag; that is a hand move. `--force` with `--dry` exits 2. *Superseded in part after review: see R13 below.*
35. **Exit codes:** `EXIT` gains `pending: 4` (the studio's "task still running").


### After review (2 Nov)

The reviews of the render client found holes on the money path. The controller decided these fixes; they are in the code and its tests. Where one changes a decision above, that decision is marked. The task steps below keep the code as it was first written; the code in `engine/src` is the current one.

- **R1 (supersedes 9).** A `submit_error` counts 0 credits only for HTTP 400, 401, 403, 404, 413, 422 and 429. Any other 4xx, such as 408 or 409, holds the estimate like a 5xx, and prints the same "check the dashboard" line as a network error.
- **R2 (supersedes 9).** A held call reserves the larger of our estimate and the created row's `estimated_cost_credits`.
- **R3 (supersedes 9).** The log is refused (exit 3) for a `pre` row without a string `call_id`, for any negative `our_estimate`, `estimated_cost_credits` or `cost_credits`, and for a call with both a `created` row and a `submit_error`. We chose refuse over hold for that last case: the engine never writes both, so a log that has both cannot be trusted to count.
- **R4 (supersedes 17).** `render` refuses (exit 3) before any client when a lane's clip is already on disk. `downloadTo` never replaces a file: it checks first, then hard-links the `.part` into place, which fails if a file appeared meanwhile.
- **R5 (new; supersedes 15 and 28 in part).** `engine render <node> --probe|--final [--lane …] --adopt` is free and builds no client. It finds the newest logged call for the slot whose `final` is SUCCEEDED and whose clip is on disk, takes the last frame and records it with that call's task, seed, model and cost. With `--task-id`, it also adopts a clip fetched by hand after a timeout or a lost download, at the created row's `estimated_cost_credits`, and says so: the spend log stays the truth. Nothing matching exits 1.
- **R6 (supersedes 15 and 16).** The repeat guard says what became of the earlier call: succeeded but not recorded, use `--adopt`; timed out, poll error or download error, fetch it first and then `--adopt --task-id`; failed, send again with `--reason`. The fetch hint uses absolute paths to the hub's `tools/runway/runway.sh`, the clip and the log, so it runs as printed.
- **R7 (supersedes 28).** `render` and `--adopt` reload `world.json` before each save and check the slot still holds what the plan was made from. If it changed, nothing is saved; the clip stays on disk and logged for `--adopt`, and the run exits 1.
- **R8 (supersedes 27).** D12: a final may be regenerated once per lane. A second refuses with exit 3: "D12 allows one regeneration per final; a second is Aaron's call". Probes stay unlimited.
- **R9 (supersedes 25 and 27).** A final at regen 0 takes the seed of its lane's current probe, so the probe judged at Gate P previews it (`seedFor(node, 0)` if there is none). A final's regeneration takes a fresh seed: FNV-1a over `"<node>:final:<regen>"`, stepping past any earlier seed of the slot. Probes keep `seedFor(node, regen)`. `finalRegenSeed("n001", 1, [])` is pinned at 4002477179. The trade-off: each probe previews its own final, so after a one-lane re-probe at Gate P the wished and billed seeds differ. The pair stays matched only when both lanes are re-probed; `render --probe --regen --lane <one>` prints a one-line note when the seeds will differ (a note, not a refusal).
- **R10 (adds to 16 and 29).** `--reason` is scanned with the banned list before any call (exit 3, the word never printed), since it goes into the committed log.
- **R11 (supersedes 22).** `lastFrame` runs `-sseof -1 -i clip -map 0:v:0 -update 1 out.png` and clears `out` first. A clip whose audio runs past its video still yields its last frame (a test makes one at test time), and the fixture still gives frame 47. `firstFrame` maps the video stream and uses `-update 1` too. The genesis crop is unchanged.
- **R12.** `eval` turns a `RequestError` (an image too big to send) into exit 2, as `render` does.
- **R13 (supersedes 34).** `seeds run --force` names the aside file to the millisecond and refuses (exit 3) rather than overwrite one. `world/world-before-seeds-*.json` is gitignored.
- **R14 (supersedes 32).** `export` refuses (exit 1) a frame outside `world/frames/`, and two frames or two posters with the same file name.
- **R15 (adds to 14).** The `timeout` row's `waited_seconds` is the real time waited, not the constant.
- **R16.** After one lane of `--lane both` lands and the other fails, the filled lane's message suggests `--lane` for the other.
- **R17 (adds to 10).** One helper, `readSpend`, reads the log once and returns its rows and what they spent; `render` and `eval` both use it.
- **R18 (confirms 11 and 12).** A test drives the real SDK with a mocked `fetch`: `maxRetries: 0` makes exactly one POST on a 502 and on a 408, and a success is one POST followed by GETs only. `runwaySdk()` takes client options for that test; the CLI passes none.
- **R19.** New `render` tests: a billed failure after the wished lane lands keeps the wished clip; a last-frame failure leaves `world.json` unchanged and `--adopt` then records the clip for free; a download failure writes `download_error`, exits 1 and settles at the final's cost.
- **R20 (supersedes R5 in part).** `--adopt` needs provenance. A call is adoptable only if its own engine `final` row, or a studio `fetch` row with the same `task_id` (the shape `tools/runway/runway_gen.py` writes: `time, event, task_id, status, cost_credits, output_path, output_paths`), is SUCCEEDED and wrote the slot's clip path. That write must be the newest `final` or `fetch` write to the path in the log; if a later one exists, `--adopt` refuses (exit 3) and names both tasks. A fetch row's `cost_credits` becomes the world's credits. `--task-id` with no such row is refused (exit 3): a file placed by hand proves nothing. This closes two holes: a resend's bytes recorded as a timed-out task, and an older task's fetch recorded as the newer call.
- **R21.** `--adopt` refuses (exit 3) a stale chain input. If the call's `meta.frame_in` is not the slot's planned `frame_in`, or its `input_sha256` is not the sha256 of that frame now, the parent changed after the call (its final regenerated, or its probe re-probed). The message names both frames.
- **R22 (refines R7).** When the slot changed during a call, the `--adopt` hint is printed only if the slot is still emptier than the plan. If it moved on, the message says the clip is orphaned and gives its task id and path.
- **R23 (refines R4).** If the hard link fails for any reason other than EEXIST, `downloadTo` keeps the `.part` file and names it: those bytes are paid for. A test covers the EEXIST race, with the file appearing between the check and the link.
- **R24 (adds to R9).** After a one-lane re-probe the pair's seeds differ. R9 records the trade-off, and `render --probe --regen --lane <one>` prints a one-line note when it happens.
- **R25 (adds to R4).** The clip-on-disk refusal says that moving the clip aside means the next render is a new paid call.

## The Runway SDK, and where each fact comes from

Docs read on 1 Nov 2026 (the `runway-dev` skill requires `ai-context.md`, then `api.md`, before any SDK code). The SDK source was read from the 4.24.0 package itself.

| Fact | Value | Source |
|---|---|---|
| Package and import | `import RunwayML, { TaskFailedError, TaskTimedOutError, APIError, APIConnectionError } from "@runwayml/sdk"` | ai-context.md; SDK `index.d.ts` |
| Key | `RUNWAYML_API_SECRET` | ai-context.md; SDK `client.ts` (`apiKey` default) |
| API version header | `2024-11-06`, sent by the SDK | api.md; SDK `client.ts` (`runwayVersion` default) |
| Method | `client.imageToVideo.create(body, options)` | api-details/sdks (endpoint table); SDK `resources/image-to-video.ts` |
| `gen4.5` body | `model, promptImage, promptText (≤ 1000 UTF-16), ratio (1280:720 …), duration (2–10), seed (0–4294967295)` | api.md § image_to_video; SDK `ImageToVideoCreateParams.Gen4_5` |
| Data URI limit | "up to 5MB" | SDK type docs on `promptImage` |
| Create response | `{ id, estimatedCost: { credits } }` | api.md; SDK `ImageToVideoCreateResponse` |
| Wait | `.waitForTaskOutput({ timeout, abortSignal })` on the unawaited create; default 10 min; `null` waits for ever; a timeout never cancels | api-details/sdks; SDK `lib/polling.ts` |
| Errors | `TaskFailedError` (FAILED or CANCELLED, `taskDetails`), `TaskTimedOutError` (`taskDetails`) | api-details/sdks; SDK `lib/polling.ts` |
| Task shape | `SUCCEEDED`: `output[]`, `cost.credits`; `FAILED`: `failure`, `failureCode?`, `cost.credits`; `CANCELLED`: `cost.credits` | api.md § tasks; SDK `resources/tasks.ts` |
| Output URLs | expire within 24–48 h | api.md § tasks; `reference/runway/dev-api-models-2026-10-31.md` |
| Retries | `maxRetries` default 2 (connection errors, 408, 409, 429, 5xx); no idempotency key on POST | SDK `client.ts` |
| Worker path | create, keep the id, `client.tasks.retrieve(id)` later | api-details/sdks ("create a task in one request and wait for its output in another") |
| Prices | `gen4.5` 12 credits/s, `gen4_turbo` 5 | `runway_gen.py` L51; dev-api-models L9–10 |

## File map

```
engine/package.json                 + "@runwayml/sdk": "4.24.0"
engine/src/runway.ts                COST, estimate, requireYes, hard stop, spentCredits, imageToVideoBody,
                                    RunwayClient, createTask (pure, Worker-safe)
engine/src/runway-node.ts           runwaySdk, sha256Json, fileSha256, pngDataUri, logRow, readSpendLog,
                                    spentSoFar, downloadTo, paidImageToVideo, CallStopped
engine/src/frames.ts                cropGenesis, lastFrame, firstFrame (ffmpeg)
engine/src/chain.ts                 planRender, recordRender, nodeStatus, seedFor, paths (pure)
engine/src/cli.ts                   + render, eval, export; seeds run without --dry; EXIT.pending
engine/src/transcript.ts            + the real seeds-run heading
engine/test/fake-runway.ts          fakeRunway(outcomes), dataUrl()
engine/test/fixtures/clip-2s.mp4    2 s testsrc clip, ~10 KB
engine/test/runway.test.ts          estimate, requireYes, hard stop, spend arithmetic, rows, failures
engine/test/frames.test.ts          last frame, first frame, genesis crop
engine/test/chain.test.ts           chaining, seeds, regen, status, credits
engine/test/render-cli.test.ts      render, eval, export through main()
engine/test/seeds-run.test.ts       the real seeds run through main()
engine/test/cli.test.ts             setup gains runway and download; one test replaced
engine/test/boundary.test.ts        WORKER_BOUND gains runway and chain
```

## The gate at the end of every task

Run from the repo root (`prototypes/onewishdubplate`). The controller gives the path of the hub's p02 scan as `P02_SCAN` (`$STUDIO/tools/p02-scan.sh`).

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
```

Expected: vitest green, `tsc --noEmit` silent, eslint silent, and the last line `p02-scan: clean`. Anything else stops the task.

The engine suite before this plan: 126 passed, 1 skipped. After each task: Task 1 161, Task 2 181, Task 3 203, Task 4 212 (each with 1 skipped: A5's live smoke test; the genesis byte test adds a second skip on a machine without the StillDrawn panel).

---

## Task 1: Runway client, spend log and hard stop (master plan 3.2)

**Run: Opus 5.5 · high · subagent**

**Files:**
- Modify: `engine/package.json`, `package-lock.json` (via npm), `engine/test/boundary.test.ts`
- Create: `engine/src/runway.ts`, `engine/src/runway-node.ts`, `engine/test/fake-runway.ts`, `engine/test/runway.test.ts`

- [x] **Step 1: Install the pinned SDK**

```bash
npm install -w @owd/engine --save-exact @runwayml/sdk@4.24.0
```

Expected: `engine/package.json` `dependencies` gains `"@runwayml/sdk": "4.24.0"` and `package-lock.json` updates. No install script runs (the package has none).

- [x] **Step 2: Write the fake SDK** (the tests' Runway: outcomes in order, the SDK's own error classes)

**Create `engine/test/fake-runway.ts`:**

```ts
import { TaskFailedError, TaskTimedOutError } from "@runwayml/sdk";
import type { ImageToVideoBody, PendingTask, RunwayClient, SucceededTask, WaitOptions } from "../src/runway.ts";

/** What the fake does for one create() call. */
export type Outcome =
  | { kind: "ok"; output: string[]; cost?: number; estimated?: number }
  | { kind: "failed"; failure: string; failureCode?: string; cost: number }
  | { kind: "cancelled"; cost: number }
  | { kind: "timeout" }
  | { kind: "poll-error"; error: Error }
  | { kind: "submit-error"; error: Error };

export interface FakeRunway extends RunwayClient {
  creates: { body: ImageToVideoBody; options: { maxRetries?: number } | undefined }[];
  waits: (WaitOptions | undefined)[];
}

const AT = "2026-11-02T10:00:00.000Z";

/** A Runway client that plays the given outcomes in order; throws if asked for more. Errors are the SDK's own classes. */
export function fakeRunway(outcomes: Outcome[]): FakeRunway {
  const queue = [...outcomes];
  const creates: FakeRunway["creates"] = [];
  const waits: FakeRunway["waits"] = [];
  let n = 0;
  return {
    creates,
    waits,
    imageToVideo: {
      create(body, options) {
        creates.push({ body, options });
        const o = queue.shift();
        if (!o) throw new Error("fake runway: no outcome left");
        n += 1;
        const id = `task-${n}`;
        const created =
          o.kind === "submit-error"
            ? Promise.reject(o.error)
            : Promise.resolve({ id, estimatedCost: { credits: o.kind === "ok" ? (o.estimated ?? o.cost ?? 0) : 0 } });
        created.catch(() => {});
        const wait = async (options?: WaitOptions): Promise<SucceededTask> => {
          waits.push(options);
          await created;
          switch (o.kind) {
            case "ok":
              return { id, status: "SUCCEEDED", output: o.output, ...(o.cost === undefined ? {} : { cost: { credits: o.cost } }) };
            case "failed":
              throw new TaskFailedError({
                id, createdAt: AT, status: "FAILED", failure: o.failure,
                ...(o.failureCode === undefined ? {} : { failureCode: o.failureCode }),
                cost: { credits: o.cost },
              });
            case "cancelled":
              throw new TaskFailedError({ id, createdAt: AT, status: "CANCELLED", cost: { credits: o.cost } });
            case "timeout":
              throw new TaskTimedOutError({ id, createdAt: AT, status: "RUNNING", progress: 0.5, estimatedCost: { credits: 24 } });
            case "poll-error":
              throw o.error;
            default:
              throw new Error("unreachable");
          }
        };
        return Object.assign(created, { waitForTaskOutput: wait }) as PendingTask;
      },
    },
  };
}

/** A data: URL of the given bytes (Node's fetch reads data: URLs, so downloads run with no network). */
export function dataUrl(bytes: Buffer, mime = "video/mp4"): string {
  return `data:${mime};base64,${bytes.toString("base64")}`;
}
```

- [x] **Step 3: Write the failing tests**

**Create `engine/test/runway.test.ts`:**

```ts
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APIConnectionError, BadRequestError, InternalServerError } from "@runwayml/sdk";
import { describe, expect, it } from "vitest";
import {
  COST,
  DEFAULT_MAX_CREDITS,
  HARD_STOP_CREDITS,
  RequestError,
  SpendLogError,
  SpendRefused,
  createTask,
  estimate,
  imageToVideoBody,
  parseSpendLog,
  requireYes,
  spentCredits,
  videoCredits,
} from "../src/runway.ts";
import type { ImageToVideoBody } from "../src/runway.ts";
import {
  CallStopped,
  VIDEO_TIMEOUT_MS,
  downloadTo,
  paidImageToVideo,
  pngDataUri,
  sha256Json,
  spentSoFar,
} from "../src/runway-node.ts";
import type { PaidCall, PaidCallDeps } from "../src/runway-node.ts";
import { dataUrl, fakeRunway } from "./fake-runway.ts";
import type { Outcome } from "./fake-runway.ts";

const BODY: ImageToVideoBody = imageToVideoBody({
  model: "gen4.5",
  promptImage: "data:image/png;base64,AAAA",
  promptText: "Rain falls across the yard. No text on screen.",
  duration: 2,
  seed: 7,
});

function lines(f: (err: (l: string) => void) => void): { lines: string[]; error: unknown } {
  const out: string[] = [];
  try {
    f((l) => out.push(l));
    return { lines: out, error: null };
  } catch (e) {
    return { lines: out, error: e };
  }
}

describe("estimate (the studio's COST table)", () => {
  it("prices gen4.5 at 12 and gen4_turbo at 5 credits a second", () => {
    expect(COST["gen4.5"]).toEqual(["video_per_s", 12]);
    expect(COST.gen4_turbo).toEqual(["video_per_s", 5]);
    expect(estimate("gen4.5", 2)).toBe(24);
    expect(estimate("gen4.5", 5)).toBe(60);
    expect(estimate("gen4_turbo", 5)).toBe(25);
  });

  it("defaults to 5 seconds and returns null for a model it does not know", () => {
    expect(estimate("gen4.5")).toBe(60);
    expect(estimate("veo3.1", 4)).toBeNull();
    expect(estimate("toString", 4)).toBeNull();
  });

  it("videoCredits prices a model the table has, with no null to carry", () => {
    expect(videoCredits("gen4.5", 5)).toBe(60);
    expect(videoCredits("gen4_turbo", 2)).toBe(10);
  });

  it("keeps the master plan's limits", () => {
    expect(HARD_STOP_CREDITS).toBe(7000);
    expect(DEFAULT_MAX_CREDITS).toBe(400);
  });
});

describe("requireYes (the studio's require_yes)", () => {
  it("prints the estimate and refuses without --yes, with the studio's words", () => {
    const r = lines((err) => requireYes({ yes: false, maxCredits: 400 }, 24, "render n001 probe", err));
    expect(r.error).toBeInstanceOf(SpendRefused);
    expect(r.lines).toEqual([
      "render n001 probe: estimate ~24 credits (≈ $0.24)",
      "Refusing to spend without --yes. Show Aaron the estimate; re-run with --yes after his go.",
    ]);
  });

  it("refuses over --max-credits even with --yes", () => {
    const r = lines((err) => requireYes({ yes: true, maxCredits: 100 }, 120, "render n001 final", err));
    expect(r.error).toBeInstanceOf(SpendRefused);
    expect(r.lines[1]).toBe("Refusing: the estimate is over --max-credits 100.");
  });

  it("refuses an unknown cost when --max-credits is set", () => {
    const r = lines((err) => requireYes({ yes: true, maxCredits: 400 }, null, "video veo3.1", err));
    expect(r.lines).toEqual([
      "video veo3.1: estimate unknown cost (model not in COST; check the dashboard)",
      "Refusing: --max-credits 400 is set but the cost is unknown, so the ceiling cannot be checked.",
    ]);
    expect(r.error).toBeInstanceOf(SpendRefused);
  });

  it("refuses a run that would pass the hard stop, and allows one that lands on it", () => {
    const over = lines((err) => requireYes({ yes: true, maxCredits: 400, spent: 6977, hardStop: 7000 }, 24, "eval", err));
    expect(over.error).toBeInstanceOf(SpendRefused);
    expect(over.lines[1]).toBe(
      "Refusing: 6977 credits are already logged in runs/runway-calls.jsonl; this estimate would take the total to 7001, past the hard stop of 7000.",
    );
    const at = lines((err) => requireYes({ yes: true, maxCredits: 400, spent: 6976, hardStop: 7000 }, 24, "eval", err));
    expect(at.error).toBeNull();
    expect(at.lines).toEqual(["eval: estimate ~24 credits (≈ $0.24)"]);
  });

  it("checks the hard stop before --yes, so a dry look already says no", () => {
    const r = lines((err) => requireYes({ yes: false, maxCredits: 400, spent: 7000, hardStop: 7000 }, 24, "eval", err));
    expect(r.lines[1]).toContain("past the hard stop of 7000");
  });

  it("passes silently past the estimate line when everything holds", () => {
    const r = lines((err) => requireYes({ yes: true, maxCredits: 400, spent: 0, hardStop: 7000 }, 120, "render", err));
    expect(r.error).toBeNull();
  });
});

describe("spentCredits (what the hard stop counts)", () => {
  const pre = (call_id: string, our_estimate: number) => ({ event: "pre", call_id, our_estimate });
  it("counts final.cost_credits, and holds the estimate for a call with no final", () => {
    const s = spentCredits([
      pre("a", 24), { event: "created", call_id: "a", task_id: "t1" }, { event: "final", call_id: "a", cost_credits: 24 },
      pre("b", 60), { event: "final", call_id: "b", cost_credits: 48 },
      pre("c", 60), { event: "created", call_id: "c", task_id: "t3" }, { event: "timeout", call_id: "c", task_id: "t3" },
    ]);
    expect(s).toEqual({ credits: 24 + 48 + 60, calls: 3, reserved: 60 });
  });

  it("counts a failed task's billed cost", () => {
    expect(spentCredits([pre("a", 60), { event: "final", call_id: "a", status: "FAILED", cost_credits: 60 }]).credits).toBe(60);
  });

  it("holds the estimate when the final has no cost", () => {
    expect(spentCredits([pre("a", 24), { event: "final", call_id: "a", cost_credits: null }]).credits).toBe(24);
  });

  it("counts 0 for a submit Runway refused (4xx), and holds the estimate for a 5xx or a network error", () => {
    const s = spentCredits([
      pre("a", 24), { event: "submit_error", call_id: "a", status: 400 },
      pre("b", 24), { event: "submit_error", call_id: "b", status: 429 },
      pre("c", 24), { event: "submit_error", call_id: "c", status: 502 },
      pre("d", 24), { event: "submit_error", call_id: "d", status: 0 },
    ]);
    expect(s).toEqual({ credits: 48, calls: 4, reserved: 48 });
  });

  it("ignores rows with no matching pre (the studio's fetch rows)", () => {
    expect(spentCredits([{ event: "fetch", task_id: "t", cost_credits: 60 }]).credits).toBe(0);
  });

  it("refuses to count a pre row with no numeric estimate", () => {
    expect(() => spentCredits([{ event: "pre", call_id: "a", our_estimate: null }])).toThrow(SpendLogError);
  });

  it("parseSpendLog names a bad line and skips blank ones", () => {
    expect(parseSpendLog('{"event":"pre"}\n\n{"event":"final"}\n')).toHaveLength(2);
    expect(() => parseSpendLog('{"event":"pre"}\n{oops\n')).toThrow("line 2 is not valid JSON");
    expect(() => parseSpendLog("[1]\n")).toThrow("line 1 is not a JSON object");
  });

  it("spentSoFar reads nothing from a log that does not exist yet", () => {
    expect(spentSoFar(join(mkdtempSync(join(tmpdir(), "owd-rw-")), "none.jsonl"))).toEqual({ credits: 0, calls: 0, reserved: 0 });
  });
});

describe("imageToVideoBody", () => {
  it("builds the gen4.5 body at 1280:720", () => {
    expect(BODY).toEqual({
      model: "gen4.5",
      promptImage: "data:image/png;base64,AAAA",
      promptText: "Rain falls across the yard. No text on screen.",
      ratio: "1280:720",
      duration: 2,
      seed: 7,
    });
  });

  it("refuses what the API would reject", () => {
    const ok = { model: "gen4.5" as const, promptImage: "x", promptText: "p", duration: 2, seed: 1 };
    expect(() => imageToVideoBody({ ...ok, duration: 1 })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, duration: 2.5 })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, seed: -1 })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, seed: 4294967296 })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, promptText: " " })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, promptText: "x".repeat(1001) })).toThrow(RequestError);
    expect(() => imageToVideoBody({ ...ok, promptImage: "x".repeat(5_000_001) })).toThrow(RequestError);
  });

  it("pngDataUri inlines a PNG as base64", () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-rw-"));
    writeFileSync(join(dir, "a.png"), Buffer.from([1, 2, 3]));
    expect(pngDataUri(join(dir, "a.png"))).toBe("data:image/png;base64,AQID");
  });
});

describe("sha256Json (the studio's sha256_json)", () => {
  it("hashes sorted keys with no spaces, so key order does not matter", () => {
    expect(sha256Json({ b: 1, a: [2, { d: 3, c: "é" }] })).toBe(sha256Json({ a: [2, { c: "é", d: 3 }], b: 1 }));
    // Python: hashlib.sha256(json.dumps({"a": 1}, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    expect(sha256Json({ a: 1 })).toBe("015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862");
  });
});

describe("createTask (the Worker path)", () => {
  it("creates only, with no retries on the POST, and never waits", async () => {
    const rw = fakeRunway([{ kind: "ok", output: ["https://x/1.mp4"], cost: 24 }]);
    const t = await createTask(rw, BODY);
    expect(t.id).toBe("task-1");
    expect(rw.creates[0]?.options).toEqual({ maxRetries: 0 });
    expect(rw.waits).toHaveLength(0);
  });
});

const CLIP = Buffer.from("fake mp4 bytes");

function paid(outcomes: Outcome[], download?: PaidCallDeps["download"]) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-rw-"));
  const err: string[] = [];
  const rw = fakeRunway(outcomes);
  const deps: PaidCallDeps = { runway: rw, log: join(cwd, "runs/runway-calls.jsonl"), cwd, err: (l) => err.push(l), download: download ?? downloadTo };
  const call: PaidCall = {
    label: "render:n001:wished:probe:0",
    body: BODY,
    est: 24,
    inputSha: "ab".repeat(32),
    out: "world/clips/n001-wished-probe-0.mp4",
    meta: { node: "n001", lane: "wished", kind: "probe", regen: 0 },
  };
  const rows = () => readFileSync(deps.log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);
  return { cwd, err, rw, deps, call, rows };
}

describe("paidImageToVideo (the CLI path)", () => {
  it("writes pre, created and final with the studio's field names, and downloads at once", async () => {
    const t = paid([{ kind: "ok", output: [dataUrl(CLIP)], cost: 24, estimated: 24 }]);
    const r = await paidImageToVideo(t.deps, t.call);
    expect(r).toMatchObject({ task_id: "task-1", cost_credits: 24, path: "world/clips/n001-wished-probe-0.mp4" });
    expect(readFileSync(join(t.cwd, r.path))).toEqual(CLIP);
    const [pre, created, final] = t.rows();
    expect(Object.keys(pre ?? {})).toEqual([
      "time", "event", "call_id", "label", "model", "endpoint", "input_seconds", "request_sha256",
      "input_sha256", "our_estimate", "seed", "meta", "out",
    ]);
    expect(Object.keys(created ?? {})).toEqual(["time", "event", "call_id", "task_id", "estimated_cost_credits"]);
    expect(Object.keys(final ?? {})).toEqual([
      "time", "event", "call_id", "task_id", "status", "cost_credits", "failure", "failure_code", "output_path", "output_paths",
    ]);
    expect(pre).toMatchObject({
      event: "pre", label: "render:n001:wished:probe:0", model: "gen4.5", endpoint: "/image_to_video",
      input_seconds: null, request_sha256: sha256Json(BODY), our_estimate: 24, seed: 7,
      meta: { node: "n001", lane: "wished", kind: "probe", regen: 0 }, out: "world/clips/n001-wished-probe-0.mp4",
    });
    expect(created).toMatchObject({ task_id: "task-1", estimated_cost_credits: 24 });
    expect(final).toMatchObject({
      task_id: "task-1", status: "SUCCEEDED", cost_credits: 24, failure: null, failure_code: null,
      output_path: "world/clips/n001-wished-probe-0.mp4", output_paths: ["world/clips/n001-wished-probe-0.mp4"],
    });
    expect(new Set(t.rows().map((x) => x.call_id)).size).toBe(1);
    expect(String(pre?.time)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it("chains the wait on create(), with no retries on the POST and the 30-minute timeout", async () => {
    const t = paid([{ kind: "ok", output: [dataUrl(CLIP)], cost: 24 }]);
    await paidImageToVideo(t.deps, t.call);
    expect(t.rw.creates).toHaveLength(1);
    expect(t.rw.creates[0]?.options).toEqual({ maxRetries: 0 });
    expect(t.rw.waits).toEqual([{ timeout: VIDEO_TIMEOUT_MS }]);
    expect(VIDEO_TIMEOUT_MS).toBe(1_800_000);
  });

  it("a failed task: one final row with the failure, exit 1, never resubmitted", async () => {
    const t = paid([{ kind: "failed", failure: "Input image flagged", failureCode: "SAFETY.INPUT.IMAGE", cost: 24 }]);
    const e = await paidImageToVideo(t.deps, t.call).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(CallStopped);
    expect((e as CallStopped).code).toBe(1);
    expect(t.rw.creates).toHaveLength(1);
    const rows = t.rows();
    expect(rows.map((r) => r.event)).toEqual(["pre", "created", "final"]);
    expect(rows[2]).toMatchObject({
      status: "FAILED", cost_credits: 24, failure: "Input image flagged", failure_code: "SAFETY.INPUT.IMAGE",
      output_path: null, output_paths: [],
    });
    expect(t.err.join("\n")).toContain("Not resubmitted.");
  });

  it("a cancelled task is logged the same way", async () => {
    const t = paid([{ kind: "cancelled", cost: 0 }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
    expect(t.rows()[2]).toMatchObject({ event: "final", status: "CANCELLED", cost_credits: 0, failure: null });
  });

  it("a timeout writes the studio's timeout row and exits 4; the task is not cancelled", async () => {
    const t = paid([{ kind: "timeout" }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 4 });
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "timeout"]);
    expect(t.rows()[2]).toMatchObject({ task_id: "task-1", waited_seconds: 1800 });
    expect(t.err.join("\n")).toContain("NOT cancelled");
  });

  it("a poll error exits 4 with a poll_error row", async () => {
    const t = paid([{ kind: "poll-error", error: new Error("socket hang up") }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 4 });
    expect(t.rows()[2]).toMatchObject({ event: "poll_error", task_id: "task-1", status: null });
  });

  it("a submit Runway refused logs submit_error with its status and exits 1", async () => {
    const t = paid([{ kind: "submit-error", error: new BadRequestError(400, { error: "bad ratio" }, "bad ratio", new Headers()) }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "submit_error"]);
    expect(t.rows()[1]).toMatchObject({ status: 400 });
    expect(t.rw.waits).toHaveLength(1); // the helper was chained once on the unawaited create(), never again
    expect(spentCredits(t.rows()).credits).toBe(0);
  });

  it("a 5xx or a lost connection on submit may have made a task: the estimate is held", async () => {
    for (const error of [
      new InternalServerError(502, undefined, "bad gateway", new Headers()),
      new APIConnectionError({ message: "Connection error." }),
    ]) {
      const t = paid([{ kind: "submit-error", error }]);
      await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
      expect(spentCredits(t.rows()).credits).toBe(24);
    }
    const t = paid([{ kind: "submit-error", error: new APIConnectionError({ message: "Connection error." }) }]);
    await paidImageToVideo(t.deps, t.call).catch(() => {});
    expect(t.err.join("\n")).toContain("check the dashboard before sending it again");
  });

  it("a failed download keeps the paid row with download_error and the task id, and exits 1", async () => {
    const t = paid([{ kind: "ok", output: ["https://example.invalid/x.mp4"], cost: 24 }], async () => {
      throw new Error("HTTP 403");
    });
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
    expect(t.rows()[2]).toMatchObject({ event: "final", status: "SUCCEEDED", cost_credits: 24, output_path: null, download_error: "HTTP 403" });
    expect(t.err.join("\n")).toContain("tools/runway/runway.sh fetch --task task-1");
  });

  it("a success with no output URL is a failed download", async () => {
    const t = paid([{ kind: "ok", output: [], cost: 24 }]);
    await expect(paidImageToVideo(t.deps, t.call)).rejects.toMatchObject({ code: 1 });
    expect(t.rows()[2]).toMatchObject({ download_error: "no output URL" });
  });

  it("notes an API estimate well above ours", async () => {
    const t = paid([{ kind: "ok", output: [dataUrl(CLIP)], cost: 24, estimated: 120 }]);
    await paidImageToVideo(t.deps, t.call);
    expect(t.err.join("\n")).toContain("the API's estimatedCost is 120 credits, well above our 24");
  });
});

describe("downloadTo", () => {
  it("writes the bytes and leaves no .part file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-rw-"));
    const dest = join(dir, "clips/a.mp4");
    await downloadTo(dataUrl(CLIP), dest);
    expect(readFileSync(dest)).toEqual(CLIP);
    await expect(downloadTo("data:video/mp4;base64,", join(dir, "b.mp4"))).rejects.toThrow("empty body");
  });
});
```

- [x] **Step 4: Run them to see them fail**

```bash
cd engine && npx vitest run test/runway.test.ts; cd ..
```

Expected: FAIL, "Cannot find module '../src/runway.ts'" (the module does not exist yet).

- [x] **Step 5: The pure half**

**Create `engine/src/runway.ts`:**

```ts
/**
 * The Runway client's pure half (no node:*, no process): safe for the Worker. Prices, the spend
 * guard, the spend-log arithmetic and the request body. The CLI's paid call, with its log rows,
 * the wait and the download, is in runway-node.ts.
 *
 * Ported from the studio client (tools/runway/runway_gen.py): COST L51, estimate_simple L156,
 * require_yes L858, exit codes L41.
 */

/** Credits per unit, copied from the studio client's COST table ($0.01 a credit). Only the models this project calls. */
export const COST = {
  gen4_turbo: ["video_per_s", 5],
  "gen4.5": ["video_per_s", 12],
} as const;
export type VideoModel = keyof typeof COST;

/** Credits for an image-to-video call, or null if the model is not in COST (estimate_simple). */
export function estimate(model: string, seconds?: number): number | null {
  return Object.hasOwn(COST, model) ? videoCredits(model as VideoModel, seconds ?? 5) : null;
}

/** The estimate for a model the table has: never null, so no caller can carry an unknown cost past the guard. */
export function videoCredits(model: VideoModel, seconds: number): number {
  return COST[model][1] * seconds;
}

/** Exit codes, as the studio client's: 1 failed, 3 refused, 4 still running. */
export const EXIT_FAILED = 1;
export const EXIT_REFUSED = 3;
export const EXIT_PENDING = 4;

/** The engine's backstop over everything logged in runs/runway-calls.jsonl (criteria: £55). */
export const HARD_STOP_CREDITS = 7000;
/** --max-credits when none is given, on every paid command. */
export const DEFAULT_MAX_CREDITS = 400;

/** The spend guard said no. The CLI exits 3. */
export class SpendRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpendRefused";
  }
}

export interface SpendGate {
  yes: boolean;
  maxCredits: number | null;
  /** Credits already logged (spentCredits). With hardStop, refuses past the backstop. */
  spent?: number;
  hardStop?: number;
}

/** Python's "{:g}" for the numbers we print: 400 -> "400", 12.5 -> "12.5". */
function g(n: number): string {
  return String(Number(n.toPrecision(6)));
}

/**
 * The spend guard (require_yes): show the estimate; refuse unless --yes was given, the estimate is
 * known and under --max-credits, and it stays inside the hard stop. Messages are the studio's;
 * the hard-stop line is new. Every line goes to `err` (the studio prints to stderr).
 */
export function requireYes(gate: SpendGate, est: number | null, what: string, err: (line: string) => void): void {
  const shown =
    est !== null ? `~${est} credits (≈ $${(est * 0.01).toFixed(2)})` : "unknown cost (model not in COST; check the dashboard)";
  err(`${what}: estimate ${shown}`);
  const refuse = (line: string): never => {
    err(line);
    throw new SpendRefused(line);
  };
  if (gate.maxCredits !== null && est === null) {
    refuse(`Refusing: --max-credits ${g(gate.maxCredits)} is set but the cost is unknown, so the ceiling cannot be checked.`);
  }
  if (gate.maxCredits !== null && est !== null && est > gate.maxCredits) {
    refuse(`Refusing: the estimate is over --max-credits ${g(gate.maxCredits)}.`);
  }
  if (gate.hardStop !== undefined) {
    const spent = gate.spent ?? 0;
    if (est === null || spent + est > gate.hardStop) {
      refuse(
        `Refusing: ${g(spent)} credits are already logged in runs/runway-calls.jsonl; this estimate would take the total to ${est === null ? "an unknown figure" : g(spent + est)}, past the hard stop of ${g(gate.hardStop)}.`,
      );
    }
  }
  if (!gate.yes) {
    refuse("Refusing to spend without --yes. Show Aaron the estimate; re-run with --yes after his go.");
  }
}

/** A spend-log line that cannot be read. The CLI refuses (exit 3): it cannot count what was spent. */
export class SpendLogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpendLogError";
  }
}

export type SpendRow = Record<string, unknown>;

/** One row per non-blank line. A line that is not a JSON object throws SpendLogError naming the line. */
export function parseSpendLog(text: string): SpendRow[] {
  const rows: SpendRow[] = [];
  text.split("\n").forEach((line, i) => {
    if (line.trim() === "") return;
    let v: unknown;
    try {
      v = JSON.parse(line);
    } catch {
      throw new SpendLogError(`runs/runway-calls.jsonl line ${i + 1} is not valid JSON.`);
    }
    if (v === null || typeof v !== "object" || Array.isArray(v)) {
      throw new SpendLogError(`runs/runway-calls.jsonl line ${i + 1} is not a JSON object.`);
    }
    rows.push(v as SpendRow);
  });
  return rows;
}

export interface Spent {
  /** Credits counted against the hard stop. */
  credits: number;
  /** Calls with a pre row. */
  calls: number;
  /** Of `credits`, the part held for calls with no final cost (their estimate). */
  reserved: number;
}

/**
 * What the log says was spent, call by call (rows joined on call_id):
 * - a `final` row with a numeric cost_credits counts that cost;
 * - a `submit_error` with an HTTP 4xx status counts 0 (Runway refused it; no task exists);
 * - anything else with a `pre` row (no final, a final with no cost, a 5xx or network submit error,
 *   a timeout, a poll error) holds its estimate, because the task may exist and be billed.
 * Rows without a matching pre row (the studio's `fetch`) are ignored. A pre row without a numeric
 * our_estimate throws SpendLogError: an unknown cost cannot be held.
 */
export function spentCredits(rows: readonly SpendRow[]): Spent {
  const est = new Map<string, number>();
  const cost = new Map<string, number>();
  const refused = new Set<string>();
  rows.forEach((r, i) => {
    const id = typeof r.call_id === "string" ? r.call_id : null;
    if (id === null) return;
    if (r.event === "pre") {
      if (typeof r.our_estimate !== "number") {
        throw new SpendLogError(`runs/runway-calls.jsonl row ${i + 1}: a pre row has no numeric our_estimate.`);
      }
      est.set(id, r.our_estimate);
    } else if (r.event === "final" && typeof r.cost_credits === "number") {
      cost.set(id, r.cost_credits);
    } else if (r.event === "submit_error" && typeof r.status === "number" && r.status >= 400 && r.status < 500) {
      refused.add(id);
    }
  });
  let credits = 0;
  let reserved = 0;
  for (const [id, e] of est) {
    const c = cost.get(id);
    if (c !== undefined) credits += c;
    else if (!refused.has(id)) {
      credits += e;
      reserved += e;
    }
  }
  return { credits, calls: est.size, reserved };
}

/** The one ratio the world renders at (Gen-4.5 output 1280×720, 24 fps). */
export const RATIO = "1280:720";
/** Runway's limit on promptText, in UTF-16 code units (api.md, image_to_video). */
export const PROMPT_TEXT_MAX = 1000;
/** Runway's limit on a promptImage data URI (SDK type docs: "up to 5MB"); read as 5,000,000 characters to be safe. */
export const DATA_URI_MAX = 5_000_000;

export interface ImageToVideoInput {
  model: VideoModel;
  /** A data URI, an https URL or a runway:// URI. */
  promptImage: string;
  promptText: string;
  duration: number;
  seed: number;
}

export interface ImageToVideoBody extends ImageToVideoInput {
  ratio: typeof RATIO;
}

/** A request the API would reject, caught before any call. */
export class RequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RequestError";
  }
}

/** The /v1/image_to_video body, checked against the limits in api.md (duration 2–10, seed 0–4294967295, prompt 1–1000). */
export function imageToVideoBody(input: ImageToVideoInput): ImageToVideoBody {
  if (!Number.isInteger(input.duration) || input.duration < 2 || input.duration > 10) {
    throw new RequestError(`duration must be a whole number of seconds from 2 to 10, not ${input.duration}`);
  }
  if (!Number.isInteger(input.seed) || input.seed < 0 || input.seed > 4294967295) {
    throw new RequestError(`seed must be an integer from 0 to 4294967295, not ${input.seed}`);
  }
  if (input.promptText.trim() === "" || input.promptText.length > PROMPT_TEXT_MAX) {
    throw new RequestError(`promptText must be 1 to ${PROMPT_TEXT_MAX} characters, not ${input.promptText.length}`);
  }
  if (input.promptImage.length > DATA_URI_MAX) {
    throw new RequestError(`promptImage is ${input.promptImage.length} characters; Runway takes up to ${DATA_URI_MAX}`);
  }
  return {
    model: input.model,
    promptImage: input.promptImage,
    promptText: input.promptText,
    ratio: RATIO,
    duration: input.duration,
    seed: input.seed,
  };
}

/** The slice of @runwayml/sdk the engine uses. `new RunwayML()` satisfies it; tests pass a fake. */
export interface CreatedTask {
  id: string;
  estimatedCost?: { credits: number };
}

export interface SucceededTask {
  id: string;
  status: "SUCCEEDED";
  output: string[];
  cost?: { credits: number };
}

export interface WaitOptions {
  timeout?: number | null;
}

/** What `imageToVideo.create()` returns: a promise of the created task, with the SDK's wait helper on it. */
export type PendingTask = PromiseLike<CreatedTask> & {
  waitForTaskOutput(options?: WaitOptions): Promise<SucceededTask>;
};

export interface RunwayClient {
  imageToVideo: {
    create(body: ImageToVideoBody, options?: { maxRetries?: number }): PendingTask;
  };
}

/**
 * The Worker path (sub-plan D): create the task and return its id; never wait (a Worker cannot
 * wait minutes; the browser polls and the Worker retrieves). maxRetries 0: the SDK sends no
 * idempotency key, so a retried POST could create and bill a second task.
 */
export async function createTask(client: RunwayClient, body: ImageToVideoBody): Promise<CreatedTask> {
  return await client.imageToVideo.create(body, { maxRetries: 0 });
}
```

- [x] **Step 6: The CLI's paid call**

**Create `engine/src/runway-node.ts`:**

```ts
/**
 * The CLI's paid call (node side): the three spend-log rows, the SDK's wait helper, the download.
 * A port of paid_call() in tools/runway/runway_gen.py (L736-L790): pre, created and final rows with
 * the studio's field names, each prefixed with a UTC time and fsynced; failures are logged and never
 * resubmitted; a timeout never cancels.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeSync, fsyncSync, closeSync } from "node:fs";
import { dirname, resolve } from "node:path";
import RunwayML, { APIConnectionError, APIError, TaskFailedError, TaskTimedOutError } from "@runwayml/sdk";
import { appendJsonl } from "./log.ts";
import { DATA_URI_MAX, EXIT_FAILED, EXIT_PENDING, RequestError, parseSpendLog, spentCredits } from "./runway.ts";
import type { ImageToVideoBody, RunwayClient, Spent, SucceededTask } from "./runway.ts";

/** Where every paid Runway call is logged, relative to the repo root (committed, as P47 chose). */
export const SPEND_LOG = "runs/runway-calls.jsonl";
export const ENDPOINT = "/image_to_video";
/** How long the CLI waits for a video task: the studio's VIDEO_TIMEOUT (L37), 30 minutes. A timeout never cancels. */
export const VIDEO_TIMEOUT_MS = 30 * 60 * 1000;

/** The real client. The SDK reads RUNWAYML_API_SECRET; the poll GETs keep the SDK's default retries. */
export function runwaySdk(): RunwayClient {
  return new RunwayML();
}

/** SHA-256 of the canonical JSON (sorted keys, no spaces, non-ASCII kept): the studio's sha256_json. */
export function sha256Json(value: unknown): string {
  const sort = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sort);
    if (v !== null && typeof v === "object") {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, sort((v as Record<string, unknown>)[k])]),
      );
    }
    return v;
  };
  return createHash("sha256").update(JSON.stringify(sort(value)), "utf8").digest("hex");
}

export function fileSha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** A local PNG as a data URI for promptImage. Refuses past Runway's size limit before any call. */
export function pngDataUri(path: string): string {
  const uri = `data:image/png;base64,${readFileSync(path).toString("base64")}`;
  if (uri.length > DATA_URI_MAX) {
    throw new RequestError(`${path} is too big to send inline (${uri.length} characters; the limit is ${DATA_URI_MAX})`);
  }
  return uri;
}

/** Append one spend-log row: UTC `time` first, then the row, fsynced (log_row). */
export function logRow(path: string, row: Record<string, unknown>): void {
  appendJsonl(path, row);
}

/** The rows in the spend log; none if it does not exist yet. */
export function readSpendLog(path: string): Record<string, unknown>[] {
  if (!existsSync(path)) return [];
  return parseSpendLog(readFileSync(path, "utf8"));
}

export function spentSoFar(path: string): Spent {
  return spentCredits(readSpendLog(path));
}

/** Fetch an output URL to `dest` (written as dest.part, fsynced, then renamed). No credentials go to the CDN. */
export async function downloadTo(url: string, dest: string): Promise<void> {
  mkdirSync(dirname(dest), { recursive: true });
  const part = `${dest}.part`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0) throw new Error("empty body");
    const fd = openSync(part, "w");
    try {
      writeSync(fd, bytes);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(part, dest);
  } finally {
    rmSync(part, { force: true });
  }
}

/** The call stopped. `code` is the exit code: 1 failed (logged, never resubmitted), 4 still running. */
export class CallStopped extends Error {
  readonly code: number;
  constructor(message: string, code: number) {
    super(message);
    this.name = "CallStopped";
    this.code = code;
  }
}

export interface PaidCallDeps {
  runway: RunwayClient;
  /** Absolute path of the spend log. */
  log: string;
  /** Absolute repo root; `out` paths are relative to it. */
  cwd: string;
  err: (line: string) => void;
  download: (url: string, dest: string) => Promise<void>;
}

export interface PaidCall {
  label: string;
  body: ImageToVideoBody;
  est: number;
  /** sha256 of the input image file (input_sha256). */
  inputSha: string;
  /** Where the clip is saved, relative to the repo root. */
  out: string;
  meta: Record<string, unknown>;
}

export interface PaidResult {
  call_id: string;
  task_id: string;
  cost_credits: number | null;
  path: string;
}

function fetchHint(tid: string, out: string): string {
  return `fetch it later (outputs live 24-48 h): tools/runway/runway.sh fetch --task ${tid} --out ${out} --log ${SPEND_LOG}`;
}

function short(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}

/**
 * Submit one image-to-video task, wait for it with the SDK helper chained on the unawaited
 * create(), download the output at once, and log pre / created / final. Never resubmits.
 */
export async function paidImageToVideo(deps: PaidCallDeps, call: PaidCall): Promise<PaidResult> {
  const callId = randomUUID().replace(/-/g, "").slice(0, 12);
  deps.err(`→ submit ${call.label} (${ENDPOINT}); our estimate: ${call.est} credits`);
  logRow(deps.log, {
    event: "pre",
    call_id: callId,
    label: call.label,
    model: call.body.model,
    endpoint: ENDPOINT,
    input_seconds: null,
    request_sha256: sha256Json(call.body),
    input_sha256: call.inputSha,
    our_estimate: call.est,
    seed: call.body.seed,
    meta: call.meta,
    out: call.out,
  });
  // No retries on the POST: the SDK sends no idempotency key, so a retry could create a second task.
  const pending = deps.runway.imageToVideo.create(call.body, { maxRetries: 0 });
  const done = pending.waitForTaskOutput({ timeout: VIDEO_TIMEOUT_MS });
  done.catch(() => {}); // a failed submit rejects this too; it is handled once, below
  let tid: string;
  let cap: number | null;
  try {
    const created = await pending;
    tid = created.id;
    cap = created.estimatedCost?.credits ?? null;
  } catch (e) {
    const status = e instanceof APIError && typeof e.status === "number" ? e.status : 0;
    logRow(deps.log, { event: "submit_error", call_id: callId, status, error: short(e) });
    if (status === 0 || e instanceof APIConnectionError) {
      deps.err("The request may have reached Runway: check the dashboard before sending it again.");
    }
    throw new CallStopped(`submit failed (${status === 0 ? "no HTTP status" : `HTTP ${status}`}): ${short(e)}`, EXIT_FAILED);
  }
  logRow(deps.log, { event: "created", call_id: callId, task_id: tid, estimated_cost_credits: cap });
  if (cap !== null && cap > call.est * 1.5) {
    deps.err(
      `note: the API's estimatedCost is ${cap} credits, well above our ${call.est}. It is a cap; the final cost.credits is what counts.`,
    );
  }
  let task: SucceededTask;
  try {
    task = await done;
  } catch (e) {
    if (e instanceof TaskFailedError) {
      const d = e.taskDetails as { status: string; cost?: { credits: number }; failure?: string; failureCode?: string };
      logRow(deps.log, {
        event: "final",
        call_id: callId,
        task_id: tid,
        status: d.status,
        cost_credits: d.cost?.credits ?? null,
        failure: d.failure ?? null,
        failure_code: d.failureCode ?? null,
        output_path: null,
        output_paths: [],
      });
      deps.err(
        `task ${tid} ${d.status}: ${d.failure ?? "no reason given"} [${d.failureCode ?? "no code"}]. Moderation failures are billed; credits are not refunded for SAFETY.INPUT.* failures. Not resubmitted.`,
      );
      throw new CallStopped(`task ${tid} ${d.status}`, EXIT_FAILED);
    }
    if (e instanceof TaskTimedOutError) {
      logRow(deps.log, { event: "timeout", call_id: callId, task_id: tid, waited_seconds: VIDEO_TIMEOUT_MS / 1000 });
      deps.err(`task ${tid} still running after ${VIDEO_TIMEOUT_MS / 1000}s; NOT cancelled. ${fetchHint(tid, call.out)}`);
      throw new CallStopped(`task ${tid} still running`, EXIT_PENDING);
    }
    const status = e instanceof APIError && typeof e.status === "number" ? e.status : null;
    logRow(deps.log, { event: "poll_error", call_id: callId, task_id: tid, status, error: short(e) });
    deps.err(`polling task ${tid} failed (${short(e).slice(0, 200)}); the task is NOT cancelled and may still be running. ${fetchHint(tid, call.out)}`);
    throw new CallStopped(`polling task ${tid} failed`, EXIT_PENDING);
  }
  const row: Record<string, unknown> = {
    event: "final",
    call_id: callId,
    task_id: tid,
    status: task.status,
    cost_credits: task.cost?.credits ?? null,
    failure: null,
    failure_code: null,
    output_path: null,
    output_paths: [],
  };
  const url = task.output[0];
  let failure: string | null = url === undefined ? "no output URL" : null;
  if (url !== undefined) {
    try {
      await deps.download(url, resolve(deps.cwd, call.out));
      row.output_path = call.out;
      row.output_paths = [call.out];
    } catch (e) {
      failure = short(e).slice(0, 300);
    }
  }
  if (failure !== null) {
    // The task is paid for: keep the row and the id, then stop loudly.
    row.download_error = failure;
    logRow(deps.log, row);
    deps.err(`task ${tid} succeeded but the download failed (${failure}); ${fetchHint(tid, call.out)}`);
    throw new CallStopped(`download failed for task ${tid}`, EXIT_FAILED);
  }
  logRow(deps.log, row);
  return { call_id: callId, task_id: tid, cost_credits: task.cost?.credits ?? null, path: call.out };
}
```

- [x] **Step 7: Hold the Worker boundary for `runway.ts`**

**In `engine/test/boundary.test.ts`, replace:**

```ts
const WORKER_BOUND = ["schema", "ledger", "apply", "arbiter", "laws", "banned", "world-core"];
```

**with:**

```ts
const WORKER_BOUND = ["schema", "ledger", "apply", "arbiter", "laws", "banned", "world-core", "runway"];
```

- [x] **Step 8: Run them to see them pass**

```bash
cd engine && npx vitest run test/runway.test.ts test/boundary.test.ts; cd ..
```

Expected: PASS, 2 files, 37 tests.

- [x] **Step 9: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add package-lock.json engine/package.json engine/src/runway.ts engine/src/runway-node.ts engine/test/fake-runway.ts engine/test/runway.test.ts engine/test/boundary.test.ts
git commit -m "Engine: Runway client with the studio's spend guard, spend-log rows and a 7,000-credit hard stop" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: 161 passed, 1 skipped; `p02-scan: clean`.

---

## Task 2: Frames and the chain (master plan 3.3)

**Run: Sonnet 5.5 · high · subagent**

**Files:**
- Create: `engine/test/fixtures/clip-2s.mp4`, `engine/src/frames.ts`, `engine/test/frames.test.ts`, `engine/src/chain.ts`, `engine/test/chain.test.ts`
- Modify: `engine/test/boundary.test.ts`

- [x] **Step 1: Make the fixture clip** (2 s, 128×72, 24 fps; about 10 KB)

```bash
ffmpeg -v error -y -f lavfi -i testsrc=size=128x72:rate=24 -t 2 -pix_fmt yuv420p -c:v libx264 -g 12 -an -map_metadata -1 engine/test/fixtures/clip-2s.mp4
ls -l engine/test/fixtures/clip-2s.mp4
```

Expected: a file of roughly 10,000 bytes (under 20,000).

- [x] **Step 2: Write the failing frames tests**

**Create `engine/test/frames.test.ts`:**

```ts
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FrameError, cropGenesis, firstFrame, lastFrame } from "../src/frames.ts";

const CLIP = fileURLToPath(new URL("./fixtures/clip-2s.mp4", import.meta.url));
const GENESIS = fileURLToPath(new URL("../../world/frames/genesis.png", import.meta.url));
// The StillDrawn public release's panel (MEDIA.md). Outside this repo; the byte test skips without it.
const PANEL = process.env.OWD_GENESIS_PANEL ?? join(homedir(), "projects/stilldrawn/dataset/panels/est-line-2.png");

/** md5 of the decoded pixels (rgb24), so a PNG and a video frame compare by content, not by encoding. */
function pixels(input: string, filter?: string): string {
  const vf = filter ? ["-vf", filter] : [];
  return execFileSync("ffmpeg", ["-v", "error", "-i", input, ...vf, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "md5", "-"], { encoding: "utf8" }).trim();
}

function size(path: string): string {
  return execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path], { encoding: "utf8" }).trim();
}

const tmp = () => mkdtempSync(join(tmpdir(), "owd-frames-"));

describe("the fixture clip", () => {
  it("is 2 s of 128×72 at 24 fps (48 frames) and stays tiny", () => {
    const n = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", CLIP], { encoding: "utf8" }).trim();
    expect(n).toBe("48");
    expect(size(CLIP)).toBe("128,72");
    expect(readFileSync(CLIP).length).toBeLessThan(20_000);
  });
});

describe("lastFrame", () => {
  it("writes the clip's last frame (frame 47 of 48) as a PNG", async () => {
    const out = join(tmp(), "frames/last.png");
    await lastFrame(CLIP, out);
    expect(readFileSync(out).subarray(1, 4).toString()).toBe("PNG");
    expect(pixels(out)).toBe(pixels(CLIP, "select=eq(n\\,47)"));
    expect(pixels(out)).not.toBe(pixels(CLIP, "select=eq(n\\,46)"));
  });

  it("throws FrameError for a file that is not a video", async () => {
    const dir = tmp();
    writeFileSync(join(dir, "x.mp4"), "not a video");
    await expect(lastFrame(join(dir, "x.mp4"), join(dir, "x.png"))).rejects.toBeInstanceOf(FrameError);
  });
});

describe("firstFrame", () => {
  it("writes the clip's first frame (the poster)", async () => {
    const out = join(tmp(), "poster.png");
    await firstFrame(CLIP, out);
    expect(pixels(out)).toBe(pixels(CLIP, "select=eq(n\\,0)"));
  });
});

describe("cropGenesis", () => {
  it("centre-crops a 1344×768 image to 1280×720 with no scaling", async () => {
    const dir = tmp();
    const src = join(dir, "src.png");
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=size=1344x768", "-frames:v", "1", src]);
    await cropGenesis(src, join(dir, "out.png"));
    expect(size(join(dir, "out.png"))).toBe("1280,720");
    expect(pixels(join(dir, "out.png"))).toBe(pixels(src, "crop=1280:720:32:24"));
  });

  it.skipIf(!existsSync(PANEL))("reproduces world/frames/genesis.png byte for byte from the StillDrawn panel", async () => {
    const out = join(tmp(), "genesis.png");
    await cropGenesis(PANEL, out);
    const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
    expect(sha(out)).toBe(sha(GENESIS));
    expect(sha(GENESIS)).toBe("f7ee27341e704f48c61e5d3ec570d56992cde585abdd3db9a844d25c587bf753");
  });
});
```

- [x] **Step 3: Run them to see them fail**

```bash
cd engine && npx vitest run test/frames.test.ts; cd ..
```

Expected: FAIL, "Cannot find module '../src/frames.ts'".

- [x] **Step 4: The ffmpeg helpers**

**Create `engine/src/frames.ts`:**

```ts
/**
 * ffmpeg on the node side: the genesis crop, a clip's last frame (the lane's next first frame)
 * and its first frame (the page's poster). Each is one ffmpeg command; nothing is scaled.
 */
import { execFile } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** The crop MEDIA.md records for the genesis frame: centre, no scaling, 1344×768 to 1280×720. */
export const GENESIS_CROP = "crop=1280:720:(in_w-1280)/2:(in_h-720)/2";
/** How far before the end the last frame is read: about one frame at 24 fps. */
export const LAST_FRAME_SSEOF = "-0.05";

export class FrameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FrameError";
  }
}

async function ffmpeg(args: string[], out: string): Promise<void> {
  mkdirSync(dirname(out), { recursive: true });
  try {
    await run("ffmpeg", ["-v", "error", "-y", ...args, out]);
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { stderr?: string };
    if (err.code === "ENOENT") throw new FrameError("ffmpeg is not on PATH (brew install ffmpeg)");
    throw new FrameError(`ffmpeg failed for ${out}: ${(err.stderr ?? err.message).trim().slice(0, 300)}`);
  }
  let size = 0;
  try {
    size = statSync(out).size;
  } catch {
    size = 0;
  }
  if (size === 0) throw new FrameError(`ffmpeg wrote nothing to ${out}`);
}

/** The genesis crop, exactly the command in MEDIA.md (the test pins the bytes to world/frames/genesis.png). */
export function cropGenesis(src: string, out: string): Promise<void> {
  return ffmpeg(["-i", src, "-vf", GENESIS_CROP], out);
}

/** The clip's last frame as a PNG: seek to 0.05 s before the end, take one frame. */
export function lastFrame(clip: string, out: string): Promise<void> {
  return ffmpeg(["-sseof", LAST_FRAME_SSEOF, "-i", clip, "-frames:v", "1"], out);
}

/** The clip's first frame as a PNG (the poster). */
export function firstFrame(clip: string, out: string): Promise<void> {
  return ffmpeg(["-i", clip, "-frames:v", "1"], out);
}
```

- [x] **Step 5: Run them to see them pass**

```bash
cd engine && npx vitest run test/frames.test.ts; cd ..
```

Expected: PASS, 6 tests (5 where the StillDrawn panel is absent: the byte test skips).

- [x] **Step 6: Write the failing chain tests**

**Create `engine/test/chain.test.ts`:**

```ts
import { describe, expect, it } from "vitest";
import { PlanError, nodeStatus, planRender, recordRender, seedFor } from "../src/chain.ts";
import type { Kind, LaneName } from "../src/chain.ts";
import { nodeOf } from "../src/graph.ts";
import { ledger } from "../src/ledger.ts";
import { World } from "../src/schema.ts";
import type { World as WorldT } from "../src/schema.ts";
import { threeWishes } from "./build.ts";

/** Render one lane slot with a made-up task and its estimate as the cost. */
function render(w: WorldT, node: string, lane: LaneName, kind: Kind, regen = false, credits?: number): WorldT {
  const plan = planRender(w, node, lane, kind, regen);
  return recordRender(w, plan, { task_id: `t-${node}-${lane}-${kind}-${plan.regen}`, credits: credits ?? plan.seconds * 12 });
}

function both(w: WorldT, node: string, kind: Kind): WorldT {
  return render(render(w, node, "wished", kind), node, "billed", kind);
}

describe("planRender", () => {
  it("plans the first node's probe from the genesis frame: 2 s Gen-4.5, regen 0, the grant's prompt on the wished lane", () => {
    const w = threeWishes();
    const p = planRender(w, "n001", "wished", "probe", false);
    expect(p).toEqual({
      node: "n001",
      lane: "wished",
      kind: "probe",
      model: "gen4.5",
      seconds: 2,
      seed: seedFor("n001", 0),
      regen: 0,
      frameIn: "world/frames/genesis.png",
      promptText: nodeOf(w, "n001").arbiter.grant.prompt,
      clip: "world/clips/n001-wished-probe-0.mp4",
      frameOut: "world/frames/n001-wished-probe-0-last.png",
    });
  });

  it("uses the price's prompt on the billed lane, and the pair shares one seed", () => {
    const w = threeWishes();
    const wished = planRender(w, "n001", "wished", "probe", false);
    const billed = planRender(w, "n001", "billed", "probe", false);
    expect(billed.promptText).toBe(nodeOf(w, "n001").arbiter.price.prompt);
    expect(billed.seed).toBe(wished.seed);
  });

  it("a final is 5 s and needs the lane's probe first", () => {
    const w = threeWishes();
    expect(() => planRender(w, "n001", "wished", "final", false)).toThrow(PlanError);
    const p = planRender(render(w, "n001", "wished", "probe"), "n001", "wished", "final", false);
    expect(p.seconds).toBe(5);
    expect(p.frameIn).toBe("world/frames/genesis.png");
    expect(p.seed).toBe(seedFor("n001", 0)); // the probe previews the final: same seed
  });

  it("round 1: a probe chains from the parent's probe last frame, lane by lane", () => {
    let w = threeWishes();
    expect(() => planRender(w, "n002", "wished", "probe", false)).toThrow("render n001's probe on the wished lane first");
    w = render(w, "n001", "wished", "probe");
    expect(planRender(w, "n002", "wished", "probe", false).frameIn).toBe("world/frames/n001-wished-probe-0-last.png");
    expect(() => planRender(w, "n002", "billed", "probe", false)).toThrow(PlanError);
  });

  it("round 2: a final re-chains from the parent's final last frame, never its probe", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = render(w, "n002", "wished", "probe", true); // a re-probe is fine (Gate P)
    expect(() => planRender(w, "n002", "wished", "final", false)).toThrow("render n001's final on the wished lane first");
    w = both(w, "n001", "final");
    expect(nodeOf(w, "n001").lanes.wished.frame_out).toBe("world/frames/n001-wished-final-0-last.png");
    expect(planRender(w, "n002", "wished", "final", false).frameIn).toBe("world/frames/n001-wished-final-0-last.png");
  });

  it("a fork's first node starts from its from_node's lane frames", () => {
    let w = threeWishes(); // b1 opens at n002 with n003
    w = both(both(w, "n001", "probe"), "n002", "probe");
    expect(nodeOf(w, "n003").branch).toBe("b1");
    expect(planRender(w, "n003", "billed", "probe", false).frameIn).toBe("world/frames/n002-billed-probe-0-last.png");
  });

  it("a filled slot needs --regen, and an empty one refuses it", () => {
    const w = render(threeWishes(), "n001", "wished", "probe");
    expect(() => planRender(w, "n001", "wished", "probe", false)).toThrow("needs --regen and --reason");
    expect(() => planRender(w, "n001", "billed", "probe", true)).toThrow("no probe on the billed lane to regenerate");
  });

  it("a regeneration increments regen, changes the seed and the file names", () => {
    const w = render(threeWishes(), "n001", "wished", "probe");
    const p = planRender(w, "n001", "wished", "probe", true);
    expect(p.regen).toBe(1);
    expect(p.seed).toBe(seedFor("n001", 1));
    expect(p.seed).not.toBe(seedFor("n001", 0));
    expect(p.clip).toBe("world/clips/n001-wished-probe-1.mp4");
  });

  it("refuses to regenerate a final once a child has chained its own final from it", () => {
    let w = both(both(threeWishes(), "n001", "probe"), "n002", "probe");
    w = both(both(w, "n001", "final"), "n002", "final");
    expect(() => planRender(w, "n001", "wished", "final", true)).toThrow("n002 already chains a final from n001's wished lane");
    expect(planRender(w, "n002", "wished", "final", true).regen).toBe(1);
  });
});

describe("recordRender", () => {
  it("keeps Clip.credits cumulative per slot across regenerations (decision 15)", () => {
    let w = render(threeWishes(), "n001", "wished", "probe", false, 24);
    w = render(w, "n001", "wished", "probe", true, 24);
    const clip = nodeOf(w, "n001").lanes.wished.probe;
    expect(clip).toMatchObject({ regen: 1, credits: 48, seconds: 2, model: "gen4.5", task_id: "t-n001-wished-probe-1" });
    expect(ledger(w, "trunk").credits).toBe(48);
  });

  it("moves frame_in and frame_out with each render; a probe after the final leaves them on the final", () => {
    let w = render(threeWishes(), "n001", "wished", "probe");
    expect(nodeOf(w, "n001").lanes.wished).toMatchObject({
      frame_in: "world/frames/genesis.png",
      frame_out: "world/frames/n001-wished-probe-0-last.png",
    });
    w = render(w, "n001", "wished", "final");
    w = render(w, "n001", "wished", "probe", true);
    expect(nodeOf(w, "n001").lanes.wished.frame_out).toBe("world/frames/n001-wished-final-0-last.png");
  });

  it("status runs unrendered -> probed -> final, both lanes counting", () => {
    let w = threeWishes();
    expect(nodeOf(w, "n001").status).toBe("unrendered");
    w = render(w, "n001", "wished", "probe");
    expect(nodeOf(w, "n001").status).toBe("unrendered");
    w = render(w, "n001", "billed", "probe");
    expect(nodeOf(w, "n001").status).toBe("probed");
    w = render(w, "n001", "wished", "final");
    expect(nodeOf(w, "n001").status).toBe("probed");
    w = render(w, "n001", "billed", "final");
    expect(nodeStatus(nodeOf(w, "n001"))).toBe("final");
    expect(nodeOf(w, "n001").status).toBe("final");
  });

  it("the result still validates against World and leaves other nodes alone", () => {
    const before = threeWishes();
    const after = both(before, "n001", "probe");
    expect(() => World.parse(after)).not.toThrow();
    expect(after.nodes[1]).toBe(before.nodes[1]);
  });
});

describe("seedFor", () => {
  it("is a fixed 32-bit value per node and regeneration", () => {
    for (const [n, r] of [["n001", 0], ["n010", 3], ["n999", 99]] as const) {
      const s = seedFor(n, r);
      expect(Number.isInteger(s) && s >= 0 && s <= 4294967295).toBe(true);
      expect(seedFor(n, r)).toBe(s);
    }
    expect(seedFor("n001", 0)).not.toBe(seedFor("n002", 0));
    expect(seedFor("n001", 0)).toBe(1025600226); // FNV-1a over "n001:0": pinned, so seeds never drift
  });
});
```

- [x] **Step 7: Run them to see them fail**

```bash
cd engine && npx vitest run test/chain.test.ts; cd ..
```

Expected: FAIL, "Cannot find module '../src/chain.ts'".

- [x] **Step 8: The chain planner**

**Create `engine/src/chain.ts`:**

```ts
/**
 * Plans the next render for a node and a lane, and records a finished one. Pure (no node:*, no
 * process). Each lane chains by its own last frame:
 * - round 1 (probes): a node's probe starts from its parent's frame_out on that lane, which is the
 *   parent's probe last frame (the parent has no final yet);
 * - round 2 (finals): a node's final starts from its parent's final last frame, so the finals
 *   re-chain on finals as each one lands. A lane's frame_out is its final's last frame once it has
 *   a final, else its probe's.
 * A fork's first node has its from_node as parent (apply.ts), so a branch starts from the fork
 * point's lane frames. The first node starts from the genesis frame. D10: at_seconds is playback
 * only; it never reaches Runway.
 */
import { nodeOf } from "./graph.ts";
import type { Clip, Lane, Node, World } from "./schema.ts";
import type { VideoModel } from "./runway.ts";

export type LaneName = "wished" | "billed";
export type Kind = "probe" | "final";
export const LANES: readonly LaneName[] = ["wished", "billed"];

/** A probe is 2 s and a final 5 s, both Gen-4.5 (D12; P20's finding keeps Gen-4 Turbo for room drafts only). */
export const SECONDS: Record<Kind, number> = { probe: 2, final: 5 };
export const RENDER_MODEL: VideoModel = "gen4.5";

/** The next render cannot be planned as asked. The CLI exits 2. */
export class PlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanError";
  }
}

/**
 * One seed per node and regeneration, shared by both lanes and by the probe and the final (so the
 * probe previews the final): FNV-1a 32-bit over "<node>:<regen>". Inside Runway's 0..4294967295.
 */
export function seedFor(nodeId: string, regen: number): number {
  let h = 0x811c9dc5;
  for (const ch of `${nodeId}:${regen}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function clipPath(nodeId: string, lane: LaneName, kind: Kind, regen: number): string {
  return `world/clips/${nodeId}-${lane}-${kind}-${regen}.mp4`;
}

export function lastFramePath(nodeId: string, lane: LaneName, kind: Kind, regen: number): string {
  return `world/frames/${nodeId}-${lane}-${kind}-${regen}-last.png`;
}

export interface RenderPlan {
  node: string;
  lane: LaneName;
  kind: Kind;
  model: VideoModel;
  seconds: number;
  seed: number;
  regen: number;
  /** The frame this render starts from (repo-relative). */
  frameIn: string;
  /** wished: the grant's prompt; billed: the price's. */
  promptText: string;
  /** Where the clip and its last frame go (repo-relative). */
  clip: string;
  frameOut: string;
}

/** The frame a lane's next render starts from, or a PlanError naming what to render first. */
function frameIn(world: World, node: Node, lane: LaneName, kind: Kind): string {
  if (node.parent === null) return world.genesis.frame;
  const parent = nodeOf(world, node.parent);
  const pl = parent.lanes[lane];
  if (kind === "final" && !pl.final) {
    throw new PlanError(`render ${parent.id}'s final on the ${lane} lane first: a final chains from its parent's final`);
  }
  if (pl.frame_out === undefined) {
    throw new PlanError(`render ${parent.id}'s probe on the ${lane} lane first: ${node.id} chains from its last frame`);
  }
  return pl.frame_out;
}

/**
 * Plan one lane's next clip. A filled slot needs `regen` (which increments its count); an empty
 * slot refuses it. A final needs the lane's probe first (D12). A final's regeneration is refused
 * once a child has chained its own final from this lane, since that final would be orphaned.
 * Probes are previews: a probe may be regenerated after its children's probes (Gate P re-probes).
 */
export function planRender(world: World, nodeId: string, lane: LaneName, kind: Kind, regen: boolean): RenderPlan {
  const node = nodeOf(world, nodeId);
  const slot = node.lanes[lane][kind];
  if (slot && !regen) {
    throw new PlanError(`${nodeId} already has a ${kind} on the ${lane} lane; a new one needs --regen and --reason`);
  }
  if (!slot && regen) {
    throw new PlanError(`${nodeId} has no ${kind} on the ${lane} lane to regenerate`);
  }
  if (kind === "final" && !node.lanes[lane].probe) {
    throw new PlanError(`${nodeId} needs its probe on the ${lane} lane before its final (D12)`);
  }
  if (regen && kind === "final") {
    const child = world.nodes.find((n) => n.parent === nodeId && n.lanes[lane].final !== undefined);
    if (child) {
      throw new PlanError(`${child.id} already chains a final from ${nodeId}'s ${lane} lane; regenerating ${nodeId}'s final would orphan it`);
    }
  }
  const n = slot ? slot.regen + 1 : 0;
  const promptText = lane === "wished" ? node.arbiter.grant.prompt : node.arbiter.price.prompt;
  return {
    node: nodeId,
    lane,
    kind,
    model: RENDER_MODEL,
    seconds: SECONDS[kind],
    seed: seedFor(nodeId, n),
    regen: n,
    frameIn: frameIn(world, node, lane, kind),
    promptText,
    clip: clipPath(nodeId, lane, kind, n),
    frameOut: lastFramePath(nodeId, lane, kind, n),
  };
}

/** unrendered -> probed (both lanes have a probe or a final) -> final (both lanes have a final). */
export function nodeStatus(node: Node): Node["status"] {
  const { wished, billed } = node.lanes;
  if (wished.final && billed.final) return "final";
  if ((wished.probe || wished.final) && (billed.probe || billed.final)) return "probed";
  return "unrendered";
}

export interface Rendered {
  task_id: string;
  /** cost.credits from the task; the estimate when Runway gave none. */
  credits: number;
}

/**
 * Pure. Puts the clip in its slot (credits cumulative per slot: the slot's earlier credits plus
 * this call's, sub-plan A decision 15), and recomputes the status. frame_in and frame_out follow the
 * lane's newest render, except that a probe made after the lane's final leaves both on the final.
 */
export function recordRender(world: World, plan: RenderPlan, done: Rendered): World {
  const nodes = world.nodes.map((n) => {
    if (n.id !== plan.node) return n;
    const lane = n.lanes[plan.lane];
    const clip: Clip = {
      path: plan.clip,
      task_id: done.task_id,
      model: plan.model,
      seconds: plan.seconds,
      seed: plan.seed,
      credits: (lane[plan.kind]?.credits ?? 0) + done.credits,
      regen: plan.regen,
    };
    const keepsFinal = plan.kind === "probe" && lane.final !== undefined;
    const next: Lane = {
      ...lane,
      frame_in: keepsFinal ? lane.frame_in : plan.frameIn,
      [plan.kind]: clip,
      frame_out: keepsFinal && lane.frame_out !== undefined ? lane.frame_out : plan.frameOut,
    };
    const updated: Node = { ...n, lanes: { ...n.lanes, [plan.lane]: next } };
    return { ...updated, status: nodeStatus(updated) };
  });
  return { ...world, nodes };
}
```

- [x] **Step 9: Hold the Worker boundary for `chain.ts`**

**In `engine/test/boundary.test.ts`, replace:**

```ts
const WORKER_BOUND = ["schema", "ledger", "apply", "arbiter", "laws", "banned", "world-core", "runway"];
```

**with:**

```ts
const WORKER_BOUND = ["schema", "ledger", "apply", "arbiter", "laws", "banned", "world-core", "runway", "chain"];
```

- [x] **Step 10: Run them to see them pass**

```bash
cd engine && npx vitest run test/chain.test.ts test/boundary.test.ts; cd ..
```

Expected: PASS, 2 files, 16 tests.

- [x] **Step 11: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/test/fixtures/clip-2s.mp4 engine/src/frames.ts engine/test/frames.test.ts engine/src/chain.ts engine/test/chain.test.ts engine/test/boundary.test.ts
git commit -m "Engine: ffmpeg frames (genesis crop, last and first frame) and the chain planner" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

Expected: 181 passed, 1 skipped; `p02-scan: clean`.

---

## Task 3: CLI `render`, `eval` and `export` (master plan 3.4)

**Run: Sonnet 5.5 · high · subagent**

**Files:**
- Modify: `engine/src/cli.ts`, `engine/test/cli.test.ts`
- Create: `engine/test/render-cli.test.ts`

- [x] **Step 1: Give the existing CLI tests the two new dependencies**

**In `engine/test/cli.test.ts`, replace:**

```ts
    loadBanned: () => BANNED,
    interactive: true,
    ...over,
```

**with:**

```ts
    loadBanned: () => BANNED,
    interactive: true,
    runway: () => {
      throw new Error("no Runway call in these tests");
    },
    download: async () => {
      throw new Error("no download in these tests");
    },
    ...over,
```

- [x] **Step 2: Write the failing tests**

**Create `engine/test/render-cli.test.ts`:**

```ts
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadBannedFromEnv } from "../src/banned-node.ts";
import { seedFor } from "../src/chain.ts";
import { EVAL_PROMPT, main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { nodeOf } from "../src/graph.ts";
import { downloadTo } from "../src/runway-node.ts";
import { World } from "../src/schema.ts";
import type { World as WorldT } from "../src/schema.ts";
import { parseWorld, serializeWorld } from "../src/world-core.ts";
import { saveWorld } from "../src/world-store.ts";
import { echoClient } from "./fake-client.ts";
import { dataUrl, fakeRunway } from "./fake-runway.ts";
import type { FakeRunway, Outcome } from "./fake-runway.ts";
import { BANNED, clock } from "./fixtures.ts";
import { threeWishes } from "./build.ts";

const GENESIS = fileURLToPath(new URL("../../world/frames/genesis.png", import.meta.url));
const CLIP = readFileSync(fileURLToPath(new URL("./fixtures/clip-2s.mp4", import.meta.url)));
const OK = (cost = 24): Outcome => ({ kind: "ok", output: [dataUrl(CLIP)], cost, estimated: cost });

async function setup(outcomes: Outcome[] = [], world: WorldT | null = threeWishes(), over: Partial<CliDeps> = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-render-"));
  mkdirSync(join(cwd, "world/frames"), { recursive: true });
  copyFileSync(GENESIS, join(cwd, "world/frames/genesis.png"));
  if (world) await saveWorld(join(cwd, "world/world.json"), world);
  const rw: FakeRunway = fakeRunway(outcomes);
  let built = 0;
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => echoClient(),
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm: async () => {},
    loadBanned: () => BANNED,
    interactive: true,
    runway: () => {
      built += 1;
      return rw;
    },
    download: (url, dest) => downloadTo(url, dest),
    ...over,
  };
  const read = () => parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8"));
  const rows = () =>
    existsSync(join(cwd, "runs/runway-calls.jsonl"))
      ? readFileSync(join(cwd, "runs/runway-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>)
      : [];
  return { cwd, rw, out, err, deps, read, rows, built: () => built };
}

const RENDER = ["render", "n001", "--probe"];

describe("engine render: the spend guard", () => {
  it("prints the estimate and refuses without --yes (exit 3); no client is built", async () => {
    const t = await setup();
    expect(await main(RENDER, t.deps)).toBe(3);
    expect(t.err).toEqual([
      "render n001 probe (wished + billed: 2 × 2 s gen4.5): estimate ~48 credits (≈ $0.48)",
      "Refusing to spend without --yes. Show Aaron the estimate; re-run with --yes after his go.",
    ]);
    expect(t.built()).toBe(0);
    expect(t.rows()).toEqual([]);
  });

  it("refuses over --max-credits, and defaults it to 400", async () => {
    const t = await setup();
    expect(await main([...RENDER, "--yes", "--max-credits", "40"], t.deps)).toBe(3);
    expect(t.err[1]).toBe("Refusing: the estimate is over --max-credits 40.");
    expect(await main([...RENDER, "--yes", "--max-credits", "nope"], t.deps)).toBe(2);
    expect(t.built()).toBe(0);
  });

  it("refuses a run that would pass the 7,000-credit hard stop, counting finals and reserving open calls", async () => {
    const t = await setup([OK(), OK()]);
    mkdirSync(join(t.cwd, "runs"));
    const log = [
      { event: "pre", call_id: "a", our_estimate: 6000 },
      { event: "final", call_id: "a", cost_credits: 5900 },
      { event: "pre", call_id: "b", our_estimate: 1060 }, // no final yet: held at its estimate
    ];
    writeFileSync(join(t.cwd, "runs/runway-calls.jsonl"), log.map((r) => JSON.stringify(r)).join("\n") + "\n");
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(3);
    expect(t.err[1]).toBe(
      "Refusing: 6960 credits are already logged in runs/runway-calls.jsonl; this estimate would take the total to 7008, past the hard stop of 7000.",
    );
    expect(t.built()).toBe(0);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(0); // 6984: inside
  });

  it("refuses when the spend log cannot be read", async () => {
    const t = await setup();
    mkdirSync(join(t.cwd, "runs"));
    writeFileSync(join(t.cwd, "runs/runway-calls.jsonl"), "{not json\n");
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("line 1 is not valid JSON. The hard stop cannot be checked");
  });

  it("needs the banned list (exit 3 when OWD_BANNED_FILE is unset), before the --yes check", async () => {
    for (const argv of [[...RENDER, "--yes"], ["eval", "--yes"], ["export"]]) {
      const t = await setup([], threeWishes(), { loadBanned: () => loadBannedFromEnv({}) });
      expect(await main(argv, t.deps)).toBe(3);
      expect(t.err.join("\n")).toContain("OWD_BANNED_FILE is not set");
      expect(t.built()).toBe(0);
    }
  });

  it("scans each prompt before any call and never prints the word", async () => {
    const w = threeWishes();
    const n1 = w.nodes[0];
    if (!n1) throw new Error("fixture");
    const bad: WorldT = {
      ...w,
      nodes: [{ ...n1, arbiter: { ...n1.arbiter, price: { ...n1.arbiter.price, prompt: "The sky turns zebrafoo grey. No text on screen." } } }, ...w.nodes.slice(1)],
    };
    const t = await setup([OK(), OK()], bad);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(3);
    expect(t.err.join("\n")).toContain("the billed prompt for n001 uses a word the project keeps out; no call was made");
    expect(t.err.join("\n")).not.toContain("zebrafoo");
    expect(t.built()).toBe(0);
  });
});

describe("engine render: a probe on both lanes", () => {
  it("renders both lanes from the genesis frame, logs six rows, downloads, extracts last frames and saves the world", async () => {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    const w = t.read();
    const n = nodeOf(w, "n001");
    expect(n.status).toBe("probed");
    for (const lane of ["wished", "billed"] as const) {
      const l = n.lanes[lane];
      expect(l.probe).toEqual({
        path: `world/clips/n001-${lane}-probe-0.mp4`,
        task_id: lane === "wished" ? "task-1" : "task-2",
        model: "gen4.5",
        seconds: 2,
        seed: seedFor("n001", 0),
        credits: 24,
        regen: 0,
      });
      expect(l.frame_in).toBe("world/frames/genesis.png");
      expect(l.frame_out).toBe(`world/frames/n001-${lane}-probe-0-last.png`);
      expect(readFileSync(join(t.cwd, l.probe?.path ?? ""))).toEqual(CLIP);
      expect(existsSync(join(t.cwd, l.frame_out ?? ""))).toBe(true);
    }
    const [wished, billed] = t.rw.creates;
    expect(wished?.body).toMatchObject({ model: "gen4.5", ratio: "1280:720", duration: 2, seed: seedFor("n001", 0), promptText: n.arbiter.grant.prompt });
    expect(billed?.body).toMatchObject({ seed: seedFor("n001", 0), promptText: n.arbiter.price.prompt });
    expect(wished?.body.promptImage).toBe(`data:image/png;base64,${readFileSync(GENESIS).toString("base64")}`);
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final", "pre", "created", "final"]);
    expect(t.rows()[0]).toMatchObject({
      label: "render:n001:wished:probe:0",
      our_estimate: 24,
      meta: { node: "n001", lane: "wished", kind: "probe", regen: 0, frame_in: "world/frames/genesis.png" },
      out: "world/clips/n001-wished-probe-0.mp4",
    });
    expect(t.out.join("\n")).toContain("n001: probed");
    expect(t.out.join("\n")).toContain("credits 48");
  });

  it("--lane wished renders one lane; the node stays unrendered until both have clips", async () => {
    const t = await setup([OK()]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(0);
    expect(t.rw.creates).toHaveLength(1);
    expect(nodeOf(t.read(), "n001").status).toBe("unrendered");
    expect(await main([...RENDER, "--lane", "sideways", "--yes"], t.deps)).toBe(2);
  });

  it("chains the next node from the last frames, and a final needs the parent's final", async () => {
    const t = await setup([OK(), OK(), OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main(["render", "n002", "--probe", "--yes"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n002").lanes.billed.frame_in).toBe("world/frames/n001-billed-probe-0-last.png");
    expect(await main(["render", "n002", "--final", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("render n001's final on the wished lane first");
  });

  it("asks for exactly one of --probe or --final", async () => {
    const t = await setup();
    expect(await main(["render", "n001", "--yes"], t.deps)).toBe(2);
    expect(await main(["render", "n001", "--probe", "--final", "--yes"], t.deps)).toBe(2);
    expect(await main(["render", "n404", "--probe", "--yes"], t.deps)).toBe(2);
  });

  it("exits 1 with no world", async () => {
    const t = await setup([], null);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(1);
  });
});

describe("engine render: regenerations, failures and repeats", () => {
  it("a regen needs --reason, which goes into the spend log's meta; credits add up per slot", async () => {
    const t = await setup([OK(), OK(), OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(2);
    expect(await main([...RENDER, "--regen", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("--regen needs --reason");
    expect(await main([...RENDER, "--regen", "--reason", "text appeared on the sign", "--yes"], t.deps)).toBe(0);
    const probe = nodeOf(t.read(), "n001").lanes.wished.probe;
    expect(probe).toMatchObject({ regen: 1, credits: 48, path: "world/clips/n001-wished-probe-1.mp4", seed: seedFor("n001", 1) });
    expect(t.rows()[6]).toMatchObject({ event: "pre", meta: { regen: 1, reason: "text appeared on the sign" } });
  });

  it("a failed task leaves the slot unrendered, logs the failure, stops before the other lane and is never resubmitted", async () => {
    const t = await setup([{ kind: "failed", failure: "Output flagged", failureCode: "SAFETY.OUTPUT.VIDEO", cost: 24 }, OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(1);
    expect(t.rw.creates).toHaveLength(1);
    const n = nodeOf(t.read(), "n001");
    expect(n.status).toBe("unrendered");
    expect(n.lanes.wished.probe).toBeUndefined();
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final"]);
    expect(t.rows()[2]).toMatchObject({ status: "FAILED", failure: "Output flagged", failure_code: "SAFETY.OUTPUT.VIDEO", cost_credits: 24 });
    expect(t.err.join("\n")).toContain("the slot stays as it was in world.json");
  });

  it("sending a slot again after a failure needs --reason", async () => {
    const t = await setup([{ kind: "failed", failure: "x", cost: 24 }, OK(), OK()]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(1);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(2);
    expect(t.err.at(-1)).toContain("was already sent once");
    expect(await main([...RENDER, "--lane", "wished", "--reason", "moderation false positive", "--yes"], t.deps)).toBe(0);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe?.regen).toBe(0);
  });

  it("a timeout exits 4 and leaves the slot as it was", async () => {
    const t = await setup([{ kind: "timeout" }]);
    expect(await main([...RENDER, "--lane", "wished", "--yes"], t.deps)).toBe(4);
    expect(nodeOf(t.read(), "n001").lanes.wished.probe).toBeUndefined();
  });
});

describe("engine eval", () => {
  it("prints its estimate and refuses without --yes", async () => {
    const t = await setup();
    expect(await main(["eval"], t.deps)).toBe(3);
    expect(t.err[0]).toBe("eval (one 2 s gen4.5 probe on the genesis frame): estimate ~24 credits (≈ $0.24)");
    expect(t.built()).toBe(0);
  });

  it("one 2 s Gen-4.5 probe on the genesis frame: three rows, a clip, a last frame, world.json untouched", async () => {
    const t = await setup([OK()]);
    const before = readFileSync(join(t.cwd, "world/world.json"));
    expect(await main(["eval", "--yes"], t.deps)).toBe(0);
    expect(readFileSync(join(t.cwd, "world/world.json"))).toEqual(before);
    expect(t.rw.creates[0]?.body).toMatchObject({ model: "gen4.5", duration: 2, seed: 1, ratio: "1280:720", promptText: EVAL_PROMPT });
    expect(t.rows().map((r) => r.event)).toEqual(["pre", "created", "final"]);
    expect(t.rows()[0]).toMatchObject({ label: "eval", our_estimate: 24, meta: { kind: "eval", frame_in: "world/frames/genesis.png" } });
    const out = String(t.rows()[2]?.output_path);
    expect(out).toMatch(/^world\/clips\/eval-\d{8}T\d{6}Z\.mp4$/);
    expect(existsSync(join(t.cwd, out))).toBe(true);
    expect(existsSync(join(t.cwd, out.replace(".mp4", "-last.png")))).toBe(true);
  });

  it("runs before world.json exists, from the default genesis frame, and still writes no world", async () => {
    const t = await setup([OK()], null);
    expect(await main(["eval", "--yes"], t.deps)).toBe(0);
    expect(existsSync(join(t.cwd, "world/world.json"))).toBe(false);
  });
});

describe("engine export", () => {
  it("writes world.json, a poster per clip and every frame the lanes use, and the copy validates against World", async () => {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    expect(await main(["export"], t.deps)).toBe(0);
    const dir = join(t.cwd, "web/public/world");
    const text = readFileSync(join(dir, "world.json"), "utf8");
    expect(() => World.parse(JSON.parse(text))).not.toThrow();
    expect(text).toBe(serializeWorld(t.read()));
    for (const f of ["genesis.png", "n001-wished-probe-0-last.png", "n001-billed-probe-0-last.png"]) {
      expect(existsSync(join(dir, "frames", f))).toBe(true);
    }
    for (const p of ["n001-wished-probe-0.png", "n001-billed-probe-0.png"]) {
      expect(readFileSync(join(dir, "posters", p)).subarray(1, 4).toString()).toBe("PNG");
    }
    expect(t.out.at(-1)).toBe("exported web/public/world/world.json (3 nodes, 2 branches), 2 posters, 3 frames");
  });

  it("refuses when a clip is missing (clips are gitignored)", async () => {
    const t = await setup([OK(), OK()]);
    expect(await main([...RENDER, "--yes"], t.deps)).toBe(0);
    rmSync(join(t.cwd, "world/clips/n001-wished-probe-0.mp4"));
    expect(await main(["export"], t.deps)).toBe(1);
    expect(t.err.at(-1)).toContain("world/clips/n001-wished-probe-0.mp4");
  });

  it("refuses a world that uses a banned word, without printing it", async () => {
    const w = threeWishes();
    const n1 = w.nodes[0];
    if (!n1) throw new Error("fixture");
    const t = await setup([], { ...w, nodes: [{ ...n1, arbiter: { ...n1.arbiter, reasoning: "a quuxbar here" } }, ...w.nodes.slice(1)] });
    expect(await main(["export"], t.deps)).toBe(3);
    expect(t.err.join("\n")).not.toContain("quuxbar");
    expect(existsSync(join(t.cwd, "web/public/world/world.json"))).toBe(false);
  });

  it("exits 1 with no world", async () => {
    const t = await setup([], null);
    expect(await main(["export"], t.deps)).toBe(1);
  });
});
```

- [x] **Step 3: Run them to see them fail**

```bash
cd engine && npx vitest run test/render-cli.test.ts; cd ..
```

Expected: FAIL, 21 of 22: `render`, `eval` and `export` are unknown commands yet, so `main` prints the usage and exits 2.

- [x] **Step 4: Imports.** Each block below replaces one exact passage of `engine/src/cli.ts`.

**In `engine/src/cli.ts`, replace:**

```ts
import { closeSync, existsSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
```

**with:**

```ts
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
```

**In `engine/src/cli.ts`, replace:**

```ts
import { BannedListError, maskBanned, maskDeep } from "./banned.ts";
```

**with:**

```ts
import { BannedListError, bannedHits, maskBanned, maskDeep } from "./banned.ts";
```

**In `engine/src/cli.ts`, replace:**

```ts
import { ownNodes } from "./graph.ts";
```

**with:**

```ts
import { LANES, PlanError, RENDER_MODEL, SECONDS, planRender, recordRender } from "./chain.ts";
import type { Kind, LaneName, RenderPlan } from "./chain.ts";
import { FrameError, firstFrame, lastFrame } from "./frames.ts";
import { nodeOf, ownNodes } from "./graph.ts";
```

**In `engine/src/cli.ts`, replace:**

```ts
import { WISH_MAX_CHARS, Wish as WishSchema, WitnessMode, stripControls } from "./schema.ts";
```

**with:**

```ts
import {
  DEFAULT_MAX_CREDITS,
  HARD_STOP_CREDITS,
  RequestError,
  SpendLogError,
  SpendRefused,
  imageToVideoBody,
  requireYes,
  spentCredits,
  videoCredits,
} from "./runway.ts";
import type { ImageToVideoBody, RunwayClient } from "./runway.ts";
import {
  CallStopped,
  SPEND_LOG,
  downloadTo,
  fileSha256,
  paidImageToVideo,
  pngDataUri,
  readSpendLog,
  runwaySdk,
  spentSoFar,
} from "./runway-node.ts";
import { WISH_MAX_CHARS, Wish as WishSchema, World as WorldSchema, WitnessMode, stripControls } from "./schema.ts";
```

**In `engine/src/cli.ts`, replace:**

```ts
import { DEFAULT_GENESIS, TRUNK, newWorld } from "./world-core.ts";
```

**with:**

```ts
import { DEFAULT_GENESIS, TRUNK, newWorld, serializeWorld } from "./world-core.ts";
```

- [x] **Step 5: Exit 4, the two new dependencies and the usage text**

**In `engine/src/cli.ts`, replace:**

```ts
export const EXIT = { ok: 0, failed: 1, usage: 2, refused: 3 } as const;
```

**with:**

```ts
export const EXIT = { ok: 0, failed: 1, usage: 2, refused: 3, pending: 4 } as const;
```

**In `engine/src/cli.ts`, replace:**

```ts
  /** stdin is a terminal (readback needs one). */
  interactive: boolean;
}
```

**with:**

```ts
  /** stdin is a terminal (readback needs one). */
  interactive: boolean;
  /** The Runway client; built only after a paid command's --yes. */
  runway: () => RunwayClient;
  /** Fetch an output URL to a file (outputs expire in 24-48 h, so at once). */
  download: (url: string, dest: string) => Promise<void>;
}
```

**In `engine/src/cli.ts`, replace:**

```ts
  engine ledger [--branch ID] [--world PATH]
```

**with:**

```ts
  engine ledger [--branch ID] [--world PATH]
  engine render <node> --probe|--final [--lane wished|billed|both] [--regen] [--reason "..."] [--world PATH] [--max-credits N] --yes
  engine eval [--world PATH] [--max-credits N] --yes
  engine export [--world PATH] [--out DIR]
```

**In `engine/src/cli.ts`, replace:**

```ts
  OWD_BANNED_FILE: a file of regexes to keep out of prompts and outputs; an empty file is fine.
    The paid commands refuse to run without it (env var naming the file, kept outside the repo).`;
```

**with:**

```ts
  render  Gen-4.5 from each lane's current frame: --probe 2 s, --final 5 s, 12 credits a second; both lanes
          by default. --regen needs --reason, and so does repeating a call the spend log already has.
  eval    one 2 s Gen-4.5 probe on the genesis frame (24 credits); world.json is not touched
  --max-credits  refuse any paid Runway command whose estimate is above N (default ${DEFAULT_MAX_CREDITS})
  Hard stop: no Runway call runs once the credits in ${SPEND_LOG} plus its estimate would pass ${HARD_STOP_CREDITS}.
  OWD_BANNED_FILE: a file of regexes to keep out of prompts and outputs; an empty file is fine.
    The paid commands (and export) refuse to run without it (env var naming the file, kept outside the repo).`;
```

- [x] **Step 6: The three commands**

**In `engine/src/cli.ts`, insert before the line `export async function main(argv: string[], deps: CliDeps): Promise<number> {`:**

```ts
/** 2026-11-02T10:00:00.000Z -> 20261102T100000Z, for file names. */
function fileStamp(at: Date): string {
  return at.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/** --max-credits N: a positive number; DEFAULT_MAX_CREDITS when absent. Null when it is not a number. */
function maxCreditsArg(v: string | undefined): number | null {
  if (v === undefined) return DEFAULT_MAX_CREDITS;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The credits already logged, or null after printing why the log cannot be counted. */
function spentOrNull(deps: CliDeps): number | null {
  try {
    return spentSoFar(resolve(deps.cwd, SPEND_LOG)).credits;
  } catch (e) {
    if (!(e instanceof SpendLogError)) throw e;
    deps.err(`${e.message} The hard stop cannot be checked, so nothing runs.`);
    return null;
  }
}

/** The neutral eval prompt: no wish, no names, the house rules' ending. */
export const EVAL_PROMPT = "The ink drawing holds still while a light breeze moves the overhead wires a little; the camera holds still. No text on screen.";
export const EVAL_SEED = 1;

interface Prepared {
  plan: RenderPlan;
  body: ImageToVideoBody;
  est: number;
  inputSha: string;
}

async function cmdRender(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: {
      probe: { type: "boolean", default: false },
      final: { type: "boolean", default: false },
      lane: { type: "string", default: "both" },
      regen: { type: "boolean", default: false },
      reason: { type: "string" },
      world: { type: "string", default: "world/world.json" },
      "max-credits": { type: "string" },
      yes: { type: "boolean", default: false },
    },
  });
  const nodeId = positionals[0];
  if (nodeId === undefined || positionals.length > 1) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  if (values.probe === values.final) {
    deps.err("render needs one of --probe or --final");
    return EXIT.usage;
  }
  const kind: Kind = values.probe ? "probe" : "final";
  const lanes: LaneName[] | null =
    values.lane === "both" ? [...LANES] : values.lane === "wished" || values.lane === "billed" ? [values.lane] : null;
  if (lanes === null) {
    deps.err("--lane must be wished, billed or both");
    return EXIT.usage;
  }
  const reason = stripControls(values.reason ?? "").trim();
  if (values.regen && reason === "") {
    deps.err('--regen needs --reason "..." (the reason goes into the spend log)');
    return EXIT.usage;
  }
  const maxCredits = maxCreditsArg(values["max-credits"]);
  if (maxCredits === null) {
    deps.err("--max-credits must be a positive number");
    return EXIT.usage;
  }
  const worldPath = resolve(deps.cwd, values.world);
  if (!existsSync(worldPath)) {
    deps.err(`no world at ${values.world}`);
    return EXIT.failed;
  }
  let world = await loadWorld(worldPath);
  if (!world.nodes.some((n) => n.id === nodeId)) {
    deps.err(`no node "${nodeId}"`);
    return EXIT.usage;
  }
  let plans: RenderPlan[];
  try {
    plans = lanes.map((l) => planRender(world, nodeId, l, kind, values.regen));
  } catch (e) {
    if (!(e instanceof PlanError)) throw e;
    deps.err(e.message);
    return EXIT.usage;
  }
  // The banned list on the render path: every prompt is scanned before any call; the word is never printed.
  for (const p of plans) {
    if (bannedHits(p.promptText, banned).length > 0) {
      deps.err(`the ${p.lane} prompt for ${nodeId} uses a word the project keeps out; no call was made`);
      return EXIT.refused;
    }
  }
  for (const p of plans) {
    if (!existsSync(resolve(deps.cwd, p.frameIn))) {
      deps.err(`the ${p.lane} lane's first frame is missing: ${p.frameIn}`);
      return EXIT.failed;
    }
  }
  let rows: Record<string, unknown>[];
  let spent: number;
  try {
    rows = readSpendLog(resolve(deps.cwd, SPEND_LOG));
    spent = spentCredits(rows).credits;
  } catch (e) {
    if (!(e instanceof SpendLogError)) throw e;
    deps.err(`${e.message} The hard stop cannot be checked, so nothing runs.`);
    return EXIT.refused;
  }
  // A slot already sent once (failed, timed out or lost on download) is a new paid call: it needs a reason.
  for (const p of plans) {
    const earlier = rows.find((r) => {
      const m = r.meta as Record<string, unknown> | undefined;
      return r.event === "pre" && m?.node === p.node && m.lane === p.lane && m.kind === p.kind && m.regen === p.regen;
    });
    if (earlier && reason === "") {
      deps.err(
        `${p.node} ${p.lane} ${p.kind} ${p.regen} was already sent once (call ${String(earlier.call_id)}); sending it again is a new paid call and needs --reason "..."`,
      );
      return EXIT.usage;
    }
  }
  let prepared: Prepared[];
  try {
    prepared = plans.map((plan) => {
      const input = resolve(deps.cwd, plan.frameIn);
      return {
        plan,
        body: imageToVideoBody({
          model: plan.model,
          promptImage: pngDataUri(input),
          promptText: plan.promptText,
          duration: plan.seconds,
          seed: plan.seed,
        }),
        est: videoCredits(plan.model, plan.seconds),
        inputSha: fileSha256(input),
      };
    });
  } catch (e) {
    if (!(e instanceof RequestError)) throw e;
    deps.err(e.message);
    return EXIT.usage;
  }
  const total = prepared.reduce((s, p) => s + p.est, 0);
  try {
    requireYes(
      { yes: values.yes, maxCredits, spent, hardStop: HARD_STOP_CREDITS },
      total,
      `render ${nodeId} ${kind} (${lanes.join(" + ")}: ${lanes.length} × ${SECONDS[kind]} s ${RENDER_MODEL})`,
      deps.err,
    );
  } catch (e) {
    if (e instanceof SpendRefused) return EXIT.refused;
    throw e;
  }
  const runway = deps.runway();
  const callDeps = { runway, log: resolve(deps.cwd, SPEND_LOG), cwd: deps.cwd, err: deps.err, download: deps.download };
  for (const { plan, body, est, inputSha } of prepared) {
    const meta: Record<string, unknown> = {
      node: plan.node,
      lane: plan.lane,
      kind: plan.kind,
      regen: plan.regen,
      frame_in: plan.frameIn,
      ...(reason === "" ? {} : { reason }),
    };
    let result;
    try {
      result = await paidImageToVideo(callDeps, {
        label: `render:${plan.node}:${plan.lane}:${plan.kind}:${plan.regen}`,
        body,
        est,
        inputSha,
        out: plan.clip,
        meta,
      });
    } catch (e) {
      if (e instanceof CallStopped) {
        deps.err(`${plan.node} ${plan.lane} ${plan.kind}: ${e.message}; the slot stays as it was in world.json.`);
        return e.code;
      }
      throw e;
    }
    try {
      await lastFrame(resolve(deps.cwd, plan.clip), resolve(deps.cwd, plan.frameOut));
    } catch (e) {
      if (!(e instanceof FrameError)) throw e;
      deps.err(`${e.message}. The clip is saved at ${plan.clip} (task ${result.task_id}) but world.json is unchanged.`);
      return EXIT.failed;
    }
    world = recordRender(world, plan, { task_id: result.task_id, credits: result.cost_credits ?? est });
    await saveWorld(worldPath, world);
    deps.out(
      `${plan.node} ${plan.lane} ${plan.kind} ${plan.regen}: ${plan.clip} (${result.cost_credits ?? `~${est}`} credits); last frame ${plan.frameOut}`,
    );
  }
  const node = nodeOf(world, nodeId);
  deps.out(`${nodeId}: ${node.status}`);
  deps.out(totalsLine(world, node.branch));
  return EXIT.ok;
}

async function cmdEval(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values } = parse({
    args,
    options: {
      world: { type: "string", default: "world/world.json" },
      "max-credits": { type: "string" },
      yes: { type: "boolean", default: false },
    },
  });
  const maxCredits = maxCreditsArg(values["max-credits"]);
  if (maxCredits === null) {
    deps.err("--max-credits must be a positive number");
    return EXIT.usage;
  }
  const worldPath = resolve(deps.cwd, values.world);
  // Read only: eval never writes world.json.
  const frame = existsSync(worldPath) ? (await loadWorld(worldPath)).genesis.frame : DEFAULT_GENESIS.frame;
  const input = resolve(deps.cwd, frame);
  if (!existsSync(input)) {
    deps.err(`the genesis frame is missing: ${frame}`);
    return EXIT.failed;
  }
  if (bannedHits(EVAL_PROMPT, banned).length > 0) {
    deps.err("the eval prompt uses a word the project keeps out; no call was made");
    return EXIT.refused;
  }
  const body = imageToVideoBody({ model: RENDER_MODEL, promptImage: pngDataUri(input), promptText: EVAL_PROMPT, duration: SECONDS.probe, seed: EVAL_SEED });
  const est = videoCredits(RENDER_MODEL, SECONDS.probe);
  const spent = spentOrNull(deps);
  if (spent === null) return EXIT.refused;
  try {
    requireYes({ yes: values.yes, maxCredits, spent, hardStop: HARD_STOP_CREDITS }, est, `eval (one ${SECONDS.probe} s ${RENDER_MODEL} probe on the genesis frame)`, deps.err);
  } catch (e) {
    if (e instanceof SpendRefused) return EXIT.refused;
    throw e;
  }
  const stamp = fileStamp(deps.now());
  const out = `world/clips/eval-${stamp}.mp4`;
  const last = `world/clips/eval-${stamp}-last.png`;
  let result;
  try {
    result = await paidImageToVideo(
      { runway: deps.runway(), log: resolve(deps.cwd, SPEND_LOG), cwd: deps.cwd, err: deps.err, download: deps.download },
      { label: "eval", body, est, inputSha: fileSha256(input), out, meta: { kind: "eval", frame_in: frame }, },
    );
  } catch (e) {
    if (e instanceof CallStopped) return e.code;
    throw e;
  }
  try {
    await lastFrame(resolve(deps.cwd, out), resolve(deps.cwd, last));
  } catch (e) {
    if (!(e instanceof FrameError)) throw e;
    deps.err(`${e.message}. The clip is saved at ${out}.`);
    return EXIT.failed;
  }
  deps.out(`eval: task ${result.task_id}, ${result.cost_credits ?? `~${est}`} credits; clip ${out}, last frame ${last}. world.json not touched.`);
  deps.out("The key, the tier, the download and ffmpeg work. Log the cost in STATUS.md.");
  return EXIT.ok;
}

async function cmdExport(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values } = parse({
    args,
    options: {
      world: { type: "string", default: "world/world.json" },
      out: { type: "string", default: "web/public/world" },
    },
  });
  const worldPath = resolve(deps.cwd, values.world);
  if (!existsSync(worldPath)) {
    deps.err(`no world at ${values.world}`);
    return EXIT.failed;
  }
  const world = await loadWorld(worldPath); // parses against World
  const text = serializeWorld(world);
  if (bannedHits(text, banned).length > 0) {
    deps.err(`${values.world} uses a word the project keeps out; nothing was exported`);
    return EXIT.refused;
  }
  const clips: string[] = [];
  const frames = new Set<string>([world.genesis.frame]);
  for (const n of world.nodes) {
    for (const l of LANES) {
      const lane = n.lanes[l];
      for (const c of [lane.probe, lane.final]) if (c) clips.push(c.path);
      // A lane's frame_in is provisional until it renders (apply.ts); only rendered lanes' frames ship.
      if (lane.probe || lane.final) frames.add(lane.frame_in);
      if (lane.frame_out !== undefined) frames.add(lane.frame_out);
    }
  }
  const missing = [...clips, ...frames].filter((p) => !existsSync(resolve(deps.cwd, p)));
  if (missing.length > 0) {
    deps.err(`missing (clips are gitignored: fetch them from the media host first): ${missing.join(", ")}`);
    return EXIT.failed;
  }
  const outDir = resolve(deps.cwd, values.out);
  mkdirSync(resolve(outDir, "frames"), { recursive: true });
  mkdirSync(resolve(outDir, "posters"), { recursive: true });
  for (const f of frames) copyFileSync(resolve(deps.cwd, f), resolve(outDir, "frames", basename(f)));
  try {
    for (const c of clips) await firstFrame(resolve(deps.cwd, c), resolve(outDir, "posters", `${basename(c, ".mp4")}.png`));
  } catch (e) {
    if (!(e instanceof FrameError)) throw e;
    deps.err(e.message);
    return EXIT.failed;
  }
  const target = resolve(outDir, "world.json");
  writeFileSync(target, text, "utf8");
  WorldSchema.parse(JSON.parse(readFileSync(target, "utf8"))); // what was written validates against World
  deps.out(`exported ${values.out}/world.json (${world.nodes.length} nodes, ${world.branches.length} branches), ${clips.length} posters, ${frames.size} frames`);
  return EXIT.ok;
}
```

- [x] **Step 7: Dispatch, the banned list for the new commands, and the real dependencies**

**In `engine/src/cli.ts`, replace:**

```ts
  const [cmd, ...rest] = argv;
  const paid = cmd === "wish" || (cmd === "seeds" && rest[0] === "run");
  let banned: RegExp[] = [];
  if (paid) {
```

**with:**

```ts
  const [cmd, ...rest] = argv;
  // The paid commands, and export (the public copy of the world), need the banned list.
  const needsList =
    cmd === "wish" || (cmd === "seeds" && rest[0] === "run") || cmd === "render" || cmd === "eval" || cmd === "export";
  let banned: RegExp[] = [];
  if (needsList) {
```

**In `engine/src/cli.ts`, replace:**

```ts
    if (cmd === "ledger") return await cmdLedger(rest, deps);
```

**with:**

```ts
    if (cmd === "ledger") return await cmdLedger(rest, deps);
    if (cmd === "render") return await cmdRender(rest, deps, banned);
    if (cmd === "eval") return await cmdEval(rest, deps, banned);
    if (cmd === "export") return await cmdExport(rest, deps, banned);
```

**In `engine/src/cli.ts`, replace:**

```ts
    interactive: process.stdin.isTTY === true,
  }).then(
```

**with:**

```ts
    interactive: process.stdin.isTTY === true,
    runway: () => runwaySdk(),
    download: (url, dest) => downloadTo(url, dest),
  }).then(
```

- [x] **Step 8: Run them to see them pass**

```bash
cd engine && npx vitest run test/render-cli.test.ts test/cli.test.ts; cd ..
```

Expected: PASS, 2 files; `render-cli.test.ts` 22 tests.

- [x] **Step 9: Look at the refusals by hand** (no key in the environment; nothing is sent)

```bash
env -u RUNWAYML_API_SECRET OWD_BANNED_FILE=engine/test/fixtures/banned.txt npm run --silent engine -- eval; echo "exit $?"
env -u RUNWAYML_API_SECRET OWD_BANNED_FILE=engine/test/fixtures/banned.txt npm run --silent engine -- render n001 --probe; echo "exit $?"
```

Expected: the first prints `eval (one 2 s gen4.5 probe on the genesis frame): estimate ~24 credits (≈ $0.24)`, then the studio's `Refusing to spend without --yes. …`, and `exit 3`; the second prints `no world at world/world.json` and `exit 1` (world.json does not exist until Task 4's command runs in Phase 4).

- [x] **Step 10: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/src/cli.ts engine/test/cli.test.ts engine/test/render-cli.test.ts
git commit -m "Engine CLI: render, eval and export, each paid call behind --yes, --max-credits and the hard stop" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

Expected: 203 passed, 1 skipped; `p02-scan: clean`.

---

## Task 4: The real seeds run (opens Phase 4)

**Run: Sonnet 5.5 · high · subagent**

**Files:**
- Modify: `engine/src/cli.ts`, `engine/src/transcript.ts`, `engine/test/cli.test.ts`
- Create: `engine/test/seeds-run.test.ts`

- [x] **Step 1: Replace the test that said non-dry runs do not exist yet**

**In `engine/test/cli.test.ts`, replace:**

```ts
  it("refuses a non-dry run in this sub-plan (exit 2)", async () => {
    const { deps } = setup(echoClient());
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--yes"], deps)).toBe(2);
  });
```

**with:**

```ts
  it("a run without --dry takes one mode: --witness both (or none) exits 2", async () => {
    const { deps, err } = setup(echoClient());
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--yes"], deps)).toBe(2);
    expect(await main(["seeds", "run", "seeds.yaml", "--yes"], deps)).toBe(2);
    expect(err.at(-1)).toBe("a real seeds run writes one world in one mode: --witness readback (or silent)");
  });
```

- [x] **Step 2: Write the failing tests**

**Create `engine/test/seeds-run.test.ts`:**

```ts
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { recordRender, planRender } from "../src/chain.ts";
import { main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { ownNodes } from "../src/graph.ts";
import { parseWorld } from "../src/world-core.ts";
import { saveWorld } from "../src/world-store.ts";
import { echoClient } from "./fake-client.ts";
import type { FakeClient } from "./fake-client.ts";
import { BANNED, clock } from "./fixtures.ts";
import { threeWishes } from "./build.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));
const RUN = ["seeds", "run", "seeds.yaml", "--witness", "readback"];

function setup(client: FakeClient = echoClient()) {
  const cwd = mkdtempSync(join(tmpdir(), "owd-seeds-"));
  copyFileSync(SEEDS, join(cwd, "seeds.yaml"));
  mkdirSync(join(cwd, "world"));
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => client,
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm: async () => {
      throw new Error("a batch never asks at the terminal");
    },
    loadBanned: () => BANNED,
    interactive: false,
    runway: () => {
      throw new Error("seeds run makes no Runway call");
    },
    download: async () => {
      throw new Error("no download");
    },
  };
  const world = () => parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8"));
  return { cwd, out, err, deps, client, world };
}

describe("engine seeds run (real): the canonical world", () => {
  it("prints the call count and refuses without --yes; nothing is written", async () => {
    const t = setup();
    expect(await main(RUN, t.deps)).toBe(3);
    expect(t.out[0]).toContain("seeds run: 10 arbiter calls");
    expect(t.out[0]).toContain("No Runway call; each seed is applied to world/world.json in order (readback, taken automatically)");
    expect(t.client.calls).toHaveLength(0);
    expect(existsSync(join(t.cwd, "world/world.json"))).toBe(false);
  });

  it("applies the ten seeds in order to world/world.json on the trunk, readback taken automatically", async () => {
    const t = setup();
    expect(await main([...RUN, "--yes"], t.deps)).toBe(0);
    expect(t.client.calls).toHaveLength(10);
    const w = t.world();
    expect(w.genesis).toEqual({ panel: "est-line-2", frame: "world/frames/genesis.png", mode: "readback" });
    expect(w.nodes.map((n) => n.id)).toEqual(["n001", "n002", "n003", "n004", "n005", "n006", "n007", "n008", "n009", "n010"]);
    expect(ownNodes(w, "trunk")).toHaveLength(10);
    expect(w.nodes.every((n) => n.status === "unrendered" && n.source === "seed")).toBe(true);
    expect(w.nodes[0]?.wish.text).toBe("Let it rain.");
    expect(w.nodes[1]?.parent).toBe("n001");
    const transcript = readFileSync(join(t.cwd, "runs/seeds-readback.md"), "utf8");
    expect(transcript.startsWith("# Seeds run · readback\n")).toBe(true);
    expect(transcript).toContain("Applied to world/world.json in order, on the trunk. No Runway call.");
    expect(readFileSync(join(t.cwd, "runs/seeds-answers.jsonl"), "utf8").trim().split("\n")).toHaveLength(10);
    expect(readFileSync(join(t.cwd, "runs/arbiter-calls.jsonl"), "utf8")).toContain('"label":"seeds:readback:s01"');
    expect(existsSync(join(t.cwd, "runs/round0-readback.md"))).toBe(false);
    expect(t.out.at(-1)).toBe("world/world.json: 10 nodes, 1 branches");
  });

  it("keeps the genesis of an existing empty world", async () => {
    const t = setup();
    await saveWorld(join(t.cwd, "world/world.json"), { ...threeWishes(), nodes: [], genesis: { panel: "est-line-1", frame: "world/frames/genesis.png", mode: "silent" } });
    expect(await main([...RUN, "--yes"], t.deps)).toBe(0);
    expect(t.world().genesis).toEqual({ panel: "est-line-1", frame: "world/frames/genesis.png", mode: "readback" });
  });

  it("refuses a world that already has nodes (exit 3), before the cost line and any call", async () => {
    const t = setup();
    await saveWorld(join(t.cwd, "world/world.json"), threeWishes());
    expect(await main([...RUN, "--yes"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("already has 3 nodes");
    expect(t.out).toEqual([]);
    expect(t.client.calls).toHaveLength(0);
  });

  it("--force moves the old world aside (never deletes it) and writes the new one", async () => {
    const t = setup();
    await saveWorld(join(t.cwd, "world/world.json"), threeWishes());
    const old = readFileSync(join(t.cwd, "world/world.json"), "utf8");
    expect(await main([...RUN, "--force", "--yes"], t.deps)).toBe(0);
    const aside = readdirSync(join(t.cwd, "world")).filter((f) => f.startsWith("world-before-seeds-"));
    expect(aside).toHaveLength(1);
    expect(aside[0]).toMatch(/^world-before-seeds-\d{8}T\d{6}Z\.json$/);
    expect(readFileSync(join(t.cwd, "world", aside[0] ?? ""), "utf8")).toBe(old);
    expect(t.world().nodes).toHaveLength(10);
  });

  it("--force does nothing before --yes", async () => {
    const t = setup();
    await saveWorld(join(t.cwd, "world/world.json"), threeWishes());
    expect(await main([...RUN, "--force"], t.deps)).toBe(3);
    expect(readdirSync(join(t.cwd, "world"))).toEqual(["world.json"]);
  });

  it("--force refuses a world with rendered clips: paid work is never moved by a flag", async () => {
    const t = setup();
    const w = threeWishes();
    const rendered = recordRender(w, planRender(w, "n001", "wished", "probe", false), { task_id: "t", credits: 24 });
    await saveWorld(join(t.cwd, "world/world.json"), rendered);
    expect(await main([...RUN, "--force", "--yes"], t.deps)).toBe(3);
    expect(t.err.at(-1)).toContain("has rendered clips");
    expect(t.client.calls).toHaveLength(0);
  });

  it("--force with --dry is a usage error", async () => {
    const t = setup();
    expect(await main(["seeds", "run", "seeds.yaml", "--dry", "--force", "--yes"], t.deps)).toBe(2);
  });

  it("saves after every seed, so a stop part-way keeps the seeds already applied", async () => {
    const echo = echoClient();
    let n = 0;
    const client: FakeClient = {
      calls: echo.calls,
      create: async (p) => {
        n += 1;
        if (n === 4) throw new Error("a bug");
        return echo.create(p);
      },
    };
    const t = setup(client);
    expect(await main([...RUN, "--yes"], t.deps)).toBe(1);
    expect(t.world().nodes).toHaveLength(3);
    expect(readFileSync(join(t.cwd, "runs/seeds-readback.md"), "utf8")).toContain("**No grant.**");
  });
});
```

- [x] **Step 3: Run them to see them fail**

```bash
cd engine && npx vitest run test/seeds-run.test.ts test/cli.test.ts; cd ..
```

Expected: FAIL, 9 tests (8 in `seeds-run.test.ts`, the replaced one in `cli.test.ts`): a run without `--dry` still prints "Only --dry seed runs exist until sub-plan B (render) lands." and exits 2.

- [x] **Step 4: The transcript's heading for a real run**

**In `engine/src/transcript.ts`, replace:**

```ts
export function renderTranscript(mode: WitnessMode, entries: Entry[], world: World, calls: number, at: Date): string {
```

**with:**

```ts
/** `real`: a seeds run that wrote world/world.json (the canonical world), not a dry round 0. */
export function renderTranscript(mode: WitnessMode, entries: Entry[], world: World, calls: number, at: Date, real = false): string {
```

**In `engine/src/transcript.ts`, replace:**

```ts
    `# Round 0 · ${mode}`,
    "",
    `Text only: no Runway call, and world/world.json is not touched. ${entries.length} seeds, ${calls} arbiter calls (${ARBITER_MODEL}). Written ${at.toISOString()}.`,
```

**with:**

```ts
    real ? `# Seeds run · ${mode}` : `# Round 0 · ${mode}`,
    "",
    real
      ? `Applied to world/world.json in order, on the trunk. No Runway call. ${entries.length} seeds, ${calls} arbiter calls (${ARBITER_MODEL}). Written ${at.toISOString()}.`
      : `Text only: no Runway call, and world/world.json is not touched. ${entries.length} seeds, ${calls} arbiter calls (${ARBITER_MODEL}). Written ${at.toISOString()}.`,
```

- [x] **Step 5: `renameSync` and the usage text**

**In `engine/src/cli.ts`, replace:**

```ts
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
```

**with:**

```ts
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
```

**In `engine/src/cli.ts`, replace:**

```ts
  engine seeds run <seeds.yaml> --witness readback|silent|both --dry [--out DIR] --yes
```

**with:**

```ts
  engine seeds run <seeds.yaml> --witness readback|silent|both --dry [--out DIR] --yes
  engine seeds run <seeds.yaml> --witness readback|silent [--world PATH] [--force] --yes
```

**In `engine/src/cli.ts`, replace:**

```ts
  render  Gen-4.5 from each lane's current frame: --probe 2 s, --final 5 s, 12 credits a second; both lanes
```

**with:**

```ts
  seeds run without --dry writes the canonical world/world.json, one seed after another on the trunk;
         it refuses a world that already has nodes (--force moves it aside first, unless it has clips)
  render  Gen-4.5 from each lane's current frame: --probe 2 s, --final 5 s, 12 credits a second; both lanes
```

- [x] **Step 6: The seeds run, dry or real**

**In `engine/src/cli.ts`, replace everything from the line `async function cmdSeedsRun(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {` up to (not including) the line `async function cmdLedger(args: string[], deps: CliDeps): Promise<number> {` with:**

```ts
/** True once any lane of any node holds a clip: rendered (paid) work that a flag must not move aside. */
function hasClips(world: World): boolean {
  return world.nodes.some((n) => LANES.some((l) => n.lanes[l].probe !== undefined || n.lanes[l].final !== undefined));
}

async function cmdSeedsRun(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: {
      witness: { type: "string" },
      dry: { type: "boolean", default: false },
      out: { type: "string", default: "runs" },
      world: { type: "string", default: "world/world.json" },
      force: { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
    },
  });
  const file = positionals[0];
  if (!file) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const real = !values.dry;
  const witnessArg = values.witness ?? (real ? undefined : "both");
  if (real && (witnessArg === undefined || witnessArg === "both")) {
    deps.err("a real seeds run writes one world in one mode: --witness readback (or silent)");
    return EXIT.usage;
  }
  if (!real && values.force) {
    deps.err("--force applies only to a real run (--dry never touches world.json)");
    return EXIT.usage;
  }
  const modes: WitnessMode[] =
    witnessArg === "both" ? ["readback", "silent"] : witnessArg === "readback" || witnessArg === "silent" ? [witnessArg] : [];
  if (modes.length === 0) {
    deps.err("--witness must be readback, silent or both");
    return EXIT.usage;
  }
  const seeds = loadSeeds(resolve(deps.cwd, file));
  const worldPath = resolve(deps.cwd, values.world);
  const existing = existsSync(worldPath) ? await loadWorld(worldPath) : null;
  if (real && existing && existing.nodes.length > 0) {
    if (!values.force) {
      deps.err(
        `${values.world} already has ${existing.nodes.length} nodes; a real seeds run writes the canonical world from empty. --force moves the old file aside first.`,
      );
      return EXIT.refused;
    }
    if (hasClips(existing)) {
      deps.err(`${values.world} has rendered clips; --force will not move paid work aside. Move it by hand if you mean to.`);
      return EXIT.refused;
    }
  }
  const calls = seeds.length * modes.length;
  const worst = calls * CALLS_PER_ANSWER_WORST;
  deps.out(
    real
      ? `seeds run: ${calls} arbiter calls (${ARBITER_MODEL}), about ${usd(calls)}; worst case ${worst} calls (one re-call each), about ${usd(worst)}. No Runway call; each seed is applied to ${values.world} in order (${modes[0]}${modes[0] === "readback" ? ", taken automatically" : ""}).`
      : `seeds run --dry: ${calls} arbiter calls (${ARBITER_MODEL}), about ${usd(calls)}; worst case ${worst} calls (one re-call each), about ${usd(worst)}. Text only: no Runway call, but it makes paid Claude calls; world/world.json is not touched.`,
  );
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  const genesis = existing ? existing.genesis : DEFAULT_GENESIS;
  const laws = loadLaws();
  const outDir = resolve(deps.cwd, values.out);
  const prefix = real ? "seeds" : "round0";
  const callsPath = resolve(outDir, "arbiter-calls.jsonl");
  const answersPath = resolve(outDir, `${prefix}-answers.jsonl`);
  try {
    openForAppend(outDir, [callsPath, answersPath]);
    if (real) mkdirSync(resolve(worldPath, ".."), { recursive: true });
  } catch (e) {
    deps.err(`cannot write the run logs in ${values.out} (${errnoCode(e)})`);
    return EXIT.failed;
  }
  if (real && existing && existing.nodes.length > 0) {
    // --force, no clips: never delete; the old world stays beside the new one.
    const aside = resolve(worldPath, "..", `world-before-seeds-${fileStamp(deps.now())}.json`);
    renameSync(worldPath, aside);
    deps.out(`moved the old world aside to ${aside}`);
  }
  const client = deps.client();
  for (const mode of modes) {
    let world = newWorld({ ...genesis, mode });
    const entries: Entry[] = [];
    let made = 0;
    const path = resolve(outDir, `${prefix}-${mode}.md`);
    let stop: { seed: string; error: unknown } | null = null;
    try {
      for (const seed of seeds) {
        const wish = seedWish(seed);
        try {
          const w = await witness(
            mode,
            () =>
              callArbiter(client, request(world, TRUNK, wish, mode), {
                laws,
                banned,
                onCall: (row) => {
                  made += 1;
                  appendJsonl(callsPath, maskDeep({ label: `${prefix}:${mode}:${seed.id}`, ...row }, banned));
                },
                // Masked before it is written: a rejected answer never stores a banned word.
                onAnswer: (answer, attempt, violations) =>
                  appendJsonl(
                    answersPath,
                    maskDeep({ seed: seed.id, mode, attempt, violations: violations.map((v) => v.field), answer }, banned),
                  ),
              }),
            { now: deps.now, confirm: async () => {} },
          );
          const applied = apply(world, { branch: TRUNK, wish, arbiter: w.out, stamps: w.stamps, source: "seed" });
          world = applied.world;
          // A real run saves after every seed, so a stop part-way keeps every answer already paid for.
          if (real) await saveWorld(worldPath, world);
          entries.push({ seed, node: applied.node });
        } catch (e) {
          entries.push({ seed, error: errorLine(e) });
          if (!seedCanFail(e)) {
            stop = { seed: seed.id, error: e };
            break;
          }
        }
      }
    } catch (e) {
      stop = { seed: "?", error: e };
    }
    // Written even if the round stops part-way, so what was paid for is kept. A failed write
    // never hides the error that stopped the round: both are reported.
    let writeError: unknown = null;
    try {
      writeFileSync(path, maskBanned(renderTranscript(mode, entries, world, made, deps.now(), real), banned), "utf8");
      deps.out(`wrote ${path} (${ownNodes(world, TRUNK).length} on the trunk, ${world.branches.length - 1} forks)`);
    } catch (e) {
      writeError = e;
    }
    if (stop) deps.err(maskBanned(`round stopped at ${stop.seed} (${mode}): ${errorLine(stop.error)}`, banned));
    if (writeError) deps.err(`transcript not written (${errnoCode(writeError)}): ${path}`);
    if (stop || writeError) return EXIT.failed;
    if (real) deps.out(`${values.world}: ${world.nodes.length} nodes, ${world.branches.length} branches`);
  }
  return EXIT.ok;
}
```

- [x] **Step 7: Run them to see them pass**

```bash
cd engine && npx vitest run test/seeds-run.test.ts test/cli.test.ts; cd ..
```

Expected: PASS, 2 files; `seeds-run.test.ts` 9 tests, and every `--dry` test in `cli.test.ts` unchanged.

- [x] **Step 8: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/src/cli.ts engine/src/transcript.ts engine/test/cli.test.ts engine/test/seeds-run.test.ts
git commit -m "Engine CLI: seeds run without --dry writes the canonical world, one seed at a time" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

Expected: 212 passed, 1 skipped; `p02-scan: clean`.

---

## Running it (Phase 3.5 and Phase 4; Aaron's go first, never during this plan)

`$STUDIO` is the studio hub; `OWD_BANNED_FILE` names the hub's banned list. Every command prints its estimate first and refuses without `--yes`.

```bash
ENV=(op run --env-file="$STUDIO/tools/onewishdubplate.env.op" --)
"${ENV[@]}" npm run engine -- eval --yes                                        # 3.5, after Gate T: 24 credits
"${ENV[@]}" npm run engine -- seeds run seeds.yaml --witness readback --yes    # Phase 4 opens: ~10 Claude calls
"${ENV[@]}" npm run engine -- render n001 --probe --yes                         # round 1: 48 credits a node
"${ENV[@]}" npm run engine -- render n001 --final --yes                         # round 2, after Gates P and F: 120 a node
"${ENV[@]}" npm run engine -- render n003 --final --lane billed --regen --reason "the price is invisible" --yes
npm run engine -- export                                                         # free (needs OWD_BANNED_FILE)
```

## For the reviewer

Read this sub-plan and the code against the master plan's Phase 3, the world contract and the studio client, then check:

1. **Money:** no code path builds a Runway client before `--yes`; every paid command prints its estimate, honours `--max-credits` (default 400) and the hard stop; the create POST never retries; nothing resubmits; every call writes `pre`, then `created`, then `final` (or the studio's `submit_error` / `timeout` / `poll_error`).
2. **The hard stop:** `spentCredits()` against decision 9, line by line; the 7,000 boundary (7,000 allowed, 7,001 refused).
3. **The rows:** field names and order against `runway_gen.py` L732–734, L753, L775–778.
4. **The world contract:** `Clip`, `Lane`, `Node.status` unchanged in shape; `Clip.credits` cumulative (A15); `world.json` written only by `render` (after each lane) and the real `seeds run` (after each seed); `eval` and `export` never write it.
5. **The chain:** decision 24's yes, and the fork case.
6. **The banned list:** checked before any call on `render` and `eval`, before writing on `export`; no term printed; only the dummy fixture words in tests.
7. **Clearance:** no real banned term, no absolute path, no secret-store reference in the repo; `p02-scan: clean`.

## Verification (master plan items 1 and 3)

1. `npm test` green (engine 212 passed, 1 skipped; web is a stub until Phase 5); `npm run check` and `npm run lint` silent.
2. `engine render` refuses without `--yes` and over `--max-credits`, writes three rows per call, downloads, extracts a last frame, and `engine export` produces a `world.json` that validates against `World`: `engine/test/render-cli.test.ts`.

## Out of scope (later steps and sub-plans)

- Gate T and the paid `engine eval --yes` (master plan 3.5); every real `render` (Phase 4).
- The contact sheet for Gate P (4.1), the R2 mirror and `Clip.url` (4.4).
- The replay page that reads `web/public/world/` (sub-plan C).
- The Worker's `/api/task` retrieve, D1 credit counter and R2 copy (sub-plan D; it uses `createTask()` and `estimate()` from `runway.ts`).
- An `engine fetch` to re-attach a clip recovered after a timeout or a lost download (question 6).

## Questions for the controller (the master plan left these open; nothing above changes them silently)

1. **Failed tasks' credits.** A failed or moderated task is billed and logged (`final.cost_credits`), but it has no clip, so `world.json` and the ledger's "credits spent (real)" never see it. Should a failed attempt's cost roll into the slot's next `Clip.credits`, or is the spend log the only place it shows?
2. **The kill-rule path.** Gate P's failure branch reworks the house rules and re-probes the failures. The reworked answers have no way into `world.json`: a new real `seeds run` needs `--force`, which refuses once any clip exists. Is the answer an `engine rewish <node>` (replace one node's answer and clear its clips), or a fresh world with the old one moved aside by hand?
3. **Frames in git.** Each last frame is a PNG of about 1.3 MB. Ten nodes, two lanes, probe and final make about 40 (52 MB), more with regenerations, in a repo that goes public. Keep them in git, or ignore `world/frames/` (except `genesis.png`) and mirror them to R2 with the clips in 4.4?
4. **Stale stack lines.** The master plan's tech stack and verification still say Node 22, pnpm and `pnpm -r test`; the repo is Node 24 and npm (A1, A17).
5. **The room and the hard stop.** The stop counts `runs/runway-calls.jsonl` only. The room's drafts (sub-plan D) bill the same Runway account but are recorded in D1, and the forecast puts "room drafts up to 1,000 during the build" inside the 7,000. Should sub-plan D's spend count against the same stop?
6. **Recovering a clip.** After a timeout or a lost download, `tools/runway/runway.sh fetch --task ID --out PATH --log runs/runway-calls.jsonl` saves the clip within 24–48 h, but attaching it to `world.json` is a hand edit. Build `engine fetch` only if it happens in Phase 4?
7. **A round-level ceiling.** `--max-credits` is per command, and a round is ten commands (48 or 120 credits each), so the only round-level ceiling is the hard stop. Is a per-round cap wanted?
