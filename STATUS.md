# One Wish Dubplate — status
Card: P02 · Started: 1 Nov 2026 · Public slug: onewishdubplate (cleared 1 Nov 2026)
## Criteria (frozen 1 Nov 2026, Gate C)
- **Success:**
  1. Ten seed wishes produce coherent grant + price pairs with at most one regeneration each, judged at Gate P and Gate F and recorded per node.
  2. Accrete and fork both occur in the seed world, and the ledger persists and agrees with `ledger()` on the page and in the CLI.
  3. The replay page, the film and the essay are live and cleared.
  4. The room works for one real invitee on staging and in production under its caps.
- **Kill rule:** at Gate P, fewer than 6 of 10 right-hand probes read as "the price" of the left to the author and one blind viewer → stop the chain, rework the house rules, re-run round 0 free, re-probe failures only. A second failure ends paid generation and the card ships as text + stills with the finding reported.
- **Budget:** 10 focused days; £40 on API; hard stop in the engine at 7,000 credits (about £55) across `runs/runway-calls.jsonl`, a backstop above the forecast; `--max-credits` on every run, default 400.
- **Spend forecast:** eval 24 credits; probes ~480; a failed kill-rule round re-probes up to 480; finals ~1,200; regenerations up to 1,200 (one per wish, both lanes); room drafts up to 1,000 during the build; Claude ~£5; narration on the existing plan, not counted. Typical about £25; worst 4,384 credits (about £34) plus Claude, about £40.
- **Outside the budget:** the room's running cost after launch. Its caps are daily (2 wishes per invitee, 10 in all, 500 credits), at most about £4 a day; a monthly ceiling is to be set before sub-plan D.
- **Gates before paid work:** no paid call before Gate C (these criteria frozen); no Runway call before Gate T (credits and tier confirmed). Every Runway call goes through the engine's client with `--yes` and `--max-credits` and writes the `pre`, `created` and `final` spend-log rows.
## Rounds
| # | Date | What was tried | Result | Kept? | £ |
|---|---|---|---|---|---|
| 0 | 1 Nov 2026 | Ten seeds, text only, both witness modes (21 Opus calls) | 2 of 3 forks (s06 accreted in both modes; reword); prices 8 inevitable / 2 plausible / 0 arbitrary per mode; one re-call, no errors; cache works | n/a | £0.77 |
| eval | 2 Nov 2026 | `engine eval`: one 2 s Gen-4.5 probe on the genesis frame | 24 credits charged (24 estimated); 1280×720, 24 fps, 49 frames; the ink yard held, no text; 63 s wait | n/a (gate) | £0.19 |
| seeds | 2 Nov 2026 | The real seeds run, readback, into the canonical `world/world.json` (10 Opus calls, no re-calls) | 3 of 3 forks (s06 → n002, s08 → n001, s09 → n004); prices 8 inevitable / 2 plausible / 0 arbitrary; state drift, prompt endings and paid_by fixed; ledger agrees by hand | yes (canonical world) | £0.35 |
| 1 | 2 Nov 2026 | Probes: ten nodes, both lanes, 2 s | 20 calls, 480 credits charged (480 estimated), all exit 0; ink held, no text; controller's pre-read 1 yes / 5 partly / 4 no: the billed lane chains on its own and never carries the wish, and 2 s ends where the prices begin | no: voided at Gate P (faulty instrument, not a strike) | £3.80 |
| rewish | 2 Nov 2026 | `engine rewish --from n001` under one chain (sub-plan B2), readback, 13 Opus calls (3 re-calls on `taken_from`) | Structure unchanged at all ten nodes, clips kept; prices 7 inevitable / 3 plausible / 0 arbitrary; `price.at_seconds` 1 (n001, n003, n004, n010) or 2; all 20 prompts pass the timing, start-frame, ending, length and name checks; round 1's probes voided at Gate P (not a strike) | yes (answers for the re-probe) | £0.48 |
| 1b | 2 Nov 2026 | Re-probe under one chain: ten nodes, both lanes (wished 2 s, billed 3 s, regen 1) | 20 calls, 600 credits charged (600 estimated), all exit 0; both lanes of each node share the parent's billed frame and a seed; ink held, no text; controller's pre-read 5 yes / 4 partly / 1 no (n007 no; n002, n004, n005, n009 partly) | Gate P pending | £4.75 |
| 2 | 2 Nov 2026 | Sub-plan B3, the arbiter sees the frame: `rewish --only` then `render --probe --regen`, node by node, n002–n010 (13 Opus calls with the start frame as an image; 18 Gen-4.5 calls, regen 2) | 540 credits charged (540 estimated), all renders exit 0; structure unchanged; no hallucinated river or rain; no stillness prices; n010 re-asked on its third run, after the re-call hint fix c50331c; controller's pre-read 8 yes (3 weak) / 2 no (n004, n006) | yes: Gate P (last) passes, author 8 / rater 6 | £4.83 |
| 3 | 3 Nov 2026 | Finals (4.3): ten nodes in seed order, both lanes, 5 s, each from its parent's billed final frame | 20 calls, 1,200 credits charged (1,200 estimated), all exit 0; no regenerations (no logged reason applied); ink held, no text, no cuts; controller's pre-read 10 yes (n006, n009 weak); finals drift from the probes down the chain | Gate F pending | £9.50 |
| room-1 | 3 Nov 2026 | D5: Aaron's one real wish on staging ("I wish for a million dollars!"), 1 Opus call with the start frame, then one take of two Gen-4.5 drafts (wished 2 s, billed 3 s); the take was sent twice at once | Reading in 24 s (4,308 in, 1,974 out); one take went through and one was refused 409, so 60 credits were charged once (24 + 36); both drafts succeeded under `room-staging/` with 128-bit keys; the 15-minute cron finished the row (the tab's island did not know of the scripted take); the visitors' bill reads 8 wishes, 7 standing, 23 charge-wishes, 2,076 credits | n/a (gate) | £0.53 |
| promote-1 | 3 Nov 2026 | `engine witness v001 --stage staging`: Aaron's wish promoted into the canonical world, re-read at the new "Room" branch (b4, from n010), readback taken by Aaron, then both 5 s finals | n011 accretes (standing price: the rain washes the notes to blank pulp); 1 Opus call, 120 credits charged (120 estimated); ink held, no text; row v001 marked promoted; finals mirrored to `v1/`; page rebuilt; 16 world-pinned tests and a worst-case fixture fixed (`1c7af22`…`afb4b02`) | yes (canonical) | £0.99 |
| room-2 | 3 Nov 2026 | The optional live Take (kick-off step 4): Aaron's wish "Let the gulls sleep on the roof." in the production room, typed and taken in his signed-in Chrome on his go; 1 Opus call with the start frame, then one take of two Gen-4.5 drafts (wished 2 s, billed 3 s) | Reading accretes (nearest, forever; the roof pays); both drafts succeeded; the form's own `/api/task` polling seen live in the Worker tail (first poll 4 s after the take, backing off 3→4→7→8→10 s), `/api/room` re-reads on focus seen too; the page reloaded onto v1 at the next poll after the billed draft, the tile ringed on the lane | n/a (gate) | £0.53 |
## Run log
| Date | Task | From | To | Why |
|---|---|---|---|---|
| 1 Nov | Controller (0.1, wave-1 dispatch) | Opus 5.5 · high | Sonnet 5.5 | The session opened on Sonnet; tasks still ran at their own Run lines. Back on Opus 5.5 before the genesis pick. |
| 1 Nov | 0.2 scaffold | Sonnet 5.5 · medium | as planned | npm workspaces instead of pnpm (not installed); three small deviations accepted. |
| 1 Nov | 0.3 laws + seeds, 0.5 genesis crop | Haiku 5.5 · low | as planned | One agent ran both in sequence (two commits) to avoid two writers in one repo. |
| 1 Nov | 1.1 sub-plan A; 1.2, 1.3 | Opus 5.5 · high | as planned | |
| 1 Nov | 1.4 witness, seeds, CLI | Sonnet 5.5 · high | as planned | |
| 1 Nov | 1.5 review | Opus 5.5 · high | as planned, consolidated | One spec and one quality review over the whole core instead of two per task (the code was replay-verified); two fix rounds and a re-review, all Opus 5.5 · high. |
| 1 Nov | 2.1 round 0 | Opus 5.5 · medium | as planned | |
| 1 Nov | Gate W change + house rules | Sonnet 5.5 · high | as planned (1.4's line) | |
| 1–2 Nov | 3.1 sub-plan B | Opus 5.5 · high | as planned | Replay-verified on a scratch worktree. |
| 2 Nov | 3.2 client + hard stop | Opus 5.5 · high | as planned | |
| 2 Nov | 3.3 frames + chain; 3.4 CLI; real seeds run | Sonnet 5.5 · high | as planned | Reviews consolidated after the four tasks, as at 1.5. |
| 2 Nov | Sub-plan B reviews, fixes, re-reviews | Opus 5.5 · high | as planned | Two fix rounds (money path: clip safety, `--adopt` provenance, spend-log refusals). |
| 2 Nov | 3.5 eval (paid) | Opus 5.5 · medium | as planned | |
| 2 Nov | 4.0 real seeds run | Opus 5.5 · medium | as planned | |
| 2 Nov | 4.1 round 1 probes (paid) | Opus 5.5 · medium | as planned | |
| 2 Nov | 4.2b rewish (paid) | Opus 5.5 · medium | as planned | |
| 2 Nov | 4.2b re-probe (paid) | Opus 5.5 · medium | as planned | |
| 2 Nov | 4.2c last round (paid) | Opus 5.5 · medium | as planned | n010's re-ask exited 1 twice (`taken_from`); after the re-call hint fix c50331c (Aaron's go) its third run passed and was probed. |
| 3 Nov | 7.1 critique (two isolated assessments) | Opus 5.5 · high · main | general-purpose subagents (inherit Opus) | The critique playbook requires A and B in isolated subagents. |
| 3 Nov | 7.1 fixes, motion, polish | Opus 5.5 · high · main | as planned | |
| 3 Nov | 7.2 verify | Sonnet 5.5 · medium · subagent | as planned | |
## Decided after the freeze
These add to the criteria above; they don't change them.
- **The room's monthly ceiling: 2,000 credits** (about £16, 40 visitor wishes), a D1 month counter beside the daily caps; past it the room says so and makes no call. One var, `OWD_MONTHLY_CREDITS`.
- **Readback, take only (Gate W).** The wisher sees the reading and can take it, never reword it. In the room an arbiter call counts against the day's wishes whether or not it is taken.
- **The readings ledger** (`docs/readings.md`): every choice the laws left open, in plain words, with the way back. Fork reading B is the default; reading A is one switch away (`LEDGER_RULES`).
## Gates
| Gate | Date | Result |
|---|---|---|
| N | 1 Nov | Recorded: One Wish Dubplate, `onewishdubplate` |
| C | 1 Nov | Criteria frozen |
| W | 1 Nov | Readback, take only (no reword) |
| S | 1 Nov | Seeds approved with s06 "Let the river run dry." and s10 "Let me stay here."; genesis panel est-line-2 |
| T | 2 Nov | Credits and tier confirmed; go on the 24-credit eval |
| P (1st sitting) | 2 Nov | Round 1 voided as a faulty instrument (not a strike); option 3, one chain and a promise |
| P | 2 Nov | Round 1b: author 5 of 10, blind Claude rater 7 of 10 (one of three decoys passed). **Kill rule fires: first strike.** |
| P (last) | 3 Nov | Round 2: author 8 of 10, blind Claude rater 6 of 10 (one of three decoys passed). **Passes.** n002's price lands on a carriage, not the buildings (the renderer); n004's "bleed" is the chain's standing prices |
| F | 3 Nov | Go on the finals (4.3): ten nodes in seed order, both lanes, 5 s, about 1,200 credits; one regeneration per node on a logged reason; then 4.4 |
| F (judged) | 3 Nov | Author 7 of 10 (no on n004, n006, n010). n006 and n010 regenerated (billed lane, 120 credits: the bill dropped the grant); n004 kept as a no (a redo would re-render n005–n010). Re-mark: both yes. **Gate F: 9 of 10** |
## Spend: £27.67 of £40 (Claude £2.29; Runway 3,204 credits ≈ £25.38) · £ per keeper: n/a
## Clearance
| Date | What | Checks | Result |
|---|---|---|---|
| 3 Nov | The 81 clips in `world/clips` (probes, finals, eval), for the public media host (task 4.4) | `p02-scan.sh` (banned list + identifiers) on the repo, including every generation prompt in `world/world.json`: exit 0. Runner and controller looked at every final for on-screen text: none. Genesis frame from StillDrawn's published panel est-line-2 (cleared). No people, no audio. Embedded C2PA manifest: "Runway Video Generation 4.5.0", IPTC trainedAlgorithmicMedia, an ingredient thumbnail of our own start frame; no prompt, account or identifier (kept as provenance) | Pass. Open for the page's clearance: the clips' licence (StillDrawn's Runway terms §5 item applies if CC-BY) and the generated-model credit |
## Links: demo · film · thesis · repo
_None yet._
## Next
Done 3 Nov: **Phase 5 built and polished** (polish `572972d`…`92da9dc`: impeccable critique 24/36 and fixes, the price flash now opacity-only, break-ui worst cases fixed with a dev-only harness `OWD_WORST=1`); inspect 0 FAIL at 1440/1024/768/390/360, layer on and off. Phase 7.1's design pass is done early for the replay page, `/review-animations` included (Approve; its follow-ups and Aaron's two-line prices are `726d697`); 7.2's remaining worst cases (one-word wish, ten forks, a wish with no clips, non-Latin text, zero visitors) run with the room. **Phase 6 under way** (hub call 73): sub-plan D `4fa52ec`; D1–D4 built, reviewed (spec, quality, security) and fixed in three rounds R1–R3 (`04d3ea7` … `fec88f5`; engine 446, web 906, room e2e 116), all on fakes, nothing paid or deployed. **Gate A done 3 Nov** (Aaron: the two Access apps, staging and production on the whole host; both AUDs in 1Password, 64 hex each, distinct, both recognised by Access; the AUD-to-host pairing is proved live at D5, since the deploy token has no Access read scope; the Anthropic workspace limit is on his soft to-do list). **D5 done 3 Nov** (call 75–76; sub-plan D "D5 so far"): staging and production live behind Access (production caps 2/10/500/2000/20, open; verify-live 13 of 13 on each, the whole-host mode `OWD_WHOLE_HOST` until Gate G), Aaron's real wish end to end on staging (the double take charged once), promoted as **n011** on the canonical "Room" branch and redeployed to both. Workers Paid (Aaron, 3 Nov). **Phase 7 done 3 Nov** (hub calls 77–79): the room's design pass and verification. Decisions 1–5 from the closing session applied (the Room branch named for what it is; two additive plain-words sentences; the tab drawing capped at 440 px, 384 px in the room, scrolling inside itself; the wishbox re-reads the room and follows a 409 taken; the price in words in the 1440 gap, the room opening on the visitors' lane). `impeccable critique` 25/40 (no P0, three P1, two P2), all fixed on Aaron's four answers: a compact wishbox, the visitor's words, the consequence and the effect before Take it, outline tiles with words, the arrival on the tab. `improve-animations` (two LOW plans, done), `/review-animations` **Approve** (Aaron), `impeccable` polish. 7.2 verify (Sonnet): three break-ui defects fixed (ten nested forks, unspaced Chinese, a long unbroken word), two seeded rooms (worst, twoforks) and their specs; inspect `--app` 0 FAIL at 1440/768/390 on three rooms. A live look on staging found overlapping totals in the wide column (fixed, `ef72e3a`). Tests: web 922, check 0, replay e2e 90, worst 30, room e2e 222 (2 skipped). Staging and production redeployed (production `29ab0b33`), verify-live 13 of 13 on each. No paid calls. **Phase 8 (4 Nov):** the film is cut and **signed off by Aaron** (`film/out/film-16x9.mp4`, 108 s, −14 LUFS; script, Suno score, Hume voice, beat 7 from the live room). **Next:** the poster and silent loop, `publish-clearance` on the film, the films to R2; then Phase 9, the essay. The live Take ran on production 3 Nov (room-2, Aaron's go): the form's own polling confirmed; production's lane holds v1 "Let the gulls sleep on the roof.". Aaron was added to production's Access app ("Aaron only" policy).
