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

## Run log

| Date | Task | From | To | Why |
|---|---|---|---|---|

## Spend: £0 of £45 · Runway credits 0 of the 4,300 stop

## Links: demo (none yet) · film (none yet) · thesis (none yet) · repo https://github.com/aaronlsmiles/onewishdubplate (p62/)

## Next

1. Aaron's Midjourney sitting before the 7 Dec renewal (hub `plans/2026-12-05-niji-panel-test/`). Its two Retexture jobs are Hd candidates, judged by the frozen edge rule.
2. Phase 1: engine changes (`swap`, parameterised caption and house rules, P62's own spend log), written first as a TDD sub-plan.
