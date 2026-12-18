# Integration checklist

Steps an outside team runs, in order. Each step has what to do and what you should see. "I" is the AI coding agent that wrote and checked this page on 18 December 2026, reading the code as it stands in the commit that added this pack. Where I ran a step, I say what I saw. Where I did not, the step says so: sections E and F spend money or touch an account, and I was not allowed to run them. Read the code if a step and the code disagree: the code wins, and the next person should be told.

Read [ARCHITECTURE.md](ARCHITECTURE.md) first for the parts and file names used here. The reasons behind the odd-looking rules are in [DESIGN-INTENT.md](DESIGN-INTENT.md). Read its first section before you change anything.

Commands assume you are at the repository root. "The author" is the person who built the project (named in README.md). Some messages the tools print say "Aaron" (for example, "Show Aaron the estimate"); read that as "the person who pays".

## The media is not part of the handover

**The stills, thumbnails and clips are Runway Gen-4.5 outputs. They are outside the MIT licence and outside CC BY. You are not licensed to reuse them** (README.md, "Credits and licences"). You bring your own media: your own renders, or your own placeholders, and you must replace the author's before you ship anything of your own.

What in the code points at them, so you can swap them:

| What | Where |
|---|---|
| Thumbnails and posters, committed: 11 thumbnails and 23 stills (WebP) | `web/public/world/thumbs/`, `web/public/world/stills/`. Made by `npm run world -w web` (`web/scripts/build-world.mjs`) from an export. |
| The clips, on the author's media host | URL pattern `https://media.studionephele.com/onewishdubplate/v1/clips/<file>.mp4`. The base and the key prefix are `MEDIA_BASE` and `MEDIA_KEY_PREFIX` in `web/src/lib/media.ts`. |
| The list of which clips the page plays | `web/src/data/clips.json` (key, bytes, sha256). Rebuilt by `npm run world -w web` from a table in `MEDIA.md`. |
| The clip paths the world records (`world/clips/...`) and last frames (`world/frames/...-last.png`) | `world/world.json`. Both folders' contents are gitignored; only `world/frames/genesis.png` is tracked. |
| The same host again | `web/src/lib/room/headers.ts` (`MEDIA_HOST`, in the room's content policy), `web/src/lib/room/world.ts` (`MEDIA_ORIGIN`), `tools/media.py` (`PUBLIC`, `PREFIX`). The tests pin it too (`web/test/media.test.ts`, `web/e2e/helpers.ts`). |
| The film link in the footer | `web/src/pages/index.astro` (a link to a film on the same host). |
| The room's start frame | R2 key `onewishdubplate/v1/frames/n010-billed-last.jpg` (`web/src/lib/room/store.ts`). It is a last frame of a Runway clip. The room stays closed without a valid one. |
| The room's drafts | Written by visitors' wishes under `onewishdubplate/room/` (or `room-staging/`) in the bucket. They are new Runway outputs, made on your account. |

The start frame `world/frames/genesis.png` is different. It is a cropped panel from the author's StillDrawn dataset, under CC BY 4.0, and you may keep it **with attribution** (README.md). The footer credit line does that (`web/src/pages/index.astro`; held word for word by `web/test/footer.test.ts`). `MEDIA.md` says how it was made.

Small stand-in clips already exist: `web/e2e/fixtures/` holds a few kilobytes of video, which the replay tests serve in place of the host. That is the shape a placeholder can take. I did not try serving them from the page.

Until you replace them, the replay page you build plays the author's clips from the author's host. Treat that as a loan, not a licence.

## A. Prerequisites

1. **Node 24 or later.** `node --version`. Root `package.json` says `"engines": { "node": ">=24" }` and `.nvmrc` says 24. I ran 26.13.1. The engine runs TypeScript directly with `node engine/src/cli.ts`, so an older Node fails. *If it is older:* install a newer Node; nothing else works.
2. **npm and git.** Both come with a normal install. I used npm 11.20.0.
3. **ffmpeg and ffprobe on the PATH.** The engine's tests call it (`engine/test/frames.test.ts` and others), and so do `render` and `export`.
4. **Playwright's browser**, for the end-to-end tests: `npx playwright install chromium` (the projects use the default browser). I did not run this step.
5. **Only if you will use them:** `cwebp` (`brew install webp`) for `npm run world -w web`; `uv` and `python3` for `tools/media.py` (its unit tests need only `python3`); the 1Password CLI `op` for sections E and F.
6. **No paid account is needed for sections A to D.** Everything there runs on your machine with fakes. The replay page loads clips from the author's media host if you let it; the tests do not.
7. **For E:** an Anthropic API key and a Runway API key. **For F:** a Cloudflare account with a domain on it, Workers, D1, R2, and Zero Trust Access. `STATUS.md` records the author moving to Workers Paid on 3 November; the reason is not recorded there or in the code.

## B. Clone, install, build, test

1. **Clone and install.**
   ```bash
   git clone <repo-url> onewishdubplate && cd onewishdubplate
   npm ci --no-audit --no-fund
   ```
   *See:* no errors; about 40 seconds on a fresh depth-1 clone. npm warns that the install scripts of `workerd` and `fsevents` were not run; nothing breaks. A `package-lock.json` is committed.
2. **Run the unit tests.**
   ```bash
   npm test
   ```
   *See:* two vitest runs, engine then web. Counts on a fresh clone: **engine 26 files, 577 tests (576 passed, 1 skipped: the live smoke); web 38 files, 948 passed.** About 22 seconds in all.
   - *If an engine test fails:* check `ffmpeg` and `ffprobe` are on your PATH (A3).
   - Leave `OWD_LIVE` unset. With it set and a key present, one unit test makes a paid Claude call (`engine/test/arbiter.test.ts`).
3. **Type-check and lint.**
   ```bash
   npm run check
   npm run lint
   ```
   *See:* `check` ends with `Result (146 files): - 0 errors - 0 warnings - 0 hints` (and a harmless Astro line about a deprecated `session.driver`; Known gaps (q)). `lint` prints nothing and exits 0. I ran both.
4. **Optionally, the Python tests.**
   ```bash
   python3 -m unittest discover -s tools -p 'test_media.py'
   ```
   *See:* `Ran 24 tests`, `OK`. R2 is mocked. I ran it.
5. **Add CI.** There is none (Known gaps (o)). Make the commands above your first workflow.

## C. Run the replay page locally

The reference host is the replay page: prerendered, no keys, no account. Its data is committed (`web/src/data/world.json`, `web/public/world/`).

1. **Build and preview.** These are the commands `web/playwright.config.ts` runs for the replay e2e.
   ```bash
   npm run build -w web
   npm run preview -w web -- --port 4322
   ```
   *See:* `wrangler dev` serving the built Worker and its assets on http://localhost:4322. *To stop it:* Ctrl-C in its terminal; if you started it in the background, npm leaves child processes, so stop the listener by its process id (`lsof -ti tcp:4322` gives it). *If the port is busy:* pick another; the e2e needs 4322 free.
2. **Look at the page.** Open http://localhost:4322/. *See (from the page's source and `docs/DESIGN.md`; I did not look at a screen):* the heading "One Wish Dubplate"; a finding line under it built from the ledger (`docs/DESIGN.md` gives its wording); the tab, a branching drawing with one thumbnail per wish; the player with two clips and a scrubber with a gold tick where the price arrives; the bill; a "Play the chain" button; a footer with the credits. The wish `n010` is selected when the page opens, and `?w=n003` selects another.
   - The clips load from the author's media host (see the media section above). Offline, or if the host stops serving them, the posters show and the videos do not play. That is not a bug in your build.
   - `/room` on this local build answers 401 with the page "This room is for invitees." because no Access token arrives (`web/src/lib/room/gate.ts`). That is the gate working.
3. **Run the replay's end-to-end tests.**
   ```bash
   npx playwright install chromium
   npm run e2e -w web
   ```
   *See:* 106 tests across `desktop` (1440x900) and `phone` (390x844): **92 passed, 14 skipped** (tests that run on one viewport only skip on the other), about 18 seconds on a fresh clone including the build. `web/e2e/live.spec.ts` loads a real clip from the author's media host with no mocking, so it needs that host to be up (Known gaps (f)); offline, expect that file's tests to fail and no others. Every other test serves a local fixture clip.
4. **A dev server:** `npm run dev -w web` (`astro dev`) serves the page with hot reload; open the address it prints. On a fresh clone `/` answered 200 with the title "One Wish Dubplate". `astro dev` may keep running in the background: stop it by its process id.

## D. The worst-case page and the room's local end-to-end tests

Nothing here leaves your machine, and no account is touched.

1. **The worst-case page** (the break-ui harness): the page built from invented hard data (`web/test/worst/`), such as long unbroken words, ten nested forks, one-word wishes.
   ```bash
   npm run e2e:worst -w web
   ```
   *See:* 30 passed on one project (`desktop`) against a build in `web/dist-worst`, served on port 4323; about 28 seconds. To look by hand: `npm run dev:worst -w web`.
2. **The room, against fakes.**
   ```bash
   npm run e2e:room -w web
   ```
   *See:* a build with `PUBLIC_OWD_STAGE=local` and `web/wrangler.e2e.jsonc`, a test Access key, five local rooms (0, 1, 3 and 12 visitor wishes, and one the tests change) plus two for hard data, a local D1 and R2 for each, and `web/tools/e2e-fakes.ts` standing in for Anthropic and Runway on `127.0.0.1:4390`. The Workers use ports 4401 to 4407. 224 tests across four sizes (desktop and phone, light and dark): **222 passed, 2 skipped**, about 7 minutes on a fresh clone. The fakes print `room billed retrieve RunwayCallError` warnings on purpose; they are not failures. They run one at a time on purpose (`web/playwright.room.config.ts`).
   - What proves nothing leaves the machine: the e2e config has no account id, the D1 and R2 are local (`--persist-to .wrangler/e2e-state`), and a local build alone may point the two upstream clients at the fakes (`web/src/lib/room/upstream.ts`). `web/tools/check-stage.ts` fails a stage build that still carries that code.
3. **The room's unit tests** are already in `npm test`. They use `web/src/lib/room/testing/fake-d1.ts` (a real SQLite through `node:sqlite`), so the migrations in `web/migrations/` are exercised.

## E. The live wish path (documented, not run in the pickup)

This spends money. A wish is one Claude call (about 5 cents at the engine's own estimate, `COST_PER_CALL_USD` in `engine/src/cli.ts`). A render is 12 Runway credits a second: a probe is 60 credits, a final is 120. I did not run any of it.

1. **Keep the keys in 1Password, never on disk.** Make a file of secret references, outside version control. Naming it `.env.op` at the repo root works: `.gitignore` ignores `.env*`. It holds references, never values. Each `<reference: …>` below stands for a 1Password secret reference: the `op:` scheme, then your vault, item and field as a path (1Password's "Copy secret reference" gives you one).
   ```
   ANTHROPIC_API_KEY=<reference: your anthropic item>
   RUNWAYML_API_SECRET=<reference: your runway item>
   OWD_BANNED_FILE=<path to your banned-list file>
   ```
   (`OWD_BANNED_FILE` is a path, not a secret; you may export it in your shell instead.) Run commands as `op run --env-file=.env.op -- <command>`. Check a reference resolves by its length and prefix, never by printing it.
2. **Make a banned-list file.** One case-insensitive regex per line; `#` comments and blank lines are ignored; an empty file is fine. A pattern that matches the empty string, or a bad regex, makes the command exit 3 (`engine/src/banned.ts`).
   ```bash
   : > banned.txt   # an empty list, kept outside the repo or ignored by git
   ```
   *Why it is needed:* every command except `ledger`, `branch`, `fetch` and `room hide` loads it first and refuses without it (`engine/src/cli.ts`, `needsList`). It is also the room's banned list (`OWD_BANNED`, section F).
3. **See the cost without spending.** Use a world path of your own so you never write into the committed world (Known gaps (c)):
   ```bash
   OWD_BANNED_FILE=banned.txt npm run engine -- wish "Let it rain." --world world/mine.json
   ```
   *See (read from `cmdWish`, not run):* a line saying one paid arbiter call (the model's name), about $0.05, worst case two calls and about $0.10; then `Refusing without --yes.` on stderr; exit code 3. It needs no keys and no network. Every paid command works this way: it prints its estimate and refuses without `--yes`. `render` and `eval` print `estimate ~N credits` and refuse past `--max-credits` (default 400) or past the hard stop (7,000 credits across `runs/runway-calls.jsonl`; the committed log already holds about 3,084).
4. **Make a first wish of your own, in a terminal** (readback needs one):
   ```bash
   op run --env-file=.env.op -- npm run engine -- wish "Let it rain." --world world/mine.json --yes
   ```
   *See (read from the code, not run):* the reading and two fields (who pays, for how long), then `type take to stamp it:`. Only typing `take` stamps the wish. Closing the input stamps nothing. A new `world/mine.json` starts from the tracked genesis frame; `runs/arbiter-calls.jsonl` gains a row.
5. **Look at the world.**
   ```bash
   npm run engine -- ledger --world world/mine.json
   ```
   *See:* one line per branch, `trunk: wishes N · standing N · charge-wishes N · credits N`. **I ran `ledger` on the committed world** and saw the trunk at 7 wishes, 6 standing, 17 charge-wishes and 2016 credits, with four forks.
6. **Render a wish** (`engine render <node> --probe` first, then `--final`): both lanes start from the parent's billed last frame. It writes a clip to `world/clips/`, a last frame to `world/frames/`, three rows per call to `runs/runway-calls.jsonl`, and never overwrites a clip. Pass `--max-credits` and read the estimate first.
7. **Turn a world into a page.** Needs the clips on disk, ffmpeg and `cwebp`:
   ```bash
   op run --env-file=.env.op -- npm run engine -- export --world world/mine.json --out web/.world-export
   npm run world -w web
   ```
   Use `--out web/.world-export` exactly: the default `--out` is a served folder (Known gaps (d)). `npm run world -w web` makes the thumbnails and stills, copies `world.json` into `web/src/data/`, rebuilds `clips.json` from the table in `MEDIA.md`, and deletes the export folder. Your page tests will not pass on a new world until you update the ones pinned to the author's (Known gaps (e)).

## F. The room on Cloudflare

Nothing in this section was run by me. The commands come from the scripts and the README; check each against `--help` or the script before you run it. Read the scripts first: `web/tools/stage.sh`, `deploy.sh`, `d1-migrate.sh`, `verify-live.sh`.

1. **Decide your names, then change the constants.** The deploy tools hold the author's host names, bucket name and media host (Known gaps (g)): `HOSTS` and `R2_BUCKET` in `web/tools/gen-wrangler.ts`, the template `web/wrangler.example.jsonc`, `MEDIA_HOST`, `MEDIA_ORIGIN`, `MEDIA_BASE`, and `tools/media.py` (which reads `R2_BUCKET` from the environment and defaults to the author's bucket name). Change them together with their tests, then run `npm test`.
2. **Two Access applications**, one per stage, in your Cloudflare Zero Trust dashboard (nothing in the repo creates them; Known gaps (j)). Each has its own audience tag (64 hex) and a policy for your invitees. `web/tools/check-stage.ts` refuses a production build that carries staging's audience. The README and `web/tools/gen-wrangler.ts` say how the paths are written: an Access wildcard path does not cover its parent, so list `/room` beside `/room/*`, and `/api` beside `/api/*`.
   - **Whole host until you launch, then narrower.** The author put Access on the whole host of both stages first, so the replay page was never public before it was cleared, and narrowed the production application to the room and API paths at go-live (`STATUS.md`, Gates; `LOG.md`, the entry for Gate G). `web/tools/deploy-production.sh` assumes the whole host is still gated and sets `OWD_WHOLE_HOST=1` unless you set it empty. After narrowing, set it empty so `verify-live.sh` checks the public home page instead.
3. **Write your deploy environment file**, with references only (the same `<reference: …>` form as in E1), and point `ENV_OP` at it (`web/tools/deploy.sh`). The names the scripts read:
   ```
   CLOUDFLARE_API_TOKEN=<reference: deploy token item>
   CLOUDFLARE_ACCOUNT_ID=<reference: account item>
   OWD_TEAM_DOMAIN=<your-team>.cloudflareaccess.com
   OWD_POLICY_AUD=<reference: production audience item>
   OWD_POLICY_AUD_STAGING=<reference: staging audience item>
   # optional, per stage; staging can be set to 1
   OWD_CAP_READINGS_VISITOR_STAGING=1
   OWD_ROOM_OPEN_STAGING=1
   ```
   The model keys do **not** go in this file: `deploy.sh` says the build gets only the Cloudflare and Access values. The scripts also expect two things from a "hub" folder two levels above the repo (`OWD_HUB`): a second env file for `d1-migrate.sh` and a script `tools/scan-identifiers.sh`. Neither is in the repo (Known gaps (b)); write your own equivalents or edit the scripts.
4. **Create and migrate each stage's D1.**
   ```bash
   web/tools/d1-migrate.sh staging --create
   ```
   *See:* wrangler applying the four files in `web/migrations/`, with identifiers masked. Production needs `GO_LIVE=yes`. The D1 ids are looked up by name and never stored; the names are in `engine/src/cf-api.ts` (`D1_NAMES`).
5. **Set the four Worker secrets** per stage: `ANTHROPIC_API_KEY`, `RUNWAYML_API_SECRET`, `OWD_EMAIL_SALT`, `OWD_BANNED`. The repo holds no script for it (Known gaps (i)). The author's record is `wrangler secret put` under `op run`, the salt from `openssl rand -hex 32` piped in, and the banned list piped from its file; neither is echoed. For example (check your wrangler's `secret put --help`; I did not run these):
   ```bash
   openssl rand -hex 32 | op run --env-file=<deploy env> -- npx wrangler secret put OWD_EMAIL_SALT -c web/wrangler.stage.jsonc
   op run --env-file=<deploy env> -- npx wrangler secret put OWD_BANNED -c web/wrangler.stage.jsonc < banned.txt
   ```
   The salt needs at least 16 characters or the gate answers 503 (`web/src/lib/room/identity.ts`). A new salt gives every visitor a new hash, so their daily counts start again (this follows from the keyed hash). A secret set as a plain var makes `check-stage.ts` fail the build.
6. **Upload the room's start frame.** It must be a 1280x720 JPEG named `<node>-billed-last.jpg`, under 3.5 MB, made from a last frame of your own clip at node `n010` (`web/src/lib/room/store.ts`, `tools/media.py frame`). With R2 keys in the environment (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET`):
   ```bash
   uv run python tools/media.py frame-plan world/frames/n010-billed-last.jpg
   op run --env-file=<r2 env> -- uv run --with boto3 python tools/media.py frame world/frames/n010-billed-last.jpg
   ```
   Also put your bucket behind a public host and tell the code (step 1). Until the frame is valid the room says it is closed (`startFrame` in store.ts; `roomIsOpen` in wish.ts).
7. **Deploy staging.**
   ```bash
   web/tools/deploy-staging.sh
   ```
   What `deploy.sh` does, in order: builds with the stage's own environment (`stage.sh`: looks up the D1 ids, generates `wrangler.stage.jsonc`, runs `astro build`, runs `check-stage.ts`, then `wrangler deploy --dry-run`); scans the built files for identifiers; checks that no real id sits in a tracked file or in git history (`tracked-ids.ts`); runs `wrangler deploy` with its output masked; then runs `verify-live.sh`.
   What `check-stage.ts` refuses: the wrong Worker name, host, D1 or audience for the stage; `workers_dev` or preview URLs on; source maps; `.dev.vars`, `.env*`, test files or a `_redirects` in the built client; a secret carried as a plain var; any `run_worker_first` path other than `/room`, `/room/*`, `/api/*`; the e2e's test keys or fake-server addresses in a built file.
8. **Verify it live.** `verify-live.sh` runs inside the deploy. Signed out, every room and API path (odd spellings included) must go to Access's login; a forged Access header and a forged cookie must still end at the login; each `workers.dev` host must answer 404. `STATUS.md` records "13 of 13" checks passing on each stage for the author; I did not run it.
9. **One real wish on staging**, with every cap at 1 (`OWD_CAP_*_STAGING`) and `OWD_ROOM_OPEN_STAGING=1`. A reading is one Claude call; taking it starts two drafts, 60 credits (24 + 36). Watch `GET /api/room` and the page. The cron (`*/15 * * * *`) and the page's own polling move drafts along.
10. **Production**, only when you mean it:
    ```bash
    GO_LIVE=yes web/tools/deploy-production.sh
    ```
    The room opens only if `OWD_ROOM_OPEN` is `1` for that stage; it is `0` otherwise. Caps default to 2 readings a visitor a day, 10 in all, 500 credits a day, 2,000 a month, 20 arbiter calls a day (`DEFAULT_CAPS`, `web/src/lib/room/db.ts`).
11. **Promote or take down a wish.** Follow README.md, "The room: promoting a visitor's wish" and "Taking a wish down". The commands are `engine witness <vNNN> --stage ... --yes` (one Claude call and 120 credits), `engine room hide <vNNN> --stage ... --yes` (no paid call), then `tools/media.py room-delete`, then a purge of the media host's cache for the clip URLs. README.md's examples name the author's own env file path; use your own `.env.op` and add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` to it. Neither command is in your pickup.

## G. Common changes

Each change can be made and checked with no paid key. "Must pass" lists what you run afterwards. For G1 to G4 I made the change on a scratch copy of the repository (outside the repo, since removed), ran the tests named, and put the copy back.

### G1. Change a plain-words line

The plain-words layer is a second voice on the page, set from a text file. The sentence lives in two places and a test makes them agree.

1. Edit one sentence in `web/src/content/plainwords.ts` (a `band` line or a note).
2. Run `npm test -w web -- test/plainwords.test.ts`. *See:* one failure, "the words are the copy file, paragraph for paragraph, in order" (`web/test/plainwords.test.ts`, line 125).
3. Make the same edit, word for word, in `docs/plain-words-copy.md`. Run it again. *See:* all 14 tests pass.
4. *Must pass:* that file, then `npm test -w web`.

The same file also holds the rules the new words must meet: every digit has a source in the data, field words ("ledger", "arbiter" and so on) appear only inside quotes, the reading level is grade 6 or below, no sentence over 25 words (average 14 or less). I changed "away" to "gone" in one sentence and both steps behaved as described.

### G2. Reword a house rule

House rules are the arbiter's taste, in `engine/src/laws.ts` (`HOUSE_RULES`). They are sent with `laws.md` as the system text, so a change shows up in a snapshot.

1. Edit one rule. I changed "in plain sentences" to "in short plain sentences" in the rule about `reasoning`.
2. Run `npm test -w engine -- test/laws.test.ts test/golden.test.ts`. *See:* four failures, all in `engine/test/golden.test.ts`: "systemText on the real laws", "the room's request ...", "buildParams with no frame", and "callArbiter's second attempt ...". `laws.test.ts` passes unless you touched a rule it pins ("carries the six round-0 edits" and a few others); if so, update that test with the rule.
3. Read the snapshot diff, then accept it: `npm test -w engine -- test/golden.test.ts -u`. *See:* `engine/test/__snapshots__/golden.test.ts.snap` changed in three places, each the one line you edited, and nothing else.
4. *Must pass:* `npm test -w engine`. Then rebuild and redeploy the Worker if you run a room, because the room's request is built from the same code.

The existing world was read under the old rules. Re-reading it is `engine rewish`, which is paid; do not assume the old nodes follow your new wording.

### G3. Change a room cap

Two ways.

- **For one stage, no code change:** set `OWD_CAP_<NAME>` (production) or `OWD_CAP_<NAME>_STAGING` in the deploy environment. `gen-wrangler.ts` writes it into the generated config; `check-stage.ts` refuses anything but a whole number. *Must pass:* `npm test -w web -- tools/gen-wrangler.test.ts` ("lets staging set its own and leaves production alone").
- **Change the default:** edit `DEFAULT_CAPS` in `web/src/lib/room/db.ts`, and the same number in both stages of `web/wrangler.example.jsonc`. I changed the room-wide readings cap from 10 to 12. *See:* five failures in `npm test -w web -- src/lib/room tools`: `db.test.ts` ("defaults to 2, 10, 500 and 2,000 ...", "refuses the eleventh reading in the room ...", "lets exactly one of two concurrent reservations take the last slot") and `gen-wrangler.test.ts` ("writes the defaults as vars beside the Access vars", "lets staging set its own ..."). Update those tests to the new number: each must still test the boundary at the new cap (the eleventh reading becomes the thirteenth; the race is for the new last slot). Also check the tests that pass without an edit but may stop proving anything: in `db.test.ts`, "never over-spends under a crowd of concurrent reservations" (not the later test whose name starts the same way) sends readings from 5 visitors with 2 each, so it reaches the room cap only while the cap is 10 or less; above that, add visitors until visitors × the per-visitor cap is more than the room cap. The defaults are also written out in prose in this pack (checklist F10; DESIGN-INTENT.md section 7; the configuration table in ARCHITECTURE.md section 6): update those lines too. Leave `STATUS.md` alone: it is the author's record of what ran. `READINGS_ALL: '10'` in `web/tools/check-stage.test.ts` is a fixture, not the default, and needs no change. *Must pass:* `npm test -w web`.

If you change `OWD_CAP_READINGS_VISITOR`, the wording of "You have made today's two wishes" follows it (`visitorDayLine` in `web/src/lib/room/messages.ts`).

### G4. Reword a seed

`seeds.yaml` holds the ten seed wishes. I changed the text of one seed. *See:* no new failure (the unit suites did not mention seeds; `engine/test/seeds.test.ts` pins only ids and which seeds should fork). So no test proves the new wording works: that takes `engine seeds run ... --dry --yes`, which is paid. Adding or removing a seed is a bigger change: I added an eleventh and `engine/test/seeds.test.ts` and several tests in `engine/test/seeds-run.test.ts` failed, because they expect ten.

### G5. Reword a law (`laws.md`)

*By reading, not run.* `engine/test/laws.test.ts` pins the first line ("One Wish Dubplate: the laws") and the four numbered headings. The golden snapshot holds the full text of `laws.md` (it is the system text), so `engine/test/golden.test.ts` fails until you review and update it as in G2. `web/test/plainwords.test.ts` counts the numbered law lines and expects four. The same four laws are printed in README.md; no test compares the two (Known gaps (n)), so edit it by hand.

### G6. Reword a line the room shows

Edit `MESSAGES` in `web/src/lib/room/messages.ts`. The unit suite passes unchanged (I changed `closed` and ran `npm test -w web`: all 948 passed), because the tests read the text from `MESSAGES` itself. The room e2e does not: `web/e2e-room/ssr.spec.ts` (line 164) holds the "closed" line word for word, and I did not run that suite. Keep the numbers in `wish_length` and `field_length` equal to `WISH_TEXT_MAX` and `WISH_FIELD_MAX` in `web/src/lib/room/wish.ts` by hand (Known gaps (l)).

### Which change to make first

**G1, a plain-words line.** It takes a few minutes, needs no key, touches two files, and the failing test tells you exactly what is missing. It also teaches the pairing between the text file and the code, and the rules the words are held to.

## H. Before you ship

1. **Replace the media**, and everything that points at it (the media section at the top, and F step 1). Search for the author's host name in `web/src`, `web/tools`, `tools` and the tests. `grep -rn 'studionephele' web/src tools web/tools` is a start.
2. **Change the footer and the links to your own.** `web/src/pages/index.astro` links to the author's repository and film. Keep the CC BY credit for the genesis frame, and change `web/test/footer.test.ts` and `web/e2e/page.spec.ts` with it if you change that line.
3. **Run everything once more, on the commit you will deploy:** `npm test`, `npm run check`, `npm run lint`, `npm run e2e -w web`, `npm run e2e:worst -w web`, `npm run e2e:room -w web`, and `python3 -m unittest discover -s tools -p 'test_media.py'`. Note which tests are still pinned to the author's world and update them (Known gaps (e)).
4. **Check what you are about to publish for secrets and real ids.** `check-stage.ts` and `tracked-ids.ts` do this for Cloudflare ids and the model keys, from your environment. They do not scan for anything else; add your own scan (Known gaps (b)).
5. **Keep the room closed until it is ready.** `OWD_ROOM_OPEN` is `0` unless a stage sets it `1`. The room also stays closed if the start frame, the banned list, a key, D1, R2 or the prefix is missing.
6. **Set spending limits on your own accounts**, not only the code's. The code's limits are the room's caps, `--max-credits`, and the 7,000-credit stop in `engine/src/runway.ts`, which counts only what is logged in `runs/runway-calls.jsonl`. Room spend is not in that log; the room's own caps and D1 counters govern it.
7. **Indexing.** Only a production stage build is indexable; every other build, and the room always, sends `noindex` (`web/src/lib/robots.ts`, `web/src/lib/room/headers.ts`).
8. **Say what the page stores and sends** (TELEMETRY.md) to the people who use your room, and make sure it matches what you change.
9. **Plan who reads `STATUS.md`, `LOG.md` and `docs/superpowers/plans/`.** They are the author's record of how it was built, and they name tools and folders in the author's private setup that you cannot follow. They are useful for why; do not use them for how.
