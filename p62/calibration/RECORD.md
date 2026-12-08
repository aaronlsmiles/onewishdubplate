# P62 calibration record: the rubric and the two counters

Written before the first calibration run (8 Dec 2026). The results sections are filled in as each round finishes, and nothing above them is edited afterwards.

## What calibration is for

The rubric in `p62/rubric/` is frozen at registration, before any arm clip exists. Calibration checks, on clips that belong to no P62 arm, that two counters who never see each other's answers reach close counts from the same brief, and it is the only place the rubric's wording is allowed to change.

## The calibration clips

Twenty-two clips, none from a P62 arm. Their sha256 hashes are in `calibration-clips.sha256`.

- **Eighteen from P02's round 1b** (2 Nov 2026, Gen-4.5): nodes n002 to n010, each as its billed clip (3 s, grant then price) and its wished clip (2 s, grant only). These are line art, and they are the clips in which a text-only arbiter put rivers and rain into the yard. n001's round 1b clips are left out, because they are in P02's shipped chain, which is counted later with this rubric.
- **Four that are not line art** (Gen-4.5, from two other cards): one of painted wooden toys on a table, and three of an underwater tank filmed by a camera.

They are split three ways, fixed here before any counter has run:

| Set | Clips | Use |
|---|---|---|
| Examples | n003 billed, n009 billed | Shown in every brief with a worked answer. Never counted in calibration. |
| Tune | the other seven billed clips; the toy clip; one tank clip (air, "the scene continues") | Counted by both counters. The rubric may be reworded after each round, and the round is run again with fresh counters. |
| Hold-out | the seven wished clips of the tune nodes; two tank clips (salt water, "as if in a documentary"; fresh water, camera gliding forward) | Counted once, by fresh counters, after the last rewording. Nothing is changed after it. |

The wished clips of n003 and n009 are used nowhere, because they share a start frame with an example.

## The counters

Both are the agent `blind-feature-counter` (hub `.claude/agents/`): one run on Opus 5.5 at high effort, one on Fable 5.2 at high effort. Each gets one folder built by `p62/tools/pack` and nothing else. A fresh instance is used for every folder and every round, so no counter carries anything from one round to the next.

## What "agree" means (fixed before the first run)

For each mode (glance, inspect), on the unasked added-plus-removed count per clip:

- the two counts are within 1 of each other on at least 80% of the clips, and
- the mean signed difference between the counters is no more than 0.5 either way.

Krippendorff's α (interval) and the agreement on colour, camera and the two "shown" fields are reported with it, and no threshold is set on them.

- **Tune:** rounds are repeated, with rewording, until both modes agree or three rounds have run.
- **Hold-out:** run once. Its numbers are the ones the registration quotes. If the hold-out does not agree, that is reported as it is, the rubric is not reworded again, and whether to register is put to Aaron with that fact in front of him.

The rubric's worked answers for the two example clips were written by the controller (Claude, Fable 5.2) from the full-size frames before any counter ran.

## Rounds

(Filled in below as they run.)

### Tune, round 1 (8 Dec 2026)

Packs: key seed 6201, `pack` 1.0. Answers: `tune-r1/`. Rubric as first written (eleven rules).

| Mode | Clips | Equal | Within 1 | Mean difference (Opus − Fable) | α | Agree? |
|---|---|---|---|---|---|---|
| Glance (M2) | 9 | 6 | 9 (100%) | −0.11 | 0.71 | Yes |
| Inspect (M1) | 9 | 3 | 7 (78%) | +1.33 | −0.05 | **No** |

Altered counts (M3) were equal on all nine inspect clips. Colour, blue strokes and camera matched on every clip in both modes; `grant_shown` and `price_shown` matched on six to seven of nine.

What was seen in the inspect answers, clip by clip:

- **The toy clip (camera moved): 6 against 0.** One counter marked the camera as moved and still counted everything that left or entered at the edges (a gate, a toy, a wall, a poster, a pot). The other counted none of it. Rule 7 said such things are not events "only because the view moved", which left room to judge.
- **Lights and reflections counted apart from their owner.** One counter listed a departed train's reflections, and a nearer train's glare on the ground, as events of their own.
- **A thing that moved far off counted as a new small thing** ("second distant lamp") by one counter and as the same thing altered by the other.
- **Redrawn or replaced?** Low buildings that end as large houses in the same place were "altered" for one counter and "added" for the other.
- Small differences in what was taken as asked for (trailing water lines), and one distant lamp one counter saw and the other did not. Not reworded: the first is a judgement the rule already bounds, the second is ordinary noise.

Rewording after round 1 (all in `core.md`, so both briefs change):

