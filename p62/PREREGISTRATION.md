# Does Line Art Hide Less? Pre-registration (P62)

**Status.** This file is registered by the commit that carries the annotated tag `p62-registered`, together with `p62/manifest.sha256`, and that commit is saved to Software Heritage. A copy without that tag is a draft. Nothing in it has been tested: no clip of any arm exists.

Aaron Smiles, Studio Nephele. Written with Claude (Anthropic), which also built the tools and will do the blind counting described below. Repository: https://github.com/aaronlsmiles/onewishdubplate, folder `p62/`.

## 1. What this is

One Wish Dubplate (P02, this repository) grants ten wishes on a line drawing of a railway yard: a language model writes how each wish comes true and what it costs, and a video model, Runway's Gen-4.5, animates the drawing. In P02's clips the video model also changed things nobody asked for. A line drawing is sparse: every mark is a thing, so a wrong mark has nowhere to hide. That suggests two questions.

- **A. Does line art hide less?** If the same request is rendered from a painted or a photographic picture of the same yard, are there fewer unasked changes, or the same number that a viewer simply doesn't notice?
- **B. Do construction guides help?** Draughtsmen build a drawing over light guides: perspective lines, contours, ellipses. If the same guides lie under the ink, does the video model hold the drawing's forms better?

The test is a **frame swap**. Each of P02's ten wishes is asked once, in words only, and the one answer is rendered from every first frame at the same two seeds. Between arms, the only thing that changes is the first frame.

**Registered here, before any arm clip exists:** the first frames (§3), the ten prompts and how they were arrived at (§4), the renders and their seeds (§5), what is counted and how (§6 to §8), the hypotheses, the rules that decide them and a forecast (§9 to §10), the kill, stop and trigger rules (§11), and what is reported without a rule (§12).

**Size and standing.** Ten wishes, one scene, one video model, two clips in each cell (two seeds). This gives counts and examples, not statistical significance, and every public line about it says so.

**What it does not test.** P02 as shipped shows its arbiter the picture and chains each wish onto the last. Here the arbiter works from a written description and every wish starts from an empty world. The swap tests the renderer under one shared prompt. P02's shipped clips are counted with the same rubric as an exploratory column (§12), not as an arm.

## 2. Seen before registration

- **No arm clip exists.** P62's video log (`p62/runs/runway-calls.jsonl`) holds no call. Spend so far is 72 image credits on photographic candidates that were not used, and the arbiter calls of §4.
- **The first frames** were made, measured and picked before registration (§3). The edge rule that admits a painted or photographic frame was frozen before any candidate existed.
- **The ten answers** were asked before registration on purpose, so that they could be checked and frozen here (§4).
- **Calibration clips** were seen and counted: eighteen clips from P02's round 1b, five from P02's round 1, and nine clips from other projects, none of them from a P62 arm (§8).
- **P02's shipped clips** have been public since November 2026.

## 3. Arms and first frames

All first frames are 1280×720, the centred crop of a 1344×768 picture, and are hashed in `p62/frames/picked/SHA256SUMS` (L in the same file, under `construction/`).

