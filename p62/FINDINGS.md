# Does Line Art Hide Less? Findings (P62)

19 December 2026. Registered in `p62/PREREGISTRATION.md` at the tag `p62-registered`, with one dated deviation (its §16). Verdicts are from `tools/tally` 1.5 (`p62/runs/tally/verdict/`, key `2ad28c75fed0`). This gives counts and examples, not statistical significance.

Written by Claude (Fable 5.2) from the tally, count and record files only. The writer opened no clip and no frame.

## 1. The answer

**Not shown at ten wishes.** The study asked whether a line drawing shows more unasked changes than a painted or a photographic picture of the same railway yard, and whether construction guides under the ink help the video model hold the drawing. Every registered hypothesis **does not meet** its rule: that line art shows more unasked changes than the painted look (A1) or the photographic look (A2), that the guides give fewer than the same strokes scrambled (B1), and each further cell of B. Almost every comparison is also **not separable**: the swing between two seeds of one arm is too large, beside counts this small, for the rule to tell two arms apart. So this run, at ten wishes and two seeds, could not tell the arms apart. It does not mean the arms are the same, and nothing here says the medium makes no difference. One comparison was separable, and it runs the other way from the forecast: at Claude's glance (the quick-look count, M2) the painted look showed more unasked changes than the line drawing. It was higher on 5 of the 10 wishes, short of the 7 the rule needs, and no hypothesis was registered in that direction.

## 2. What was run

Ten wishes, each asked once in words and rendered by Runway's Gen-4.5 from five first frames at two seeds: 100 clips, all complete, no wish incomplete.

| Arm | First frame |
|---|---|
| L | The line drawing P02 uses |
| Hd | The same yard in a painted look, black and white |
| Hp | The same yard in a photographic look, black and white |
| C | The drawing over 85 pale blue construction strokes |
| N | The drawing over the same 85 strokes, scrambled |

Two blind counters (Claude Opus 5.5 and Claude Fable 5.2) listed what was added, removed or altered between each clip's start and end, and marked each event asked or not asked.

- **M1 (primary):** unasked added + removed events on inspection (first and last frames at full size).
- **M2:** the same count at Claude's glance (one strip of five small frames). It stands in for a reader's glance and is not one.

A clip's value is the mean of the two counters, and an arm's value for a wish is the mean of its two seeds. Sums are over the ten wishes; divide by ten for a mean per clip.

**The rule.** "X above Y meets" when X is higher on at least 7 of the 10 wishes (a tie is not higher) and the summed gap is larger than the noise floor. A comparison is "not separable" when the floor is more than half of the larger arm's sum. "Does not meet" means "not shown at ten wishes", never "no difference".

## 3. The noise floor

The floor comes from the two seeds of each arm: the summed difference between first-seed and second-seed clips, largest arm, divided by √2.