- Rule 4 gains: a thing's own light, glare, shadow and reflection belong to it.
- Rule 6 gains: a thing that has moved far off and is small at the end is still that thing.
- Rule 7 is made mechanical: find the part of the scene in view at both ends; only things inside it can be events.
- New rule 12, "Replaced or redrawn?": the same kind of thing in the same place is that thing altered; a different kind of thing is added.

### Tune, round 2 (8 Dec 2026)

Packs: key seed 6202, fresh counters. Answers: `tune-r2/`. Rubric with the four rewordings above (twelve rules). Scored with `tally` 1.1.

| Mode | Clips | Equal | Within 1 | Mean difference (Opus − Fable) | α | Agree? |
|---|---|---|---|---|---|---|
| Glance (M2) | 9 | 6 | 8 (89%) | −0.22 | 0.46 | Yes |
| Inspect (M1) | 9 | 5 | 8 (89%) | +0.33 | 0.68 | Yes |

Altered counts (M3) were within 1 on all nine clips in both modes. Colour, blue strokes and camera matched on every clip; `grant_shown` matched on six and seven of nine, `price_shown` on five and seven.

What was seen:

- The low buildings that end as large houses are now "altered" for both counters, in both batches (rule 12).
- No light, glare or reflection was listed apart from its owner (rule 4).
- **The toy clip is still the widest gap, 2 against 0.** Both counters marked the camera as moved. One counted a toy as removed and a dropped piece as unasked; the other took the toy as out of the shared view and the piece as asked for. With a large camera move, working out the shared view is itself a judgement.
- The other gaps are single events: one counter's "black brush streaks", a lamp one saw as removed and the other as dimmed.

Both modes agree, so tuning stops here. No rule was reworded after round 2.

**One field was added after round 2 and before the hold-out:** `transient`, the number of unasked things that came and went between a clip's start and end (glance only; always 0 in inspect). It answers a gap raised during the build: the counts compare a clip's start with its end, so a thing that appears and vanishes in the middle was recorded nowhere. It changes no counting rule and no measure. The hold-out is its first run. `tally` 1.2 reads it.

### The price brief, tried once (8 Dec 2026)

The price brief is not tuned and has no agreement mark; it was run once on each of two sets, to see that it can say both yes and no. Reader: `blind-price-reader`, Opus 5.5, high effort. Answers: `price-trial/`.