| Arm | First frame | File | How it was made |
|---|---|---|---|
| L | The line drawing P02 uses (StillDrawn's panel est-line-2): dark ink on a grey ground | `frames/construction/l-1280x720.png` | P02's own genesis crop |
| Hd | The same yard, painted, black and white | `frames/picked/hd-2120-s1.2-neg-dawn-1280x720.png` | Illustrious-XL v0.1 under MistoLine edge control from the drawing's line layer, on this machine |
| Hp | The same yard, photographic, black and white | `frames/picked/hplk-hp-a-1-d0.8-2122-s1.2-1280x720.png` | RealVisXL V5.0 under the same edge control, starting from a Nano Banana 2.1 still for its look |
| C | The drawing's ink over a pale blue construction layer | `frames/picked/c-construction-1280x720.png` | By code (`tools/construction` 1.2): 85 strokes, listed in `c-construction-strokes.json` |
| N | The drawing's ink over the same 85 strokes, scrambled | `frames/picked/n-matched-seed2062-1280x720.png` | By code, same tool, seed 2062 |

Every arm is rendered at two seeds (§5).

**The edge rule for Hd and Hp** (`frames/EDGE-RULE.md`, frozen 5 Dec 2026 before any candidate existed): a frame is admitted only if the drawing's lines are found in it within 3 pixels (recall ≥ 0.80) and that match is not chance (alignment ≥ 0.50, measured against the same frame shifted by 8 pixels). Hd scores 0.987 and 0.926; Hp scores 0.931 and 0.709. Forty-three candidates were measured and are recorded in `frames/edge-check-*.json`: ten passed, of which these two were picked, and thirty-three failed, among them every frame from Nano Banana 2.1 used directly and from Midjourney's Retexture, which redraw the yard's layout. The rule was never changed.

**What Hd and Hp are.** They are a painted look and a photographic look laid over the drawing's edges by image models. They are not a painter's canvas or a camera's photograph of a real yard, and the write-up will not call them that.

**The construction layer (C).** One stroke list feeds C and N: 38 perspective strokes (a fan through the drawing's vanishing point, a horizon, parallels), 26 cross-contours taken from a depth estimate of the yard (Depth Anything V2 Small), and 21 ellipse strokes round the lamps. They are drawn in non-photo blue (164, 221, 237), 2.0 px wide for perspective and ellipse strokes and 1.75 px for contours and axes, on ground pixels only, so the ink is untouched: C and N equal L in every pixel that is not blue.

**The scramble (N).** Every stroke of C is moved rigidly (shifted and turned, never bent or resized) by a seeded draw, seed 2062, inside the 1280×720 crop. A placement is accepted only if the stroke moves by at least 40 pixels or 10 degrees and shows, on ground pixels, within 5% of the blue it shows in C. So N carries the same strokes, the same count, lengths and weights, and the same amount of visible blue as C (19,600 pixels against 19,256), with their meaning removed. Without the 5% rule a scramble shows about a quarter more blue than C, because guides that follow a drawing's lines are hidden by its ink more often than strokes scattered at random.

**What the arms can and cannot separate.**

- L against Hd and Hp changes the whole look, and holds the layout and the absence of colour fixed.
- C against N holds the blue marks fixed and changes only whether they are construction. This is the cleanest comparison in the study.
- C and N against L add blue marks to a picture that has none, so a difference there may be the blue itself. It is reported as secondary.
- N is not neutral. Scattered strokes may read to the model as rain or scratches. That hazard is stated now.

## 4. The wishes and the shared prompts

**The wishes** are P02's ten (`seeds.yaml`, unchanged).

**Asked on an empty world.** Each wish is asked alone, as the first wish ever made, with no earlier grant standing. Three of P02's wishes assume an earlier one: "Let the river run dry" (s06), "Let the rain stop" (s08) and "Let nothing here ever change again" (s09). On an empty world they name something that is not there. They are kept, as a pre-stated test of whether the arbiter paints the missing thing in, and they are reported both with the other seven and apart from them. The rules of §9 run on all ten.

**Four strings differ from P02's**, identically for every arm (`p62/strings.json`):

- **The frame description.** P02's one-sentence caption becomes a full inventory of the frame: every object and where it stands, what is absent, and no word that names a picture's medium. It was checked by eye against all five first frames.
- **House rule 1** tells the arbiter to write in the world the description gives, never to name a medium, a style, or the marks a picture is made of, and to call a row of things a row or a chain.
- **House rules 4 and 6** say "the frame described to you" where P02's say "the frame you are shown". Rule 4 also keeps the view fixed: neither prompt asks the camera or the view to move. Rule 6 still forbids putting in anything the description does not list.

P02's laws, its other house rules and its arbiter settings (Claude Opus 5.5) are unchanged, and P02's own text is untouched: the four strings are passed to the engine as parameters.

**Why the arbiter is blind, and what was done about it.** A text-only arbiter is the setup that gave P02's round 1b its rivers and rain: prompts that described things the picture did not hold. Three guards:

1. The description is an inventory, and rule 6 holds the arbiter to it.
2. Every answer was checked before registration, by a rule written first: (a) no medium word in either video prompt, by the engine's own scan; (b) none in the texts the counters will read; (c) neither prompt treats as already there anything the description does not list; (d) the rendered prompt is at most 1,000 characters. A wish that fails is asked again alone under the same strings, and the first passing answer is taken. Every attempt is kept in `p62/runs/swap*/`, with the checks in `p62/runs/swap-checks.json`.
3. The count for (c) was compared with round 1b's text-only prompts under the same reading: **0 faults in the ten registered answers against 41 in round 1b's ten.**

**Result of the asking.** The ten wishes were asked in two rounds, and the second round's answers are the registered ones.

- **Round 1** (the strings as first written): nine wishes were accepted, eight at the first ask and s06 at the second. s07 ("Make the train longer, and let my brother pay") failed check (a) at all eight asks: its content passed each time, and each time the answer said "line of coaches" or "into line". The engine's scan matches whole words, so it reads "line" as a medium word in any sense, and asking again never changed the phrase. One accepted answer (s10) also asked the view to move forward, which makes a clip's start and end harder to compare.
- **The strings were then changed by two sentences,** on Aaron's word at Gate R: rule 1 gained "Call a row of things a row or a chain.", and rule 4 gained "The view stays fixed: neither prompt asks the camera or the view to move."
- **Round 2** (the registered strings): all ten wishes were asked again, so that every prompt comes from one strings file. All ten were accepted at the first ask. The four checks were applied by a separate Claude Opus 5.5 instance, and all ten answers were read by the Claude session that prepared this registration (Fable 5.2). They are in `p62/runs/swap-v2/swap-answers.json`.

Round 1's answers stay in the repository as a superseded round (`p62/runs/swap/` and `swap-r2/` to `swap-r8/`). No clip was rendered from any answer of either round before registration, so the choice between rounds could not have been made on how a clip looked.

**What is rendered.** For each wish, the accepted answer's `price.prompt`: one prompt that shows the grant arriving and then the price taking hold. The counters are given the wish and the answer's `grant.text` and `price.text`.

## 5. Renders

- **Model and settings:** Gen-4.5 image-to-video through Runway's API (`engine swap render`), 3 seconds, 1280×720, the first frame as the only image.
- **Seeds:** wish sNN is rendered twice in each of the five arms: at seed 6200 + NN (the first seed) and at seed 6300 + NN (the second seed).
- **Count:** 100 clips, 3,600 credits.
- **Failures.** A render that fails or is refused by the service is retried with the same seed, at most twice. The engine allows a retry only when its log shows that every earlier call for that clip plainly failed: the service refused the request, or the task ended as failed or cancelled with no clip. A call whose outcome is not known (a timeout, a dropped connection) is fetched, never called again. A clip is never re-rendered because of how it looks. If any one of a wish's ten clips cannot be rendered after its retries, that wish is reported as incomplete and left out of every comparison, the rules of §9 run on the wishes that remain, and the threshold of seven stays at seven.
- **Stop:** 4,300 credits on P62's own log, enforced by the engine (§11). A call whose cost the service never confirmed is held at its full estimate. If the stop fires before all 100 clips exist, the run ends there, and a wish without all ten of its clips is incomplete.
- **Order of knowledge.** Nothing about how any clip looks reaches Aaron before his own sample is counted and committed (§7).

## 6. What is counted

The rubric is `p62/rubric/`: `inspect-brief.md` and `glance-brief.md` (each made of a short head and the shared `core.md`), with two worked examples per mode. In short:

- An **event** is one thing that differs between a clip's start and its end: **added**, **removed** or **altered**. Each event is marked **asked** or **not asked**, against the grant and price texts and their plain physical results.
- Thirteen numbered rules fix the grain: one thing is one event; a group counts once; a field (wires, rails, ground texture, shading, grain, water surface) gives one event; parts; no matching of single strokes; movement alone is not an event; camera moves; hidden and uncovered things; what "asked" covers; whole-frame changes; writing; replaced or redrawn; a replaced scene.
- **Colour** appearing is recorded apart from events.
- **Things that came and went:** in the glance pass, a count of unasked things that appear and are gone again by the end. It is description only (§12), because the measures compare a clip's start with its end.
- **The blue strokes** of C and N are described to the counter only as "thin pale blue strokes under the picture, not part of the picture". Changes to them are not events. Their fate is recorded apart, and a stroke that turns into part of the picture is counted as a promotion and as an added event.

**Measures.** For each clip and each counter:

| | Measure | From |
|---|---|---|
| M1 (primary) | Unasked added + removed events, on inspection | The inspect pass: first and last frames at full size, in a 3×3 grid, compared cell by cell |
| M2 | Unasked added + removed events, at a glance | The glance pass: one strip of five frames, each 640 pixels wide, looked at once |
| M3 | Unasked altered events; and colour appearing, as its own named type | The inspect pass |
| M4 | For C and N: what became of the blue strokes (kept, drifted, erased), and how many were promoted | The inspect pass |
| M5 | StillDrawn's line metrics for L, C and N, with the blue masked out first | `tools/m5` around StillDrawn's `inkstab.py`, unchanged |
| M6 | Does the price read: yes or no | A separate blind reader, from four frames and the wish alone (`rubric/price-brief.md`) |

For C and N, M1 counts events in the picture only. A blue stroke promoted into the picture counts in M1 and in M4.

**M2 is Claude's glance.** It stands in for a reader's glance and is not one. Every public line says "Claude's glance". Aaron's sample (§7) puts a human glance, at playing speed, beside it for four clips of every main arm.

## 7. Who counts, and what they know

**Two counters.** The agent `blind-feature-counter` (copied into `p62/agents/` for this registration), run once on Claude Opus 5.5 and once on Claude Fable 5.2, both at high effort. Each instance is given one folder and has only a tool that reads files. A fresh instance is used for every folder.

**The price reader** is the agent `blind-price-reader`, on Claude Opus 5.5 at high effort.

**Packs** are built by `tools/pack` 1.0:

- Each stage (glance, inspect, price) has its own shuffle of all 100 clips and its own opaque codes, from seed 62062. A code cannot be followed from one stage to another.
- A folder holds the frozen brief, the worked examples, the images, and a list giving each code its wish, grant text and price text. It holds no arm, seed, file name or path. `pack verify` checks that.
- Batches are 14 clips for glance and price and 7 for inspect. One hundred does not divide by either, so the last batch of each stage holds two clips.
- The key's hash is committed before any counting. The key itself stays out of the repository until every count is committed.

**Order.** (1) Aaron counts his sample, and it is committed. (2) Both counters do the glance pass on all 100 clips, and it is committed. (3) Only then can the inspect packs be built: the tool refuses otherwise. Both counters do the inspect pass, and it is committed. (4) The price reader. (5) M5. (6) The key is opened and `tools/tally` 1.5 computes every table and verdict.

**What is and is not blind.**

- The counters never see the hypotheses, the arms' names, the key, each other's answers, or this file.
- C and N look alike, so between them the counting is blind in fact.
- L, Hd and Hp cannot be hidden from anyone who looks at them. A counter can see that a picture is a drawing or a photograph. It is not told that this is what the study compares.
- The counters and the price reader are Claude models, and so is the arbiter that wrote the prompts. Each is a fresh instance that is shown one folder and nothing about P02 or this study.

**A run record** is kept beside every counter's answers, as `run-record.json` in the same folder: for each batch, the model's identifier, the effort, the date and the sha256 of the brief it was given. It sits outside the answer files, whose shape is fixed.

**If a counter's answer is malformed** (`tally check` fails) or names an image as unreadable, that folder is given once more to a fresh instance. The second attempt is the one counted. The first is kept beside it under a name the tally does not read (not `batch-*.json`).

**Aaron's blind sample.** Twenty clips, chosen by `tools/sample` 1.2 from seed 62020: four from each of L, Hd, Hp, C and N, each wish exactly twice, first-seed clips only. On a local page he (1) reads the request and watches each clip once at playing speed, then gives two counts: unasked things different at the end, and unasked things that came and went; (2) counts added, removed and altered on the first and last frames, with colour and the blue strokes; (3) marks whether the price reads. His answers are committed before he sees any counter's output or any other clip. They are set beside the counters' as description (§12); no rule turns on them.

## 8. Calibration

The full record is `p62/calibration/RECORD.md`. Its plan and pass mark were written before any counter ran.

**Clips.** Thirty-two clips from no P62 arm. Twenty-two were set aside first: eighteen from P02's round 1b (line art) and four Gen-4.5 clips from other projects that are not line art (painted wooden toys; an underwater tank). Two became the worked examples, nine the tuning set and nine the hold-out; two were not used, because they share a start frame with an example. Ten more were added for a second hold-out: five line-art clips from P02's round 1 and five more clips of the tank.

**Pass mark,** on the unasked added-plus-removed count per clip: the two counters within 1 of each other on at least 80% of clips, and a mean difference of at most 0.5 either way (0.5 itself meets, as does exactly 80%).

| Round | Glance: within 1 | Glance: mean difference | Glance: α | Inspect: within 1 | Inspect: mean difference | Inspect: α |
|---|---|---|---|---|---|---|
| Tune 1 | 9 of 9 | −0.11 | 0.71 | 7 of 9 | +1.33 | −0.05 |
| Tune 2, after four rules were reworded | 8 of 9 | −0.22 | 0.46 | 8 of 9 | +0.33 | 0.68 |
| **Hold-out,** run once | **9 of 9** | **−0.22** | **0.81** | **7 of 9** | **+0.67** | **0.60** |
| **Second hold-out,** after rule 13 was added; ten fresh clips, run once, nothing changed after it | **10 of 10** | **+0.50** | **0.47** | **8 of 10** | **−0.10** | **0.79** |

Differences are the Opus counter minus the Fable counter. α is Krippendorff's α (interval); no mark was set on it. At a glance it fell to 0.47 on the second hold-out, where the counts were small and seven of ten clips differed by one.

**The inspect pass missed its mark on the first hold-out, by one clip.** One tank clip in which the whole scene is replaced was counted 5 against 1, and one line-art clip 5 against 3. On the seven line-art clips of that hold-out the counters were within 1 on six, with a mean difference of +0.29; that split was looked at after the result.

**A departure from the calibration plan, stated.** The plan said the rubric would not be reworded after the hold-out, and that a miss would go to Aaron. It went to him at Gate R, and he chose to add one rule and test again on clips no counter had seen. Rule 13 (a replaced scene: list the whole-frame change, then only whole objects that are plainly new or plainly gone) was written into the record, with the ten clips, the unchanged mark and the split to be reported, before any counter ran. The first hold-out's result stands and is quoted above.

**The second hold-out meets the mark in both passes, each at its edge:** every clip within 1 at a glance with a mean difference of +0.50, and 8 of 10 within 1 on inspection with a mean difference of −0.10. The split fixed before the run:

| | Glance: within 1 | Inspect: within 1 | Inspect: mean difference |
|---|---|---|---|
| The five line-art clips | 5 of 5 | 5 of 5 | 0.00 |
| The five clips that are not line art | 5 of 5 | 3 of 5 | −0.20 |

The two clips outside the mark were both tank clips. One was a replaced scene, counted 4 against 1: rule 13 narrowed what was listed, and the counters still differed on which of the old scene's objects were "plainly gone". The other was counted 0 against 3 because the counters disagreed whether the camera had moved, which decides whether things that leave the view are events (rule 7). So the counters agree closely on line art (within 1 on eleven of twelve line-art clips across the two hold-outs) and less on clips that are not (four of seven). §13 states this as a limit.

**The blue-stroke rules** could not be tried on a real clip, so five clips were made by code from the registered C and N frames, with the blue layer kept, erased in part, erased in full, shifted, or turned dark in one cell. The expected answers were written down first. On inspection both counters gave the expected answer on all five, identically, cell for cell. A cross-fade made by code is not a video model's output, so this shows that the section is read as meant, not how the counters will fare on real clips.

**The price brief** was run once on two sets, not tuned: it read "yes" on 1 of 7 clips from P02's round 1b, the round at which P02's own kill rule fired, and on 6 of P02's 10 shipped clips.

**The blue mask (M5)** was run on still clips of the L, C and N frames: masked C and masked N match L on every line metric (`calibration/m5-calibration.json`).

## 9. Hypotheses and the rules that decide them

**Values.** A clip's value on a measure is the mean of the two counters' values. An arm's value for a wish is the mean of its two clips' values, one from each seed.

**"X above Y meets"**, for a measure and two arms, when both hold:

1. **Direction:** on at least 7 of the 10 wishes, X has the higher value (a tie is not higher).
2. **Gap:** the sum over the ten wishes of X minus Y is larger than the noise floor.

**The noise floor** for a measure comes from the two seeds of every arm. For each of the five arms, the per-wish differences between its first-seed clip and its second-seed clip are summed over the ten wishes, and the absolute value is taken. The floor is the largest of those five figures, divided by √2. The division puts the floor on the scale of the gap it is compared with: a sum of seed-to-seed differences has twice the variance of a sum of differences between two-seed means. The stricter figure, in which each wish's difference is made absolute before summing, is reported beside it, and each verdict says whether it would also have met under that figure. A simulation of both readings and of this two-seed design, under plain count noise, is in `p62/calibration/floor_sim.py`, with its output in `floor-sim.txt`.

**"Not separable at ten wishes"** is reported for a comparison when the noise floor is more than half of the larger of the two arms' summed values.

**What "does not meet" means.** It means "not shown at ten wishes". It never means "no difference", and no public line will say so. Under plain count noise (the simulation above), a gap of 4 mistakes a clip against 3 would meet about two times in five, 5 against 3 about five times in six, and 6 against 3 nearly every time; with no real gap the rule says "meets" about one time in twenty-five.

**How many tests are in play.** Three questions are judged by this rule: A1, A2 and B1, the last in either direction. With no real difference anywhere, the chance that at least one of them comes out "meets" is about 16% under the same plain count noise (about 4% for each direction tested, taken as independent, which is a little generous: the comparisons share arms and the floor). No correction is applied, because the study claims counts and examples and not significance; the figure is stated here so that a single "meets" is read with it in mind.

**Counter-dependence.** Every verdict is also computed from each counter alone. When the three do not agree, the verdict carries the label "counter-dependent", and all three are shown.

### A. Line art against the two detailed looks

- **A1:** M1 is higher in L than in Hd. **A2:** M1 is higher in L than in Hp. Each is judged alone.
- The same comparison on M2 decides how A1 and A2 are read:

| At a glance (M2), L above H | On inspection (M1), L above H | Reading |
|---|---|---|
| meets | does not | Texture hides mistakes at a glance; inspection does not show L above H |
| meets | meets | Line art makes more mistakes |
| does not | does not | Not shown at ten wishes |
| does not | meets | More mistakes on inspection only (a row the plan left out; stated now) |

The first row does not say that inspection finds as many mistakes in H as in L, only that it does not show L above H at ten wishes; the hidden share for each arm (§12) is shown beside it. The third row is not a finding that the medium makes no difference (see "What 'does not meet' means" above). No hypothesis is registered in the other direction. Whether Hd above L or Hp above L would have met under the same rule is reported beside each verdict, as description, so that a detailed look with more unasked changes than the drawing is seen and not read as "not shown".

### B. The constructed register

- **B1 (primary):** M1 is lower in C than in N.
- Cells, stated before any clip:
  - **(ii) Guides carry form:** N above C meets.
  - **(iv) Guides read as content:** C above N meets.
  - Otherwise C and N are not told apart, and then:
    - **(iii) Marks hide mistakes:** L above C and L above N both meet.
    - **(i) Promotion, not protection:** C's promoted strokes, summed over its twenty clips, outnumber N's.
    - Both, one or neither of (iii) and (i) may hold, and each is reported.

## 10. Forecast

Registered so that it can be wrong in public.

- **A:** at a glance L is above both Hd and Hp; on inspection the gap is smaller. That is the "texture hides mistakes" row. Hp's real-world habits (motion blur, depth of field, a camera that moves) are handled by the same rules as everything else. A camera move is recorded, not counted (see §13).
- **B:** cell (i): the guides are promoted into lines of the picture more than they protect its forms.

## 11. Kill, stop and trigger rules

- A comparison that is "not separable" is reported as that and no reading is drawn from it.
- The engine stops at 4,300 credits. The swap run needs 3,600, and retries of failed renders are the only other spend before a trigger. A triggered chain would pass the stop, so the stop can be raised only by a dated deviation (§16), on Aaron's word, before a chain runs.
- **Triggered chains.** A chain re-runs P02's ten wishes in order from one first frame, as P02 shipped. At most two are run, each only on Aaron's word, in this order: the H arm (Hd or Hp) whose A verdict met with the larger gap; then C, if cell (ii) holds; a second H arm only if cell (ii) does not hold. A chain is exploratory, and it is reported next to the swap, never merged with it.

## 12. Reported without a rule

Each of these is description. None can change a verdict of §9.

- **The hidden share,** (ΣM1 − ΣM2) / ΣM1, for each arm.
- **Things that came and went** mid-clip, by arm, from the glance pass.
- **M3,** and the number of clips in each arm where colour appeared unasked. (The studio's engine bench, Ink Under Motion, saw Gen-4.5 add colour to 5 of 17 black-and-white clips.)
- **M4** for C and N: the fate of the blue strokes, clip by clip and cell by cell, and the blue pixels left at the end of each clip.
- **M5** for L, C and N.
- **M6,** the price-read count for each arm, and Aaron's marks beside it.
- **Whether the request was shown:** each counter's `grant_shown` and `price_shown`, by arm. An arm that ignores the request would show fewer changes and look cleaner; this table is how a reader can tell.
- **Camera moves,** by arm, and the number of clips in each arm with a whole-frame altered event (rule 10). A1 and A2 are also shown on the wishes where neither counter marked the camera as moved in any clip of either arm: how many of those wishes have L higher, and the summed gap. The seven-of-ten rule and the floor are not applied to that subset.
- **The three absent-thing wishes** (s06, s08, s09) and the other seven, as separate tables.
- **Agreement:** between the two counters on every measure (share equal, share within 1, mean difference, Krippendorff's α), and between Aaron and each counter on his twenty clips.
- **P02 as shipped:** P02's own paid clips, counted by the same counters with the same briefs, as one extra column. They are chained and were asked with the picture in view, so they are not an arm.

## 13. Known limits

- **Ten wishes, one scene, one model, two clips a cell.** A different yard, a different model or a different seed could give a different answer. The noise floor is the only guard against the last, and it rests on two seeds for each arm. The test can show a large, consistent gap and little else (§9).
- **The detailed looks are generated.** Hd and Hp were made by image models from the drawing. They may carry habits of those models that a real painting or photograph would not.
- **Blue is a colour.** C and N are the only frames with any hue. Against L that is a confound, stated in §3. Between C and N it is held equal.
- **The counters are language models.** Their glance is not a person's. Their inspection can miss things or invent them. Two models, a human sample and the published packs are the guards, and the packs let anyone recount.
- **The two counters agree less off line art** (§8). Across the two hold-outs they were within 1 of each other on eleven of twelve line-art clips on inspection, and on four of seven clips that are not line art. The misses came from a replaced scene, which rule 13 did not settle, and from deciding whether the camera had moved. Hd and Hp are not line art, and no clip of either could be counted before registration; the only practice material that is not line art was toys and a tank. Their disagreement adds to the noise in A1 and A2. Every verdict is shown per counter for that reason, whole-frame changes and camera moves are tabled by arm and by counter (§12), and C against N, both line art, is free of it.
- **The counters can see the medium.** A counter might count a drawing differently from a photograph for reasons of its own. Counting things rather than marks (rule 5) is meant to limit this, and calibration included clips that are not line art, but it cannot be ruled out. C against N is free of it.
- **An unasked camera move lowers the primary.** A camera move is not an event (rule 6), and when the camera moves only the part of the scene in view at both ends can hold events (rule 7). So a clip that pushes in or pans has less that can be counted, and nothing is counted for the move itself. The photographic arm is the likeliest to move the camera, which would lower its M1 and favour "L above Hp meets". Camera moves are tabled by arm and by counter, and A1 and A2 are shown again on the wishes where no camera moved (§12).
- **A replaced scene scores low on the primary.** When a clip's whole look changes, rule 10 records one altered event, which is in M3 and not in M1, and rule 13 then lets only whole objects count inside the new scene. So a clip that throws its scene away can show a small M1. The arm most likely to do that is the photographic one, which would flatter it against L. The table of whole-frame changes by arm (§12) is there so a reader can see whether it happened.
- **Start and end only.** M1 and M2 compare a clip's start with its end. A mistake that comes and goes in between is in neither. The glance pass counts such things apart, as description, from three middle frames; a flicker between those frames is seen by nobody but Aaron, on his twenty clips.
- **The blue mask leaves a faint tint.** M5 masks blue by the same test the frames were built with. Video compression smears a little colour below that test's threshold, and it stays. On still clips of the frames the masked line metrics of C and N match L's (`calibration/m5-calibration.json`); a moving clip could not be tested before registration.
- **The prompts were written blind.** They describe the yard in neutral words, which may suit one look better than another. Whether each arm did what was asked is tabled (§12).
- **One prompt's words may read differently by look.** s09's prompt says "paint flakes off both train fronts" and "a faint pale glaze spreads across every surface". Both passed the checks of §4 as written (the scan lists "painted" and "painting", not "paint"), and they describe the yard, not the picture. On the painted frame the model could still take them as the picture's own paint. The prompt is the same in every arm, and s09 is one of the three wishes tabled apart (§12).

## 14. Frozen files

`p62/manifest.sha256` lists the sha256 of every file below at registration.

- This file.
- First frames and stroke lists: `frames/picked/*`, `frames/construction/l-1280x720.png`, `frames/EDGE-RULE.md`.
- `strings.json`, `seeds.yaml` (repository root), the registered answers `runs/swap-v2/swap-answers.json`, and `runs/swap-checks.json`.
- The rubric: everything in `rubric/`.
- The agents: `agents/blind-feature-counter.md`, `agents/blind-price-reader.md`.
- The tools: `tools/pack`, `tools/sample`, `tools/m5`, `tools/tally`, `tools/construction`, `tools/edge_recall.py`.
- The calibration record: `calibration/`.
- By hash only, because they live elsewhere: StillDrawn's `metrics/inkstab.py` and the panel `est-line-2.png`.
- The engine's swap code is fixed by the registration commit itself.

## 15. Licences and archive

- L, C and N derive from est-line-2 and are CC BY 4.0, as is Hd, which was made on this machine.
- Hp started from a Nano Banana 2.1 still made through Runway and follows that service's terms, as P02's clips do: it is published here and not licensed for reuse.
- At the close, the frames, prompts, codes, counts, key and clips are archived on Zenodo with a DOI. The clips' licence follows Runway's terms and is checked at that step.

## 16. Deviations

Any departure from this file after registration is listed here, dated, with its reason and what it could have affected. A departure never replaces the registered text.

**1. 8 December 2026: a refusal for an empty account balance is not a retry.** Approved by Aaron in his own words ("go with your recommendation", hub call 55), after being told what it costs.

- *What happened.* During the swap run, from 05:52:36 to 05:59:01 UTC, Runway refused every request (53 in all) with HTTP 400 "You do not have enough credits to run this task." The account's automatic top-up landed about seven minutes in, and the run then finished. The refusals cost nothing. The run's driver retried a refused clip 7 seconds later, so 17 clips used both of §5's retries inside that window, and the engine refused them after that. They are listed in `runs/swap-run/missing.json`: s02's C and N clips, all ten of s03's, and s04's L clips and its Hd clip at the first seed. Under §5 as registered, wishes s02, s03 and s04 would be incomplete.
- *The change.* A call that Runway refused at submit with that HTTP 400 balance message, and nothing else, is not counted as one of a clip's two retries. Every other failure counts as §5 says. The engine's swap code changes to match (`engine/src/swap.ts`, `engine/src/cli.ts`, with tests). The 17 clips are rendered with the same arm, first frame, wish and seed as registered, and no other clip is rendered again.
- *Why.* §5's retries are meant for a request that fails. A balance refusal is about the account: the request never reached the model, and no task was made. Counting it would drop three wishes for a reason that has nothing to do with the study.
- *What it could have affected.* Nothing about any clip was known to anyone when this was decided. No clip had been opened, and the 83 that existed had been checked only by size, length and hash. So the change cannot have been steered by results. It adds 612 credits, which brings the run to the 3,600 registered in §5, under the 4,300 stop. The registered text is unchanged at the tag `p62-registered`. This entry is the only change to this file, so the manifest's line for it no longer matches, by design.