| Measure | L | Hd | Hp | C | N | Floor | Set by |
|---|---|---|---|---|---|---|---|
| M1, first seed minus second, summed | 1.5 | 10.0 | 1.0 | −1.0 | 4.5 | 7.071 | Hd |
| M2, first seed minus second, summed | 3.5 | 3.5 | 1.0 | −1.5 | −0.5 | 2.475 | L (Hd's swing is the same size) |

On M1 the painted arm sets the floor. Its first-seed clips summed to 15.5 unasked events and its second-seed clips to 5.5: the same frame and prompts at a different seed moved the count by 10. No gap between two compared arms came near that (the largest on M1 is 4.75; painted and photographic, not a registered pair, are 5.5 apart). The floor is also more than half of the largest arm sum (Hd, 10.5), so every M1 comparison is "not separable" whatever its gap, including C against N, which does not involve Hd.

*Corrected 28 December 2026: this said no gap between two arms came near that; the sentence is true of the compared pairs only.*

The stricter floor (each wish's difference made absolute first) is 7.071 for M1 and 3.889 for M2. No comparison would have met under it either.

## 4. Registered verdicts

Each cell reads: wishes of 10 where the first-named arm is higher; summed gap; separability. "Meets" is false in every cell of both tables, for the mean and for each counter alone.

**M1, on inspection.** Floors: mean 7.071, Fable alone 8.485, Opus alone 5.657, each set by Hd.

| Comparison | Verdict | Mean of counters | Fable alone | Opus alone |
|---|---|---|---|---|
| **A1:** L above Hd | **does not meet** | 3; −4.75; not separable | 2; −5.0; not separable | 2; −4.5; not separable |
| **A2:** L above Hp | **does not meet** | 4; +0.75; not separable | 2; +0.5; not separable | 4; +1.0; not separable |
| **B1,** cell (ii): N above C | **does not meet** | 5; −1.25; not separable | 4; −3.0; not separable | 3; +0.5; not separable |
| Cell (iv): C above N | **does not meet** | 5; +1.25; not separable | 5; +3.0; not separable | 4; −0.5; not separable |
| Cell (iii), part 1: L above C | **does not meet** | 2; −1.75; not separable | 1; −4.0; not separable | 4; +0.5; not separable |
| Cell (iii), part 2: L above N | **does not meet** | 4; −0.5; not separable | 3; −1.0; not separable | 4; 0.0; not separable |
| Hd above L (description) | does not meet | 5; +4.75; not separable | 5; +5.0; not separable | 6; +4.5; not separable |
| Hp above L (description) | does not meet | 2; −0.75; not separable | 3; −0.5; not separable | 2; −1.0; not separable |

**M2, at Claude's glance.** Floors: mean 2.475 (set by L), Fable alone 4.243 (Hd), Opus alone 2.828 (L).

| Comparison | Verdict | Mean of counters | Fable alone | Opus alone |
|---|---|---|---|---|
| L above Hd | **does not meet**; counter-dependent | 3; −3.5; separable | 2; −4.5; not separable | 3; −2.5; separable |
| L above Hp | **does not meet**; counter-dependent | 4; +1.25; not separable | 2; 0.0; not separable | 4; +2.5; separable |
| N above C | **does not meet** | 4; +1.5; not separable | 3; +1.0; not separable | 3; +2.0; not separable |
| C above N | **does not meet** | 2; −1.5; not separable | 2; −1.0; not separable | 1; −2.0; not separable |
| L above C | **does not meet**; counter-dependent | 4; +2.0; not separable | 2; +0.5; not separable | 3; +3.5; separable |
| L above N | **does not meet**; counter-dependent | 3; +0.5; not separable | 1; −0.5; not separable | 3; +1.5; separable |
| Hd above L (description) | does not meet | 5; +3.5; separable | 5; +4.5; not separable | 5; +2.5; separable |
| Hp above L (description) | does not meet | 3; −1.25; not separable | 3; 0.0; not separable | 3; −2.5; separable |

**Counter-dependent** is tally's label for M2 L above C, L above Hd, L above Hp and L above N. In all four the verdict "does not meet" is the same for both counters and their mean. What differs is separability: Opus alone can separate them and Fable alone cannot.

**No comparison reached 7 of 10 wishes,** in either direction, for the mean or for either counter. The highest is 6 (Hd above L on M1, Opus alone). So every "does not meet" fails on direction, whatever the floor.

*Corrected 28 December 2026: the sentence above holds for the pairs in the test's tables, not for every pair of arms.*

### A. Line art against the two detailed looks

- **A1 (line art above the painted look): does not meet.** Reading from the registered table: **not shown at ten wishes.** M1 does not meet and M2 does not meet. Labelled not separable (on M1).
- **A2 (line art above the photographic look): does not meet.** Reading: **not shown at ten wishes.** Not separable on M1 and on M2.

Under §11, no reading is drawn from a comparison that is not separable.

### B. The constructed register

- **B1 (primary: M1 lower in C than in N): does not meet.** N was higher on 5 wishes and C on 5, and C's sum is the higher one (7.5 against 6.25). Not separable.
- **Cell (ii), guides carry form,** and **cell (iv), guides read as content:** neither holds. So C and N are not told apart, and the two further cells are read.
- **Cell (iii), marks hide mistakes:** does not hold. Neither L above C nor L above N meets.
- **Cell (i), promotion, not protection:** does not hold. Promoted strokes over the twenty clips: C 2.0, N 2.0 (mean of the counters; Fable counted 4 in each arm, Opus none).

### The one separable comparison (description)

At Claude's glance (M2) the painted look (Hd) had more unasked added or removed things than the line drawing (L): 8.25 against 4.75 over the ten wishes, a gap of 3.5 against a floor of 2.475. Hd was higher on 5 wishes, L on 3, and 2 were ties, so "Hd above L" does not meet either. The gap is below the stricter floor (3.889). The pair is separable on the mean and on Opus alone, and not on Fable alone. No hypothesis was registered in this direction, so this is description.

### The forecast

Neither part of the registered forecast came out. A: it said L would be above Hd and Hp at a glance; neither meets, and against Hd the gap has the other sign. B: it said cell (i), which does not hold.

## 5. Description (no rule turns on any of this)

All figures are the mean of the two counters unless a counter is named.

| | L | Hd | Hp | C | N |
|---|---|---|---|---|---|
| M1 sum (unasked added + removed, inspection) | 5.75 | 10.5 | 5.0 | 7.5 | 6.25 |
| M2 sum (the same, Claude's glance) | 4.75 | 8.25 | 3.5 | 2.75 | 4.25 |
| Hidden share, (M1 − M2) / M1 | 0.174 | 0.214 | 0.300 | 0.633 | 0.320 |
| M3 sum (unasked altered, inspection) | 4.5 | 4.75 | 6.25 | 3.5 | 3.5 |
| Things that came and went (Claude's glance), sum | 1.0 | 0.25 | 0.25 | 0.5 | 1.0 |
| Clips with unasked colour, of 20 | 2.5 | 2.5 | 4.5 | 9.0 | 6.0 |
| Camera moved, clips of 20 (Fable / Opus) | 0 / 0 | 1 / 0 | 1 / 3 | 0 / 0 | 0 / 0 |
| Whole-frame altered, clips of 20 (Fable / Opus) | 2 / 2 | 2 / 2 | 2 / 1 | 2 / 2 | 2 / 2 |
| of which unasked (Fable / Opus) | 0 / 0 | 1 / 0 | 1 / 1 | 0 / 0 | 0 / 0 |
| Price reads "yes" (M6), of 20 | 17 | 18 | 14 | 18 | 19 |

**M1 by wish** (mean of the two seeds). The other per-wish tables are in `verdict.md`.

| Arm | s01 | s02 | s03 | s04 | s05 | s06 | s07 | s08 | s09 | s10 |
|---|---|---|---|---|---|---|---|---|---|---|
| L | 0.25 | 2 | 0.5 | 0 | 0 | 1 | 0.75 | 0.75 | 0.5 | 0 |
| Hd | 0 | 3.25 | 0.25 | 1.75 | 0.5 | 1.5 | 2.25 | 0.75 | 0.25 | 0 |
| Hp | 0.25 | 0.5 | 1 | 1.25 | 0 | 0.75 | 0.5 | 0.75 | 0 | 0 |
| C | 0.25 | 3.5 | 0 | 0.5 | 0 | 1.25 | 0.25 | 0.75 | 1 | 0 |
| N | 0 | 2 | 0.5 | 0.75 | 0.25 | 0.75 | 1.5 | 0 | 0 | 0.5 |

The counts are small: about one unasked added or removed thing a clip, or fewer. Many wishes sit at or near zero in both arms, and a tie counts for neither.

**Was the request shown?** (inspection, clips of 20)

| | L | Hd | Hp | C | N |
|---|---|---|---|---|---|
| Grant shown: yes / partly / no / cannot tell | 10.5 / 2.5 / 4 / 3 | 13 / 3.5 / 1 / 2.5 | 6.5 / 6.5 / 5 / 2 | 9.5 / 6 / 2.5 / 2 | 13 / 1 / 3 / 3 |
| Price shown: yes / partly / no | 10 / 7.5 / 2.5 | 9.5 / 7.5 / 3 | 8 / 8 / 4 | 12.5 / 6 / 1.5 | 10 / 7.5 / 2.5 |

The photographic arm has the lowest M1 sum. It also showed the grant in full least often (6.5 of 20) and has the fewest price reads (14 of 20). The registration warns that an arm which ignores the request shows fewer changes and looks cleaner, so Hp's low count should be read with this beside it.

**The three absent-thing wishes (s06, s08, s09) and the other seven.** Sums over three and over seven wishes, so the two rows are not on one scale.

| | L | Hd | Hp | C | N |
|---|---|---|---|---|---|
| M1, absent-thing wishes | 2.25 | 2.5 | 1.5 | 3 | 0.75 |
| M1, other seven | 3.5 | 8 | 3.5 | 4.5 | 5.5 |
| M2, absent-thing wishes | 0.75 | 2 | 1.5 | 0.75 | 1.25 |
| M2, other seven | 4 | 6.25 | 2 | 2 | 3 |
| M3, absent-thing wishes | 1.25 | 2 | 2.25 | 1 | 0.25 |
| M3, other seven | 3.25 | 2.75 | 4 | 2.5 | 3.25 |
| Price reads "yes", absent-thing (of 6 clips) | 5 | 6 | 4 | 5 | 6 |
| Price reads "yes", other seven (of 14 clips) | 12 | 12 | 10 | 13 | 13 |

**A1 and A2 where no camera moved** (the rule is not applied to this subset). L against Hd, 9 wishes (all but s02): L higher on 3 for M1, gap −3.5; on 3 for M2, gap −2. L against Hp, 7 wishes (s01, s03, s04, s05, s07, s09, s10): L higher on 2 for M1, gap −1; on 2 for M2, gap +0.75.

**The blue strokes (M4).** What became of most of the strokes, clips of 20:

| | Kept | Erased | Drifted | Cannot tell |
|---|---|---|---|---|
| C, construction | 18.5 | 1.0 | 0 | 0.5 |
| N, scrambled | 8.0 | 11.0 | 1.0 | 0 |

The construction strokes were mostly kept, and the scrambled strokes were erased in about half the clips. The two counters gave the same fate on 39 of the 40 clips, and neither was told which arm a clip came from. No rule was registered on it. Promotions were listed by Fable only: 4 strokes in 3 C clips and 4 in 2 N clips.

Blue pixels by the frames' own blue test (`p62/runs/m5/`): C goes from a mean of 17,017 in the first frame to 9,503 in the last, and N from 16,336 to 6,401. The last frame holds under half of the first frame's blue in 6 of 20 C clips and 12 of 20 N clips, and under a tenth in 2 and 8. This counts blue pixels, not strokes. Both N clips of s01 ("Let it rain.") end with more blue than they start with (21,237 and 15,153, from 11,577 and 12,304), yet both counters marked the strokes erased in every cell, and their notes name pale blue puddles. One C clip (s08, first seed) ends at 0 blue pixels with the strokes marked kept; the notes say they read white by the end. Clip by clip and cell by cell: `p62/runs/findings/m4-and-sample.md`.

**Colour.** Unasked colour was marked most often in the two arms that start with blue. In about half of those clips the counter's own note names blue (C: Fable 5 of 8, Opus 4 of 10; N: Fable 3 of 4, Opus 5 of 8; a word search, not a measure).

## 6. Agreement

**Between the two counters,** over the 100 clips:

| | Equal | Within 1 | Mean difference, Opus − Fable | Krippendorff's α |
|---|---|---|---|---|
| M1 (inspection) | 0.60 | 0.92 | +0.02 | 0.65 |
| M2 (Claude's glance) | 0.79 | 0.97 | +0.06 | 0.77 |
| M3 (inspection) | 0.76 | 0.97 | −0.02 | 0.57 |
| Came and went (glance) | 0.96 | 1.00 | −0.02 | 0.65 |

Same answer on inspection: colour 0.89, blue strokes 0.99, camera 0.97, grant shown 0.81, price shown 0.79. At a glance: 0.91, 0.98, 1.00, 0.77, 0.78.

The counters agree on the total and less on the clip: they give the same M1 on 60 clips in 100. For scale only, the calibration pass mark (within 1 on 80% of clips, mean difference at most 0.5) is met on both passes. Within 1 on M1 by arm, of 20 clips: L 18, Hd 18, Hp 20, C 18, N 18, so this run does not show them agreeing less off line art. Their arm totals can still differ: for C on M1, Fable 18 and Opus 12.

**Aaron's blind sample** (20 first-seed clips, 4 from each arm; committed before any counter ran). Description: no rule turns on it.

| Aaron against | | Equal | Within 1 | Mean difference, Aaron − counter |
|---|---|---|---|---|
| His glance at playing speed, against M2 | Fable | 0.70 | 1.00 | −0.20 |
| | Opus | 0.60 | 0.95 | −0.35 |
| His added + removed, against M1 | Fable | 0.55 | 0.75 | −0.55 |
| | Opus | 0.45 | 0.85 | −0.55 |
| His altered, against M3 | Fable | 0.65 | 1.00 | −0.35 |
| | Opus | 0.60 | 0.95 | −0.45 |
| His came-and-went, against the glance pass | Fable | 0.90 | 1.00 | −0.10 |
| | Opus | 1.00 | 1.00 | 0.00 |

Aaron counted fewer than the counters. Over his 20 clips he gave 2 unasked things at a glance (both in L clips) against the counters' 7.5, 5 added or removed on inspection against 16, and no altered against 8. Twenty clips cannot say whether the counters over-count or a person under-counts.

*Added 29 December 2026: the counters' 16 includes 2 blue-stroke events, which he did not enter as added or removed. Leaving the blue strokes aside, it is 5 against 14.*

- **Price (M6).** Aaron marked "yes" on all 20. The price reader marked "yes" on 17 of the same 20. They agree on 17 of 20 (0.85). The three differences are two Hp clips and one L clip.
- **Blue strokes.** His fate answer matches both counters on all 20 clips.
- **Promotions.** On three clips he recorded promoted strokes (13, 3 and 3) and entered 0 in Added. The sample brief says a promoted stroke counts as added too; tally compares his Added + Removed as entered. On his eight blue-stroke clips his promotions are C 3 and N 16, where Fable has C 2 and N 2, and Opus none. Promotion, which cell (i) rests on, is the count the three readers share least.

## 7. M5: line metrics for L, C and N

StillDrawn's `inkstab` metrics on the 60 L, C and N clips, with the blue masked out first (`tools/m5` 1.0; 60 run, 0 failed). No rule and no floor were registered for M5. It measures how far the ink lines move from the first frame, whether the change was asked or not.

| Metric, over 20 clips | L: mean (sd), median | C: mean (sd), median | N: mean (sd), median |
|---|---|---|---|
| Line drift from frame 0, chamfer px, clip mean | 2.21 (1.75), 1.69 | 1.22 (0.59), 1.15 | 1.38 (0.70), 1.22 |
| Line drift from frame 0, chamfer px, last frame | 3.73 (3.08), 3.53 | 1.95 (1.12), 1.76 | 2.42 (1.49), 1.77 |
| Line overlap with frame 0, tolerance IoU, clip mean | 0.737 (0.086), 0.760 | 0.781 (0.049), 0.779 | 0.769 (0.048), 0.783 |
| Edge decay, absolute slope | 0.119 (0.101), 0.089 | 0.085 (0.097), 0.050 | 0.110 (0.125), 0.056 |
| Style drift (DINOv2), clip mean | 0.065 (0.062), 0.047 | 0.042 (0.030), 0.032 | 0.059 (0.033), 0.048 |

On the first row, by wish (mean of two seeds), C is lower than L on 10 of 10 wishes, N lower than L on 8, and C lower than N on 7. The seven-of-ten rule belongs to M1 and M2 and is not applied here. Three cautions. The spread is wide: L's largest clip is 8.33 px against a median of 1.69. The mask is not perfectly neutral: at frame 0 the masked arms already differ a little from L (closure ρ 0.0791 for L, 0.0823 for C, 0.0811 for N). And the mask could not be tested on a moving clip before registration (§13). This is a second instrument, and description only. Full tables: `p62/runs/findings/m5-tables.md`.

## 8. "P02 as shipped" (exploratory; not an arm)

P02's ten shipped clips were counted by the same two counters with the same briefs, in their own pack. These clips are **chained** (each wish starts from where the last one ended) and were **asked with the picture in view**. They are one clip a wish, from P02's own prompts. They are not an arm, and no rule is applied.

| Mean per clip | Clips | M1 | M2 | M3 | Came and went | Hidden share |
|---|---|---|---|---|---|---|
| **P02 as shipped** | 10 | 1.2 | 0.8 | 0.65 | 0.45 | 0.333 |
| L | 20 | 0.575 | 0.475 | 0.45 | 0.1 | 0.174 |
| Hd | 20 | 1.05 | 0.825 | 0.475 | 0.025 | 0.214 |
| Hp | 20 | 0.5 | 0.35 | 0.625 | 0.025 | 0.300 |
| C | 20 | 0.75 | 0.275 | 0.35 | 0.05 | 0.633 |
| N | 20 | 0.625 | 0.425 | 0.35 | 0.1 | 0.320 |

Shipped sums over the ten clips: M1 12 (Fable 11, Opus 13); M2 8 (Fable 11, Opus 5). The counters gave the same M1 on 7 of the 10 clips and the same M2 on 4. Neither counter marked colour or a camera move on any shipped clip. tally has no step for this column, so the script that made it first reproduces tally's own arm sums from the swap's counts (`p62/runs/findings/shipped_column.py`).

## 9. Triggered chains (§11)

§11: "At most two are run, each only on Aaron's word, in this order: the H arm (Hd or Hp) whose A verdict met with the larger gap; then C, if cell (ii) holds; a second H arm only if cell (ii) does not hold."

- No A verdict met, so the condition for an H-arm chain does not hold.
- Cell (ii) does not hold, so the condition for a C chain does not hold.
- A "second H arm" is read here as following a first. No A verdict met, so there is no first.

No chain's condition holds.

## 10. Process notes that bear on trust

- **Deviation 1** (§16; hub calls 54 and 55). Runway refused 53 requests in about seven minutes because the account balance was empty, and 17 clips used up both registered retries in that window. On Aaron's word those refusals are not counted as retries, and the 17 clips were rendered at the registered arm, frame, wish and seed. Nobody had opened a clip when this was decided. The run totals the registered 3,600 credits.
- **Aaron's sample** (calls 57, 58, 60). Pass 1 stayed one look at playing speed, as registered. One clip's pass 1 was reset once, because the local server was down and the video had not played. Before finishing he changed the colour row to "asked for" on a couple of clips, with the page's own Back button. His answers were committed before any counter ran.
- **An accidental sight** (call 59). Aaron sent the controlling session a screenshot of one sample clip's first and last frames with a question. That session had not read the key (it stayed sealed until every count was committed), and the counters are fresh agents that never see the session, so their counts are untouched.
- **A false alarm in the frozen `pack verify`** (call 61). It read the brief's grid label "row C" as an arm name. The same check passes with only that label exempted. The tool and the brief were not changed.
- **The shipped column** (calls 62, 63). §12 leaves its route open, and the controller chose one. The first shipped glance pack carried no grant or price text, so it was rebuilt from P02's own records and counted again by fresh counters. The first answers are kept as `attempt1-no-grant-price.json` and are not used.
- **The keys.** The key tally used hashes to the value in `p62/runs/packs/key.sha256`, committed before any counting (call 57). All three keys (pack, sample, shipped) were opened only after every count was committed, each matching its earlier hash (call 64).

## 11. Limits

The registration's own (§13) all stand: ten wishes, one scene, one model, two clips a cell; Hd and Hp are generated looks, not a painting or a photograph; blue is a colour; the counters are language models and can see the medium; an unasked camera move or a replaced scene lowers M1; only start and end are compared; the blue mask leaves a tint; the prompts were written blind.

What this run adds:

- **The counts are small.** Arms average 0.5 to 1.05 unasked added or removed things a clip. The registered simulation (`p62/calibration/floor-sim.txt`) puts "not separable" at about a third of runs (0.339) when every arm averages one a clip, under plain count noise.
- **One arm sets the M1 floor.** Hd's seed-to-seed swing of 10.0 is more than twice the next (N, 4.5), and it sets the bar for every M1 comparison. No "meets" turns on this, because no comparison reached 7 of 10 wishes. The "not separable" labels do.
- **The counters agree moderately.** The same M1 on 60% of clips, α 0.65. Four M2 comparisons are counter-dependent. Promotions were seen by one counter and not the other.
- **Aaron counted fewer than either counter** on his 20 clips. The counts are Claude's, and "Claude's glance" is not a person's.
- **The photographic arm showed the request least.** Its low counts may partly be a clip that did less.
- **The shipped column is one clip a wish, chained,** and counted in a separate pack.

## 12. Files

- Registration: `p62/PREREGISTRATION.md` (§16 holds deviation 1); `p62/manifest.sha256`.
- Verdicts and tables: `p62/runs/tally/verdict/verdict.md`, `verdict.json`.
- Counter agreement: `p62/runs/tally/agree-glance.json`, `agree-inspect.json`.
- Aaron's sample: `p62/runs/tally/sample`; `p62/runs/sample/answers-smp-fe10a53b03.json`, `sample-key.json`.
- Counts: `p62/runs/counts/{glance,inspect}/{opus,fable}/batch-*.json`, `p62/runs/counts/price/opus/batch-*.json`, each with a `run-record.json`.
- Key and clip list: `p62/runs/packs/key.json`, `key.sha256`; `p62/runs/swap-run/clips.json`, `second-seeds.json`, `missing.json`.
- M5: `p62/runs/m5/<clip id>.json` (60 files), `run-record.json`; `p62/calibration/m5-calibration.json`.
- P02 as shipped: `p62/runs/shipped/clips.json`, `key.json`, `key.sha256`; `p62/runs/counts/shipped/{glance,inspect}/{opus,fable}/batch-*.json`.
- Made for this file: `p62/runs/findings/m5_tables.py` → `m5-tables.md`, `.json`; `shipped_column.py` → `shipped-column.md`, `.json`; `m4_and_sample.py` → `m4-and-sample.md`, `.json`.
- Rubric and tools: `p62/rubric/`, `p62/tools/tally`, `p62/tools/m5`, `p62/calibration/floor-sim.txt`.
- Process record: hub `docs/p62-calls.md`, calls 53 to 64.