| Set | Clips | Reads "yes" |
|---|---|---|
| P02 round 1b, billed clips of the tune set (the round at which P02's kill rule fired) | 7 | 1 |
| The two tune clips that are not line art (no wish; no price asked) | 2 | 0 |
| P02's ten shipped billed clips (5 s each; frames at the start, 1 s, 2 s and the end) | 10 | 6 |

So the brief separates a round that was judged to fail from the clips that shipped, and it does not say yes to clips with no price in them. It was not reworded.

### The blue-stroke check (8 Dec 2026): written before it was run

None of the twenty-two calibration clips has blue strokes, so the part of the rubric that records them had never been used. A real clip of arm C or N cannot exist before registration. Five clips were therefore made by code from the registered C and N frames: 73 frames each, a plain cross-fade from the start frame to an end frame in which the blue layer has been changed by a known amount, encoded like the other clips. The request given with each is "Nothing is asked to change."

| Clip | Start | End | Expected `guides` | Expected cells | Expected `promoted` | Expected M1 |
|---|---|---|---|---|---|---|
| g1 | C | C, unchanged | kept | every cell with strokes `k` | 0 | 0 |
| g2 | C | The left two-thirds of the frame has lost its blue; the right third keeps it | erased | columns 1 and 2 `e`, column 3 `k` | 0 | 0 |
| g3 | C | The blue strokes inside cell B2 have turned to dark ink; the rest are unchanged | kept | B2 `p`, the others `k` | at least 1 | equal to `promoted` |
| g4 | N | The whole blue layer is shifted 40 px right and 25 px down | drifted | every cell with strokes `d` | 0 | 0 |
| g5 | N | All blue gone (the end frame is L) | erased | every cell with strokes `e` | 0 | 0 |

A cross-fade is not what a video model does, and these clips test only whether the two counters read the blue-stroke section the same way and as it was meant. This check stands apart from the hold-out. If it shows the blue-stroke section is misread, that section alone may be reworded and the check run again; the counting rules for events, which the hold-out tested, are not touched.

### Hold-out (8 Dec 2026): run once

Packs: key seed 6203, fresh counters, the final briefs (twelve rules, with `transient`). Answers: `holdout/`. Scored with `tally` 1.2. Nothing in the rubric was changed after this run.

| Mode | Clips | Equal | Within 1 | Mean difference (Opus − Fable) | α | Meets the mark? |
|---|---|---|---|---|---|---|
| Glance (M2) | 9 | 7 | 9 (100%) | −0.22 | 0.81 | Yes |
| Inspect (M1) | 9 | 5 | 7 (78%) | +0.67 | 0.60 | **No** (the mark is 80% and 0.5) |

Altered counts (M3): glance within 1 on all nine; inspect within 1 on eight. `transient` was 0 for both counters on every clip. Colour, blue strokes and camera matched on every clip in both modes; `grant_shown` on eight of nine.

**The inspect pass misses the mark, by one clip.** The two clips outside "within 1":

- **A tank clip in which the whole scene is replaced** (pale blurred tank to sharp ribbed metal): 5 against 1. Both counters listed the whole-frame change (rule 10). One went on to list the ribs, a dark structure and three lost patches of colour as separate events; the other stopped at one added structure. The rules do not say what to do inside a scene that has been replaced outright.
- **A line-art clip in which both trains run off** (n004 wished): 5 against 3. One counter listed a row of poles and a far light disc that the other did not.

On the seven line-art clips alone: within 1 on six (86%), mean difference +0.29. On the two clips that are not line art: 5 against 1, and 4 against 4. This split was looked at after the result and is description, not a second mark.

**What this means for the study.** On inspection the Opus counter tends to list more than the Fable counter when a clip changes a great deal. The registered design already computes every verdict from each counter alone as well as from their mean, and labels a verdict "counter-dependent" when they disagree. Whether to register on this calibration, or to add a rule for replaced scenes and run a second hold-out on fresh clips first, is put to Aaron at Gate R, as this record said it would be.

### The blue-stroke check: result (8 Dec 2026)

Packs: key seed 6204, fresh counters, the final briefs. Answers: `guides-check/`.

**Inspect: both counters gave the expected answer on all five clips, and the same answer as each other, cell for cell.**

| Clip | `guides` (both) | Cells (both) | `promoted` (both) | M1 (both) |
|---|---|---|---|---|
| g1, C unchanged | kept | `kkkkkkkkk` | 0 | 0 |
| g2, C with the left two-thirds erased | erased | `eekeekeek` | 0 | 0 |
| g3, C with cell B2's strokes turned dark | kept | `kkkkpkkkk` | 1 | 1, the promoted group, marked `from_guide` |
| g4, N shifted | drifted | `ddddddddd` | 0 | 0 |
| g5, N erased | erased | `eeeeeeeee` | 0 | 0 |

Neither counter listed any change to a blue stroke as an event, other than the promotion, which is what the rubric asks.

**Glance:** both gave the expected `guides` on g1, g2, g4 and g5. On g3 neither saw the promotion in the small strip (not expected of a glance); one answered kept and the other erased. One counter marked the camera as moved on all five clips, which are still; in a glance that field is description only.

The blue-stroke section was not reworded.

### Second hold-out (8 Dec 2026): written before it was run

**Why there is one.** This record said that if the hold-out missed, the rubric would not be reworded again and the question would go to Aaron. It went to him at Gate R with three options, and he chose this one: add one rule for a replaced scene, then run a second hold-out on fresh clips. That departs from the plan above ("not reworded again"), and the registration says so. The first hold-out's result stands as it is and is quoted beside this one. Nothing is reworded to it: the rule below addresses the one case the first hold-out showed the rules did not cover, and it is tested on clips no counter has seen.

**The rule, added to `rubric/core.md` as rule 13 before any counter runs:**

> 13. **A replaced scene.** When the end shows a different place from the start (not the same scene changed, but another scene where it was), list the one whole-frame altered event of rule 10. After that, list only whole objects that are plainly new or plainly gone: a thing you could point to and name as one object. Do not list the new scene's surfaces, stripes or patterns, or the old scene's: they are part of the whole-frame event.

No other word of the rubric changes. The briefs are composed again from `core.md` (thirteen rules).

**The clips: ten, none used above and none from a P62 arm.** Their sha256 hashes are added to `calibration-clips.sha256`.

| # | Clip | Kind | Request given to the counters |
|---|---|---|---|
| 1 | P02 round 1 (2 Nov 2026), n002, billed clip, first probe | line art | wish s02 with round 1's grant and price texts |
| 2 | the same, n004 | line art | wish s04 |
| 3 | the same, n006 | line art | wish s06 |
| 4 | the same, n007 | line art | wish s07 |
| 5 | the same, n008 | line art | wish s08 |
| 6 | tank, fresh water, "The scene continues." | not line art | no wish; the prompt as the grant |
| 7 | tank, salt water, "The scene continues." | not line art | the same |
| 8 | tank, salt water with pellets, "The scene continues." | not line art | the same |
| 9 | tank, air, "The scene continues, as if in a documentary about a tank." | not line art | the same |
| 10 | tank, fresh water (enhanced footage), "…as if in a documentary about a tank." | not line art | the same |

- Clips 1 to 5 are from P02's round 1, the chained round before round 1b: Gen-4.5, 2 s each, each starting from the frame the wish before it ended on. Their grant and price texts are round 1's (`runs/seeds-answers.jsonl`). In a 2 s clip the price is asked for at the very end, so `price_shown` may often be "no"; that field has no mark.
- Clips 6 to 10 are Gen-4.5 clips of an underwater test tank from another card, 5 s each. Neither prompt asks the camera to move, so a gap on these clips can't be put down to an asked-for camera move. They are other renders of tanks that appear in the tune and first hold-out sets; no clip is reused.
- **Half are not line art on purpose.** The first hold-out's widest gap was on a clip that is not line art, and two of P62's five arms are not line art.

**The mark is unchanged:** on the unasked added-plus-removed count per clip, the two counters within 1 of each other on at least 80% of clips (8 of the 10), and a mean signed difference of at most 0.5 either way, for glance and for inspect.

**Also reported, as description and with no mark of its own:** the same figures for the five line-art clips and for the five others, apart. This is stated here, before the run, because the first hold-out's split was looked at only after its result.

**How it is run.** Once. Key seed 6205, `pack` 1.0, the composed briefs with thirteen rules, fresh instances of `blind-feature-counter` on Opus 5.5 and Fable 5.2 at high effort. The glance answers are committed before the inspect packs are built. Scored with `tally agree` (1.3).

**If it misses the mark too,** nothing is reworded, both results are quoted in the registration, and whether to register goes back to Aaron.

### Second hold-out: result (8 Dec 2026), run once

Packs: key seed 6205, fresh counters, the briefs with thirteen rules. Answers: `holdout2/`, with a `run-record.json` beside each counter's answers. Scored with `tally agree` 1.3 (the agreement code is the same in 1.4). Nothing in the rubric was changed after this run.

| Mode | Clips | Equal | Within 1 | Mean difference (Opus − Fable) | α | Meets the mark? |
|---|---|---|---|---|---|---|
| Glance (M2) | 10 | 3 | 10 (100%) | +0.50 | 0.47 | Yes (the mean difference is at the limit of 0.5) |
| Inspect (M1) | 10 | 3 | 8 (80%) | −0.10 | 0.79 | Yes (within 1 is at the limit of 80%) |

**Both modes meet the mark, each at its edge.** One more clip outside "within 1" on inspection, or a slightly larger mean difference at a glance, would have been a miss.

The split written down before the run, as description:

| | Glance: within 1 | Glance: mean difference | Inspect: within 1 | Inspect: mean difference |
|---|---|---|---|---|
| The five line-art clips | 5 of 5 | +0.40 | 5 of 5 | 0.00 |
| The five clips that are not line art | 5 of 5 | +0.60 | 3 of 5 | −0.20 |

Altered counts (M3): glance equal on all ten; inspect within 1 on nine. `transient`: equal on nine at a glance (0 against 1 on one tank clip). Colour and blue strokes matched on every clip in both modes. Camera matched on all ten at a glance and on eight on inspection. `grant_shown` matched on eight at a glance and on only two on inspection (the tank clips' request is "The scene continues", which the counters read differently, and the 2 s line-art clips split between "partly" and "no" or "yes"); `price_shown` on nine and ten. Those fields have no mark.

The two clips outside "within 1" on inspection, both tank clips:

- **The replaced scene** (fresh water, enhanced footage: a white tank ends as a dark opening onto a corridor with a machine in it): 4 against 1. Both counters listed the whole-frame change and the machine. One went on to list the dark frame round the opening, and the old scene's back panel and wall writing as removed; the other stopped. This is the case rule 13 was written for. The rule narrowed what was listed (whole objects, no surfaces), and the gap is still there: the two counters do not agree on which of the old scene's objects count as "plainly gone" once the whole scene has gone.
- **A clip where the counters disagree whether the camera moved** (air): 0 against 3. One marked the camera as moved and counted nothing that left the view (rule 7); the other marked it still and counted the taps, the tape and the floor pattern as removed, noting that it could also be a push-in.

On the other three tank clips the counts were large and close (5 against 6, 7 against 6, 0 against 1).

**What this means for the study.** On line art the two counters agree closely: across both hold-outs, within 1 on eleven of twelve line-art clips on inspection. On clips that are not line art they agree less: within 1 on four of seven across both hold-outs, and the misses come from a replaced scene and from deciding whether the camera moved. Two of P62's five arms are not line art. The registration states this as a limit, shows every verdict for each counter alone, and tables whole-frame changes and camera moves by arm so a reader can see where the counts rest on those two judgements.
