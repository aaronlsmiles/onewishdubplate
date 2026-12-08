# Does Line Art Hide Less? (P62), status

Card: P62 · Started: 5 Dec 2026 · Public slug: `does-line-art-hide-less` (title and slug cleared 5 Dec 2026, name sweep in the hub plan folder; picked 6 Dec 2026, hub call 17).
Plan: hub `prototypes/plans/p62-line-art-hides-less/plan-2026-12-05.md`. Calls: hub `docs/p62-calls.md`. Beads: epic `studio-4dj`.

P02's ten wishes are rerun from different first frames of the same railway yard. Every frame has the same wish text and the same seed. The test asks whether line art leaves a video model nowhere to hide its mistakes, and whether drawing guides under the ink help it hold form.

## Criteria (frozen 5 Dec 2026, from the approved plan)

- **Arms.** L (est-line-2, the line art). Hd (painted) and Hp (photographic), both black and white with every edge where est-line-2 has it. C (est-line-2's ink over a blue construction layer). N (the same blue strokes, scrambled). L′ and N′ (L and N at a second seed, the noise floor). That makes 70 clips of 3 s on Gen-4.5.
- **Edge rule for Hd and Hp frames:** [frames/EDGE-RULE.md](frames/EDGE-RULE.md). Frozen before any candidate existed: recall ≥ 0.80 and alignment ≥ 0.50 at 3 px, with too-dense frames failing.
- **Success.** A result counts only when it "meets": a paired per-wish direction on at least 7 of 10 wishes *and* a summed gap above the noise floor. The noise floor is the larger of |L − L′| and |N − N′|.
  - **A1, A2** (headline): M1 (inspect count of added plus removed features) is higher in L than in Hd, and higher in L than in Hp. M2 (Claude's glance) decides how to read it.
  - **B1** (primary for the constructed register): M1 is lower in C than in N. Cells (i)–(iv) are pre-stated in the plan.
  - **Forecast, registered:** A, glance L > H with inspect closer; B, cell (i), promotion rather than protection.
- **Kill rules.**
  - A family whose noise floor exceeds half an arm's summed M1 is reported as "not separable at ten wishes".
  - An arm with no frame passing the edge rule is dropped before registration, and the drop is recorded.
  - At most two triggered chains, each on Aaron's go.
- **Budget.** 9 days (9.25 planned); £45 on the card. The plan expects about £37, with £47 worst case if both triggers fire. Hard stop at 4,300 credits on P62's own log (`p62/runs/runway-calls.jsonl`).

## Rounds

| # | Date | What was tried | Result | Kept? | £ |
|---|---|---|---|---|---|
| 0 | 5 Dec | Edge rule calibrated on est-line-2 against itself, six other StillDrawn panels and synthetic texture | v1.0 (raw shift drop) and v1.1 (zero-filled shift) let dense texture pass. v1.2 (wrapping shift, 11 px margin, chance-corrected recall) separates every row. | v1.2 frozen | 0 |
| 0b | 6 Dec | Density probe before any candidate: 32 unrelated stills (real photographs, Nano Banana 2.1 photographic stills, other generated stills), black and white, through the frozen tool | Line density 0.04–0.23; a faithful yard frame with each one's texture passed all 32 (shifted recall at most 0.927, under the 0.99 too-dense line) | Rule unchanged (hub call 18) | 0 |
| 1 | 6 Dec | Phase 1 engine: `swap ask` (each wish text only, on its own empty world, with the caption and house rules 1, 4 and 6 from a strings file) and `swap render` (one frozen answer from one first frame at one seed, on `p62/runs/runway-calls.jsonl` with a 4,300 stop). TDD sub-plan in the hub plan folder; golden snapshots taken first | Engine 519 passed + 1 skipped, web 948; golden entries unchanged; `swap` end to end on fakes; code review (Opus 5.5 · high) found nothing critical; its fixes are in `72e9cad` | Yes (hub calls 19–20) | 0 |
| 2a | 6 Dec | Hd locally: Illustrious-XL v0.1 + MistoLine, denoise 1.0, 1344×768 control. Round 1: seed 2120 at strength 0.8 both polarities and 1.0, seeds 2121–2123 at 1.0. Round 2: seeds 2124–2127, dawn prompt. Round 3: seeds 2124, 2120, 2126 at 1.2, dawn prompt | MistoLine follows only the inverted control (white lines on black), which turns the yard to night. 2 of 13 pass: `hd-2120-s1.0-neg` (0.953 / 0.772, night) and `hd-2120-s1.2-neg-dawn` (0.987 / 0.926, grey daylight). The painterly seeds drift off the edges | 2 passing (hub call 22) | 0 |
| 2b | 6 Dec | Hp via Nano Banana 2.1: 12 stills at 2752:1536 from est-line-2 as reference, three prompt variants, registered to 1344×768 by scale and translation | 0 of 12 pass (alignment −0.06 to 0.18). The best translation within ±24 px still reaches only 0.17: the model redraws the perspective and moves the poles, so it is structural, not registration | Route dropped (hub call 21) | 0.55 |
| 2b′ | 6 Dec | Hp fallback per call 1: RealVisXL V5.0 (fp16, commit ac93e0d) + MistoLine locally, inverted control, seeds 2120–2122 at strengths 1.0 and 1.2 | 4 of 6 pass, alignment 0.53–0.57 | 4 passing (hub call 21) | 0 |
| 2d-mj | 7 Dec | Hd: the Midjourney Retexture jobs from Aaron's Niji sitting (hub `plans/2026-12-05-niji-panel-test/`), J10 (default model 8.2) and J11 (niji 7), 4 frames each from est-line-2 at 1456×832, through the frozen rule unchanged (1.2, hash checked). | **0 of 8 pass.** Recall 0.51–0.77 (needs 0.80), alignment 0.07–0.28 (needs 0.50), line density 0.11–0.16 (not too dense). Retexture keeps the layout but moves edges more than 3 px. Aaron's picks J10-3 (sepia) and J10-4 fail. `p62/frames/edge-check-2026-12-07-mj.json`, hashes `candidates-2026-12-07-mj.sha256`; hub call 25. | No: Hd stays with the local pool | £0 (subscription) |
| 2e | 7 Dec | **Picks (Aaron: "go with your recommendation"):** Hd `hd-2120-s1.2-neg-dawn` (recall 0.987, alignment 0.926), Hp `hpl-2122-s1.0` (0.889, 0.570). Each kept at 1344×768 and given the pinned crop (`GENESIS_CROP`, centre, no scaling) to 1280×720; committed in `p62/frames/picked/` with `SHA256SUMS` (the 1344×768 hashes match `candidates-2026-12-06.sha256`). | Aaron asked why the Nano Banana frames failed when they look better: they redraw the yard (train bodies, poles and rails move by more than 3 px), so the drawing's edges land on gravel and wire texture by luck; overlays in hub `picks-2026-12-06/why-nano-banana-failed-*.png`; hub calls 26–27. | Yes: L, Hd and Hp frames fixed | £0 |
| 2b″ | 7 Dec | Hp look round (Aaron: "try it"): RealVisXL V5.0 + MistoLine, img2img from Nano Banana candidates hp-a-1 and hp-b-2 (their look) under the drawing's inverted control (its structure), seed 2122, control 1.2, denoise 0.65 and 0.8, through the frozen rule unchanged | **4 of 4 pass**, recall 0.91–0.93, alignment 0.65–0.71 (the current pick: 0.57). Grainier, more weathered, closer to the Nano Banana look; `edge-check-2026-12-07-r4.json`, hashes `candidates-2026-12-07-r4.sha256`; hub call 29 | Yes: Aaron took it ("go with your recommendation", hub call 31); `hplk-hp-a-1-d0.8-2122-s1.2` is the Hp pick, `hpl-2122-s1.0` moved to `picked/superseded/` | £0 |
| 2c | 8 Dec | Construction layer by code (`p62/tools/construction` 1.1, TDD, 60 tests): vanishing points (LSD + RANSAC) with a fan, horizon and parallels; cross-contours from Depth Anything V2 Small (Apache-2.0, pinned, CPU) on the picked Hd; ellipses round seven hand-marked lamps; one stroke list of 85; C under the ink in non-photo blue; N rigidly scrambled, seed 2062, inside the crop box. The look fixed a stubby fan, ruled-paper ground lines and contours that retraced silhouettes (hub call 32) | Separability holds: C and N equal L in every non-blue pixel. Ink hides 47% of C's guides and 32% of N's, so C shows 25% less blue (11,123 px against 14,830). Candidate N-matched (`nm-*`): each stroke shows as much blue as in C, 11,321 px (hub call 33) | Waiting on Aaron's sheet: C, and N or N-matched | 0 |
| 2c′ | 8 Dec | Guides made heavier so they survive downscaling (perspective and ellipse 2.0 px, axes and contours 1.75; tool 1.2, 63 tests); same 85 strokes | Visible blue at 1280×720: C 19,256 px, N-matched 19,600 (+1.8%), uniform N 23,822 | Yes: Aaron approved C, and N-matched as arm N (hub call 34); copied to `frames/picked/` (`c-construction-*`, `n-matched-seed2062-*`) with stroke lists and hashes | 0 |
| 3a | 8 Dec | Phase 3, the arbiter strings and the ten swap answers: a full frame inventory with no medium word, house rules 1, 4 and 6 reworded (`strings.json`); each wish asked text-only on an empty world, with an acceptance rule written first (hub call 36) | 9 of 10 accepted (s06 at the second ask). **s07 failed 8 of 8** on "line of coaches", which the engine's medium-word scan refuses; stopped at 19 calls, about $0.95. Inventory fit: 0 faults against 41 in round 1b's text-only prompts. `runs/swap*/`, `runs/swap-checks.json` (hub call 42) | Nine kept; s07 waits on Aaron | 0.75 |
| 3b | 8 Dec | The rubric (`rubric/`), two blind agents (`agents/`), and calibration on 22 clips from no P62 arm, with the split and pass mark written first (`calibration/RECORD.md`) | Tune 1: inspect missed (7 of 9 within 1, +1.33); four rules reworded. Tune 2: both modes agree. **Hold-out, once: glance 9 of 9 within 1; inspect 7 of 9 (78% against the 80% mark), +0.67: a miss by one clip.** Blue-stroke rules on five made-by-code clips: both counters match the expected answers, cell for cell. Price brief: yes on 1 of 7 round 1b clips, 6 of 10 shipped clips (hub call 43) | Rubric not reworded after the hold-out; the miss goes to Aaron | 0 |
| 3c | 8 Dec | The registered tools, test-first: `tools/pack` 1.0 (24 tests), `tools/sample` 1.1 (12), `tools/m5` 1.0 (15), `tools/tally` 1.3 (49) | m5: masked C and N match L's line metrics on still clips (`calibration/m5-calibration.json`). **The sample page's browser run-through was refused by the permission check and has not been run.** Noise floor registered as the signed sums after a simulation (`calibration/floor_sim.py`; hub call 40) | Yes, except the page's browser test | 0 |
| 3d | 8 Dec | Draft `PREREGISTRATION.md` and the Gate R pack (hub plan folder, `gate-r-pack-2026-12-08.md`), sent for the expert read | Expert read: **ACCEPT WITH CHANGES**, no blocks, seven fixes before the freeze; four are done, three wait on Aaron's answers (hub call 44) | Waiting on Aaron at Gate R | 0 |

## Run log

| Date | Task | From | To | Why |
|---|---|---|---|---|
| 6 Dec | Phase 1 engine build | — | Sonnet 5.5 · high, one subagent for all eight tasks | The tasks are sequential and share one file (`cli.ts`) |
| 6 Dec | Phase 2d edge check | Haiku 5.5 · low · subagent | Controller, inline | One command per round; not worth a dispatch |
| 6 Dec | Hp route | Nano Banana 2.1 | RealVisXL V5.0 locally (the plan's named fallback) | No Nano Banana candidate passed |
| 8 Dec | Phase 2c build (Tasks 1–9) | — | Sonnet 5.5 · high, one subagent | The plan's Run line; tasks share one package |
| 8 Dec | Phase 2c look fixes and N-matched | — | Controller (Opus 5.5 · high), inline, TDD | Small changes found by looking; not worth a dispatch |
| 8 Dec | Phase 2c heavier guides (tool 1.2) | — | Controller (Opus 5.5 · high), inline, TDD | Aaron's go on the recommendation; a weight change and a rebuild |
| 8 Dec | Phase 3 builders | Sonnet 5.5 · medium, one subagent | Two Sonnet 5.5 · medium subagents side by side (pack and sample; m5 and tally) | The four tools sit in separate folders |
| 8 Dec | The ten swap answers | Opus 5.5 · medium · subagent | The same, then five more asks of s07 by the controller inline | One command each; the fault was one word |
| 8 Dec | Calibration counters | — | `blind-feature-counter` on Opus 5.5 · high and Fable 5.2 · high, a fresh instance for every folder | The plan's Phase 5 pairing, used for calibration too |

## Spend: about £1.30 of £45 · Runway credits 72 (Hp stills, `p62/runs/image-calls.jsonl`); video credits 0 of the 4,300 stop on `p62/runs/runway-calls.jsonl`; arbiter about $0.95 (19 calls, `p62/runs/swap*/arbiter-calls.jsonl`)

## Links: demo (none yet) · film (none yet) · thesis (none yet) · repo https://github.com/aaronlsmiles/onewishdubplate (p62/)

## Next

1. ~~Aaron's picks (Phase 2e)~~ Done 7 Dec: Hd `hd-2120-s1.2-neg-dawn` (hub call 26), Hp `hplk-hp-a-1-d0.8-2122-s1.2` (hub call 31, replacing `hpl-2122-s1.0`), cropped and hashed in `p62/frames/picked/`.
2. ~~The Midjourney Retexture jobs join the Hd pool~~ Done 7 Dec (round 2d-mj): 0 of 8 pass the frozen rule, so Hd picks from the local pool.
3. ~~Phase 2c, the construction layer~~ Built 8 Dec (round 2c): frames in `p62/frames/construction/`, hashes in `picked/SHA256SUMS`, run record `construction/runs.json`.
4. ~~Aaron's C and N sheet~~ Approved 8 Dec (hub call 34): heavier guides, arm N is N-matched; both in `frames/picked/` with hashes.
5. **Phase 3, up to Gate R:** built 8 Dec (rounds 3a to 3d). **Waiting on Aaron's answers to the Gate R pack** (hub `prototypes/plans/p62-line-art-hides-less/gate-r-pack-2026-12-08.md`): the s07 prompt, the sample page's browser test, the hold-out miss, the noise floor, one seed or two, his sample's size, and the go.
6. **Then:** apply his answers and the expert's fixes, a fresh expert read, and registration (commit, manifest, tag `p62-registered`, Software Heritage), with publish-clearance and the identifier scan before the push. Nothing is pushed since `9fb6681`.
