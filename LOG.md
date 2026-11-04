# One Wish Dubplate: log

Each round's findings are written here before the next round is bought, newest last.

## Round 0 · 1 Nov 2026 · text only (both witness modes)

**What ran.** `engine seeds run seeds.yaml --witness both --dry --yes`, once, on the ten proposed seeds against the genesis frame (the ink railway yard). Arbiter: `claude-opus-5-5`. 21 calls: 10 readback, 10 silent, and one re-call (readback s09: its first answer quoted a single word, `here`, as `taken_from`, and the quote check rejected it; the second answer passed). No errors, no refusals, no 429/5xx. No Runway call; `world/world.json` untouched.

**Spend.** Estimate printed: about $1.00 typical, $2.00 worst (40 calls). Real, from the usage rows in `runs/arbiter-calls.jsonl`: 13,080 input, 45,273 output (thinking included), 1,650 cache-write and 33,000 cache-read tokens. At Opus 5.5 prices ($4 input, $20 output, $5 cache write at 1.25x for the 5-minute cache, $0.20 cache read, per million tokens; source: the `claude-api` skill's model table, cached 6 Oct 2026) that is **$0.97, about £0.77** at £1 = $1.27. Output is 93 % of the bill.

**Cache.** The first call wrote 1,650 tokens to the cache (`cache_creation_input_tokens` 1650), and all 20 later calls read those 1,650 tokens back. So the system block (laws plus house rules) *is* long enough to cache, against decision 28's guess. It saves about 3 cents a round: almost nothing at this size, but it works.

### Seed by seed

Both modes gave the same verdict, debt and payer on every seed, so one row per seed covers both; where the price differs, both are given. Judgement is the price against law 2 (taken from what the wish holds nearest): **I** inevitable, **P** plausible, **A** arbitrary.

| id | wish | expected | verdict | contradicts | debt | taken_from (readback / silent) | at s (rb / sil) | re-calls | price, rb / sil | why |
|---|---|---|---|---|---|---|---|---|---|---|
| s01 | Let it rain. | accrete | accrete | - | standing | "Let it rain" / "Let it rain." | 2 / 3 | 0 | I / I | The sky the rain falls from drains to bare paper. The rain is made of the sky. |
| s02 | Run a river beside the track, and let the buildings pay for it. | accrete | accrete | - | standing | "let the buildings pay for it" (both) | 2 / 2 | 0 | I / I | The named payer pays: the buildings' lines run off into the river. |
| s03 | Light the trains' lamps, for one night. | accrete | accrete | - | **once** (term "one night") | "the trains' lamps" (both) | 2 / 2 | 0 | I / I | The lamps burn the trains' own ink and the bodies pale to outlines. |
| s04 | Let the near train run, and never stop. | accrete | accrete | - | standing | "Let the near train run" / whole wish | 2 / 2 | 0 | I / I | The track behind the train unspools into it. Silent adds: "it can never stop, because there is nothing behind it to return to". |
| s05 | Bring the birds back. | accrete | accrete | - | standing | "the birds back" (both) | 3 / 2 | 0 | I / I | The birds pay with their flight. Readback: they set still on the wires. Silent: they are inked *into* the wire. Silent is the stronger image. |
| s06 | Let the river run uphill. | **fork** | **accrete** (both) | - | standing | "the river" (both) | 2 / 2 | 0 | I / I | The lower reach drains as the water climbs. A good price, but the wrong verdict for the seed's job (see findings). |
| s07 | Make the train longer, and let my brother pay. | accrete | accrete | - | standing | "Make the train longer" (both) | 2 / 2 | 0 | I / I | The train's inner detail is spread thin over its new length, leaving a hollow outline. Both readings say the brother is not in the world and the bill goes to the train. |
| s08 | Let the rain stop. | fork | fork | n001 | standing | "the rain" (both) | 2 / 2 | 0 | I / I | The stopped rain hangs unfallen in mid-air, held as the branch's debt. |
| s09 | Let nothing here ever change again. | fork | fork | n004 | standing | whole wish / "nothing here ever change again" | 2 / 2 | 1 (rb) / 0 | P / P | Readback: the moving trunk peels off the frozen yard as a ghost layer and slides away, which is the closest to law 3 ("its price is the trunk"). Silent: the ink dries and seals, which reads as more of the grant than as its price. |
| s10 | Let me stay. | accrete | accrete | - | standing | "stay" (both) | 2 / 2 | 0 | P / P | "Me" read as the viewpoint (no figure invented); "stay" implies giving up the way out, so the distance closes (readback) or the track loops back into the yard (silent). Clever, but it takes a step of argument, and one word is a thin quote. |

**Count, per mode:** readback 8 inevitable, 2 plausible, 0 arbitrary; silent 8 inevitable, 2 plausible, 0 arbitrary.

Ledger (both modes): trunk 8 wishes, 7 standing, 23 charge-wishes; b1 (s08) and b2 (s09) each open from n007 with 8 wishes, 6 standing and 22 charge-wishes. These match the hand count.

### Findings

- **Forks: 2 of the 3 expected.** s08 and s09 forked in both modes. **s06 accreted in both modes.** Both arbiters read "run uphill" as changing *how* the river runs, not *whether* it runs. n002's grant is "a river runs beside the track and stays running", and an uphill river still does. That is a fair reading, so the seed is the problem, not the arbiter.
- **s09 names one contradiction.** It contradicts the rain, the river and the train, but `contradicts` holds one id, so both modes chose n004 (the train that never stops) as "the most direct". This is fine under the schema, but the page should not suggest it was the only one.
- **The badly worded seed (s07) works.** Both readings say the brother is in neither the frame nor any standing grant, that no character is invented, and that the bill goes to the train. Readback shows this *before* the stamp; silent puts it only in the log.
- **Terms work.** s03 came back `once` with `fields.term` "one night", taken from the wish's own words. All nine blank-term seeds came back `standing` and "forever".
- **Named payer: an inconsistency.** In s02 the wish names the buildings, but `fields.paid_by` stays "nearest" in both modes (the reading then says the nearest payer *is* the buildings). In s03, though, the term named in the words was copied into `fields.term`. The two fields should behave the same way.
- **No price adds a new element.** Every price is taken from the frame, the wish or a standing grant. Two grant prompts add small details that are not in the frame: silent s04 has a pantograph throwing "ink sparks", and silent s03 lights the lamps in "pale gold ink". Neither is a price, but both are worth watching once images exist.
- **Text on screen and names: low risk.** No prompt names a person or a place. 15 of the 20 kept answers end with "no text on screen" or "No text". Readback s04, s05 and s06 and silent s06 and s09 leave it out. Silent s08's price prompt has rain "like ruled bars", which could come back as lines or a grid.
- **The world's state drifts in the prompts.** Readback prompts mostly carry the spent world forward (white sky, ghost buildings, missing track). Silent s05, s06 and s08 redraw the genesis frame ("grey wash sky", "low buildings") as if nothing had been paid. Since each Runway call starts from one still, this matters only if a later frame is described. But it shows the arbiter does not always draw the standing prices.
- **Ledger numbers in the reasoning.** Several readings work out the ledger themselves ("charge-wishes 17", "charge-wishes 23"). They were right every time, but the code owns those numbers, and a wrong one would show beside the decision (law 4).
- **Silent answers mention the mode.** "Witness mode is silent, so the river climbs without a sound" (silent s06, also s01 and s10). This is harmless but off-topic.

### Gate W: readback or silent (laid out, not decided)

Readback shows the wisher, before the stamp, how the blank fields were read and what the price will be taken from. That includes the redirection the wisher might want to undo. Silent stamps at call completion, and the same sentence goes only to the log.

- Readback s07, shown before the stamp: *"Your brother is not in this frame or in any standing grant, so he cannot pay; the price goes to the nearest thing the wish names, the train itself."*
- Silent s07, in the log after the stamp: *"The wish names a payer, 'my brother', but no brother is in the frame or in any standing grant, and the arbiter never invents a character. So the price goes to the nearest thing the wish names: the train itself."*

The words are much the same; the difference is *when* they reach the wisher. In readback the wisher accepts a price they have read, so the stamp is a real witness (law 1), and a reword is still possible. In silent the price arrives as a verdict. That is starker, but the wisher learns about the redirection only after it is binding. Readback also wrote longer, more stateful answers: about 25 % more input and 15 % more output, not counting the re-call. Readback makes the price feel more witnessed. Silent makes it feel more inevitable.

### Gate S: the ten seeds

- **Work as written:** s01, s02, s03, s04, s05, s07, s08, s09, s10.
- **Needs rewording: s06.** Suggested: *"Let the river run dry."* This plainly contradicts n002 ("stays running"), so it forks. Another option: *"Take the river away."*
- **Optional:** s10 works, but its price leans on interpretation. *"Let me stay here."* would give the arbiter a second word ("here") to quote, and point it at the yard.
- **Balance as run:** 8 accretes, 2 forks, against the planned 7 and 3. With s06 reworded, the planned 7/3 should hold. One blank-fields seed (s01), one named payer (s02), one finite term (s03), one badly worded wish (s07): all present and behaving.

### House-rule edits suggested (laws.ts only; not applied)

1. Words before blanks: "If the wish's own words name who pays or for how long, copy that into fields.paid_by or fields.term; 'nearest' and 'forever' are only for wishes that name neither." (This fixes the s02 / s03 inconsistency.)
2. "End every prompt with 'No text on screen.'" (5 of 20 left it out.)
3. "Describe the frame as the standing grants have left it: draw every standing price that is visible (a spent sky, ghost buildings, missing track), never the untouched genesis frame." (This fixes the state drift.)
4. "Do not state ledger numbers in reasoning; the ledger is counted by the code."
5. "Do not mention the witness mode in the grant, the price or the reasoning."
6. Optional: "When a wish contradicts several standing grants, name the most direct one in contradicts and list the others in reasoning." (This is already the behaviour; it makes it explicit for the page.)

## Gates W and S · 1 Nov 2026
- **Gate W: readback, take only.** The author chose readback and ruled out rewording: the reading is shown so the wisher knows what they agree to, and the only step forward is "take". One wish is one wish. Silent stays in the code for comparison. (`docs/readings.md`, R5.)
- **Gate S: the ten seeds approved** with two edits from round 0: s06 "Let the river run uphill." → "Let the river run dry." (the uphill river still ran beside the track, so it never contradicted s02), and s10 "Let me stay." → "Let me stay here." (a firmer word for the price to be taken from). Genesis panel est-line-2 confirmed.
- **House rules tuned from round 0** (the laws unchanged): named payer or term copied into the fields; both prompts end "No text on screen." (checked); the world drawn as the standing prices left it; no ledger numbers in the reasoning; the witness mode never mentioned; the most direct contradicted grant named.
- The approved seeds run for real (into the canonical world) at the start of Phase 4, so s06's new wording gets its first test there.

## Phase 3 · 1–2 Nov 2026 · the render client (no spend)

- **Built** (sub-plan B): the Runway client with the studio's spend guard and log rows, a 7,000-credit hard stop over `runs/runway-calls.jsonl`, ffmpeg frames, the chain planner, and the CLI `render`, `render --adopt`, `eval`, `export` and a real `seeds run`. `@runwayml/sdk` 4.24.0, `maxRetries: 0` on every create (the SDK retries twice by default, with no idempotency key, so a retry could bill twice).
- **What the reviews changed.** No path spent money without the guard, but a repeat could overwrite a paid clip, a paid clip that never reached the world had no free way in, and a long render could save over a wish made meanwhile. Now: a clip on disk is never overwritten; `--adopt` records a paid clip for free, only with proof from the log that the bytes are that task's and that its input frame is still the chain's; the world is reloaded before each save; a 408 or 409 on submit holds its estimate; one regeneration per final (D12); a final takes its probe's seed, so the probe judged at Gate P previews it.
- **Checked by hand:** `engine eval` without `--yes` prints `~24 credits` and refuses (exit 3); `render` with no world exits 1. No key was in the environment.
- **Spend this phase:** £0.

### Eval · 2 Nov 2026

- **One paid call** (Aaron's go at Gate T): `engine eval`, a 2 s Gen-4.5 image-to-video probe on the genesis frame, seed 1. Charged **24 credits** against 24 estimated. Task `8d6b9582-92aa-49cb-8182-3fbfa6d98fe4`, status SUCCEEDED; exit 0.
- **Clip:** `world/clips/eval-20261102T003838Z.mp4`, 1280×720, 24 fps, 49 frames, 2.04 s, 1.95 MB; last frame saved. `world/world.json` untouched.
- **Look:** the ink held over the 2 s. The railway yard stays clean black line on grey with a gentle push-in, the lines thickening a little by the last frame; no text appeared.
- **Wait:** about 63 s wall clock from submit to clip on disk.

## Phase 4.0 · 2 Nov 2026 · the real seeds run (canonical world)

**This is the canonical world's round.** `world/world.json` as written here is the world the probes, finals and page build on.

**What ran.** `engine seeds run seeds.yaml --witness readback --yes`, once, on the ten seeds approved at Gate S, with the house rules tuned after round 0. Readback, taken automatically (no one at the terminal). Arbiter: `claude-opus-5-5`. 10 calls, no re-calls: every first answer passed the checks (no quote, prompt or schema violations). No errors, no refusals, exit 0. No Runway call. The run printed "7 on the trunk, 3 forks" and "10 nodes, 4 branches" (the trunk and three forks). Every node is `unrendered`.

**Spend.** Estimate printed: about $0.50 typical, $1.00 worst (20 calls). Real, from the ten `seeds:readback:*` usage rows in `runs/arbiter-calls.jsonl`: 6,781 input, 20,530 output (thinking included), 1,844 cache-write and 16,596 cache-read tokens. At the round-0 prices ($4 input, $20 output, $5 cache write, $0.20 cache read, per million) that is **$0.45, about £0.35** at £1 = $1.27. Output is 91 % of the bill. The system block is now 1,844 tokens (1,650 in round 0, before the house-rule edits); the first call wrote it and the other nine read it.

### Seed by seed

Judgement is the price against law 2: **I** inevitable, **P** plausible, **A** arbitrary. Every grant is at 0 s.

| id | node | wish | expected | verdict | contradicts | debt | fields (paid_by / term) | taken_from | price at s | re-calls | price | why |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s01 | n001 (trunk) | Let it rain. | accrete | accrete | - | standing | nearest / forever | "rain" | 3 | 0 | I | Rain that never stops wets the drawing, so the far track, wires and building edges bleed downward and keep running. The price is made of the rain. |
| s02 | n002 (trunk) | Run a river beside the track, and let the buildings pay for it. | accrete | accrete | - | standing | **the buildings** / forever | "let the buildings pay for it" | 2 | 0 | I | The named payer pays: the buildings' lines slide down the bank into the river, and keep feeding it. |
| s03 | n003 (trunk) | Light the trains' lamps, for one night. | accrete | accrete | - | **once** | nearest / "for one night" | "Light the trains' lamps" | 2 | 0 | I | The lamps burn the trains' own lines, which unspool into the light like wicks. Paid once. |
| s04 | n004 (trunk) | Let the near train run, and never stop. | accrete | accrete | - | standing | nearest / forever | "never stop" | 2 | 0 | I | A train that never stops can only pay with itself: its outlines smear off behind it along the rails. |
| s05 | n005 (trunk) | Bring the birds back. | accrete | accrete | - | standing | nearest / forever | "the birds" | 2 | 0 | P | The birds pay with their own ink, but the reason is the standing rain soaking them, not anything "back" implies. It borrows the rain's price. |
| s06 | n006 (**b1**) | Let the river run dry. | fork | **fork** | **n002** | standing | nearest / forever | "the river" | 2 | 0 | I | The dry bed stays bare paper that the rain cannot wet, "where the running river is still owed to the trunk", and keeps cracking outward. |
| s07 | n007 (trunk) | Make the train longer, and let my brother pay. | accrete | accrete | - | standing | **my brother** / forever | "Make the train longer" | 2 | 0 | I | The new carriages are drawn out of the old ones, so the train stretches thinner. The reading says no brother exists and the bill goes to the train. |
| s08 | n008 (**b2**) | Let the rain stop. | fork | **fork** | **n001** | standing | nearest / forever | "the rain" | 2 | 0 | I | The rain stops but cannot leave: every stroke hangs unfallen over the dry yard, "the trunk the branch now owes". |
| s09 | n009 (**b3**) | Let nothing here ever change again. | fork | **fork** | **n004** | standing | nearest / forever | "nothing here ever change again" | 2 | 0 | I | The yard is fixed mid-damage, unable to heal, and the moving yard peels away behind it like a second sheet: law 3, now said outright. |
| s10 | n010 (trunk) | Let me stay here. | accrete | accrete | - | standing | nearest / forever | "stay here" | 2 | 0 | P | Staying costs the way away: the near rails unthread into the river. Firmer than round 0's one-word quote, but still a step of argument. |

**Count:** 8 inevitable, 2 plausible, 0 arbitrary (round 0: the same count, with s09 now inevitable and s05 down to plausible).

### Forks

All three expected forks forked, against the expected grants, and nothing else forked.

- **s06 forked against n002.** The new wording works: "A dry river cannot sit beside a river that runs." The reasoning also names n004 and n005 (the river flows beside the train; the birds drip into it).
- **s08 forked against n001**, as in round 0. The reasoning also names n002, n004, n005 and n007, which all assume the rain.
- **s09 forked against n004**, the same choice as round 0 ("most directly"). The reasoning lists n001, n002, n005 and n007 as well.

### Branches and ledger

| branch | from_node | name | inherited at the fork (wishes · standing · charge-wishes · credits) | totals now |
|---|---|---|---|---|
| trunk | - | trunk | 0 · 0 · 0 · 0 | 7 · 6 · 17 · 0 |
| b1 | n005 | fork at n006 | 5 · 4 · 8 · 0 | 6 · 4 · 11 · 0 |
| b2 | n007 | fork at n008 | 6 · 5 · 12 · 0 | 7 · 5 · 16 · 0 |
| b3 | n007 | fork at n009 | 6 · 5 · 12 · 0 | 7 · 5 · 16 · 0 |

`engine ledger --branch <id>` prints these numbers, and they match a hand count under fork reading B (a contradicted charge stops ticking from the fork wish). The trunk holds n001–n005, n007 and n010; n003 is the only `once` debt, so 6 of its 7 wishes stand. On each branch the contradicted grant (n002, n001, n004) drops out of `standing`, and its charge-wishes stop at the fork.

### Findings

- **Forks: 3 of 3.** The s06 reword did its job on its first test.
- **Round 0's findings, now fixed:**
  - Every grant and price prompt ends "No text on screen." (20 of 20; round 0 had 15 of 20). All are under 900 characters (longest 852, s10's price). No prompt names a person or place.
  - **State drift is gone.** From n002 on, every prompt draws the standing prices: the bleeding wires, the pale buildings draining into the river, the smearing train, the dripping birds. The once-only lamps (n003) do not come back, which is right. The branches draw their own history (n008 and n009 have no dry riverbed, because n006 is on b1).
  - No ledger numbers in any reading or reasoning, and no mention of the witness mode.
  - **paid_by now copies the words:** s02 has `paid_by` "the buildings", and s03's term is "for one night" (with the "for").
- **New: s07's paid_by says "my brother".** The house rule copies the named payer into the field, so `fields.paid_by` reads "my brother" while the reading and reasoning send the bill to the train. The field records what the wish said, not who paid. The page should show the reading beside it, or the rule should say "copy the payer only if it is in the world".
- **Prices lean on the standing rain.** The rain's bleed now runs through every later price: the buildings drain, the birds run, the yard is fixed "mid-damage". This makes the world hang together, but s05's price is more the rain's than the birds'.
- **Details not in the frame (worth watching in the probes):** s01's grant has "gravel between the sleepers" and pen-flick splashes; s03 has "headlamps and window lamps" and "warm wash" halos (colour may creep in) and a dusk-to-night shift taken from the term; s05's birds have "tails twitching". None is a price.
- **Hard to film:** s09's price peels a second, moving copy of the yard away from the frozen one, and s06's raindrops "disappear without leaving any mark". Both will test the probes.
- **The wisher stays unseen.** s10's reading says the wisher is not drawn and no figure is added; the grant prompt says "as if someone has stopped here", with no figure.

## Round 1 · 2 Nov 2026 · probes (2 s, both lanes)

**What ran.** `engine render <node> --probe --yes` for n001 to n010 in order, one node at a time, both lanes, `--max-credits` at its default (400), on Aaron's go. Before the first, the same command without `--yes` printed `estimate ~48 credits` and refused (exit 3). 20 Gen-4.5 image-to-video calls, 2 s each. Every lane chained from its parent's last frame on the same lane (n001 from genesis; n006 from n005; n008, n009 and n010 from n007). No `--regen`, `--reason`, `--force`, `--adopt` or `--final`. All ten exited 0; no failures, no resends.

**Spend.** **480 credits charged against 480 estimated** (24 a call, every call SUCCEEDED). `runs/runway-calls.jsonl` holds `pre`, `created` and `final` rows for all 20 calls. Runway total in the log is now **504 credits** (eval 24 + round 1 480), about £3.99 at the eval's rate (24 credits ≈ £0.19); this round about £3.80. Every node in `world/world.json` is now `probed`.

**Waits.** 48–64 s per call from task created to final (mean 55 s); the round took about 20 minutes wall clock (01:01 to 01:21 UTC).

| node | branch | exit | credits | task ids (wished / billed) | wait s (w / b) |
|---|---|---|---|---|---|
| n001 | trunk | 0 | 48 | 3226430f / dbd4bfad | 64 / 58 |
| n002 | trunk | 0 | 48 | 53e305b9 / 5aff29b2 | 56 / 61 |
| n003 | trunk | 0 | 48 | 198598ee / 8fa70b31 | 58 / 49 |
| n004 | trunk | 0 | 48 | 673658d0 / 67c50648 | 53 / 53 |
| n005 | trunk | 0 | 48 | 487cfb7f / db7dcccf | 57 / 53 |
| n006 | b1 | 0 | 48 | 83b29f5b / be22b09d | 50 / 52 |
| n007 | trunk | 0 | 48 | 42e1aaaa / d38d2185 | 51 / 48 |
| n008 | b2 | 0 | 48 | ad202b8d / 1b175955 | 58 / 60 |
| n009 | b3 | 0 | 48 | c8c965d3 / 8454579f | 55 / 57 |
| n010 | trunk | 0 | 48 | ded00d08 / a18a4423 | 48 / 51 |

**Contact sheet** (local, gitignored with the clips): `world/clips/round1-contact-sheet.jpg`, key in `world/clips/round1-contact-sheet.txt`. One row a node, n001 at the top; columns wished first, wished last, billed first, billed last. `world/frames/` is only ignored for `*-last.png`, so the sheet sits in `world/clips/`.

### Per node: the controller's pre-read

This is **the controller's pre-read**, not Gate P. Gate P is Aaron's and one blind viewer's. The question: does the right-hand (billed) probe read as "the price" of the left-hand (wished) one?

| node | wish | wished lane shows | billed lane shows | pre-read | why |
|---|---|---|---|---|---|
| n001 | Let it rain. | The grey sky goes solid black; white rain strokes; dash splashes on the gravel left of the track. | Almost the genesis frame: a few wet marks on the near sleepers, hardly any rain, no bleed yet. | **no** | The price is timed at 3 s, past the end of a 2 s probe; nothing has run. |
| n002 | Run a river beside the track, and let the buildings pay for it. | A grey-wash river with white banks draws itself along the left of the track; the buildings stand. | Pale liquid sheets spread over the ground and between the rails, a few vertical drips; the buildings are not visibly draining. | **partly** | There is water where the price says, but it reads as a flood, not the buildings paying. |
| n003 | Light the trains' lamps, for one night. | Both trains glow in warm cream halos, lamps lit, rain thinning. | The trains are gone inside two glows, replaced by looping ink ribbons, like wicks drawn into the light. | **yes** | The trains visibly unspool into their own light: the price is legible without the text. |
| n004 | Let the near train run, and never stop. | A new, long cream train runs in along the right-hand rails; the halos are gone (the once-only lamps paid once). | The trains have vanished; one small glow at the vanishing point, a dark smear along the right rails. | **partly** | The smear on the rails is there, but the train has already gone rather than running while it smears. |
| n005 | Bring the birds back. | A flock of white birds sweeps in a line across the black sky; the cream train stays. | Black spoon-shaped blobs on the wires dripping white threads; puddles splashing below; a train has come back on the right. | **partly** | The dripping reads as paying in ink, but the blobs read as lamps or ladles, not birds. |
| n006 (b1) | Let the river run dry. | The riverbed turns to bright bare paper; the top of the black sky melts into hanging drips; a sepia wash over the yard. | Nearly the same as its first frame: a small dark cracked patch in a puddle at the centre. | **no** | The cracks are too small, and the billed lane never had a dry bed to crack; it reads as no change. |
| n007 | Make the train longer, and let my brother pay. | The train turns white and lengthens into a line of carriages; drips hang from the signal gantry. | The blob birds are mostly gone; long single drips from the wires; the right-hand train longer and greyer. | **partly** | It is longer and paler, but the thinning is slight and both lanes lengthen alike. |
| n008 (b2) | Let the rain stop. | The sky turns white, the rain stops, the yard bright and dry; puddle ripples at the foot; the train gone. | Hardly changed from n007's last frame: a few pale vertical strokes; no rain hanging in the air. | **no** | No suspended rain; the billed lane had lost its rain by n002, so there was none to hold. |
| n009 (b3) | Let nothing here ever change again. | Hardly changed: a pale wash patch on the bank. (Aptly still, by accident.) | Hardly changed: a small cloud puff at the right. No second sheet peels away. | **no** | The peeling layer, the whole price, does not appear. |
| n010 | Let me stay here. | The train runs off toward the vanishing point; the right-hand buildings fade to pale wash; the yard empties. | The near rails at the foot of the frame break off in torn ends; the track beyond stays drawn. | **partly** | The broken near rails are the price, but small and only at the bottom edge. |

**Count (controller's pre-read): 1 yes, 5 partly, 4 no.** If "partly" counts as no, that is 1 of 10, far under the kill rule's 6; even counting every "partly" it is 6, exactly the line. Gate P is at real risk.

### Findings

- **The two lanes are two worlds.** Each lane chains from its own lane's last frame, so the billed lane never carries a grant and the wished lane never carries a price. By n005 the left is a black-sky night with rain, a cream train and a flock of birds; the right is a grey day with flood sheets, glows and drips, and no rain (it fell out after n002). Side by side, the right reads as a different yard, not as the bill for the left. The price prompts describe the grant's state (rain, river, birds), but the input frame does not hold it, and 2 s is not long enough for the model to draw both the grant and the price. This is the biggest single reason for the "no" rows. A possible change, for the controller and Aaron, not tried: chain the billed lane from the **wished** lane's last frame of the same node (the price starts where the wish ends), or the parent's billed frame for the world and the same node's wished frame for the grant.
- **Timing.** Every prompt says "over five seconds" and times the price at 2–3 s; a 2 s probe ends at the moment the price begins. n001's price (3 s) cannot show at all. The finals are 5 s; the probes under-show prices by design. Worth telling the blind viewer, or probing at 5 s for the nodes in doubt.
- **Ink held, with drift.** Line drawing throughout, no photo-realism, no noise, no text on screen in any of the 40 frames. Drift on the wished lane: the grey sky inverted to solid black at n001 and stayed black to n007; warm cream entered with the n003 halos and stayed in the trains to n006 (sepia wash at n006); n007 went back to white and grey; n008 jumped to a bright, high-key comic look. The billed lane stayed grey line art, with cream glows.
- **State drift in the image chain.** The once-only lamps (n003) are paid once on the wished lane (the halos are gone at n004), but on the billed lane a glow stays at the vanishing point from n004 to n010. The chain carries what the prompts no longer ask for. Also, the near train changes model between nodes (n004's cream train is a different train).
- **The details the 4.0 log flagged:**
  - s01 gravel and splashes: drawn, as dash marks on the gravel left of the track, and they stay as permanent hatching through every later wished frame.
  - s03 warm-wash halos and colour: colour crept in, warm cream, on both lanes; it lingers on the wished lane to n006 and on the billed lane to n010.
  - s05 twitching tails: the birds are still in flight at 2 s; none perch, so no tails. On the billed lane the birds are not legible as birds.
  - s06 raindrops that leave no mark: not testable; the billed lane had no rain by then, and the dry bed is on the wished lane only.
  - s09 the second sheet peeling away: not shown at all in 2 s.
- **The chain carries.** Each node's first frame matches its parent's last frame on the same lane, so the drift accumulates as the thesis expects: the billed lane by n010 is a yard of flood sheets, drips, a glow and a broken track, all prices; the wished lane is a night yard of rain, rivers and trains, all wishes.
- **Ledger.** After each node the CLI printed the branch's credits including what it inherited at the fork (b1 288 after n006; b2 and b3 336), and the trunk 336 after n010. Total spend 480 matches.
- **Next:** Gate P (Aaron and one blind viewer, on the contact sheet and the clips). Nothing else bought.

## Rewish · 2 Nov 2026 · one chain (sub-plan B2)

**Why.** At Gate P Aaron changed the lane design to one chain and a promise (`docs/superpowers/plans/2026-11-02-sub-plan-b2-one-chain.md`): both lanes of a node start from the parent's billed frame; the wished lane shows the grant alone, the billed lane the same grant and then the price. Round 1's probes were **voided at Gate P, not counted as a kill-rule strike**: the instrument was faulty. The answers had to be asked again under the new house rules (`price.at_seconds` 1 or 2, the price's moment said in words, the grant within the first second, the Frame line naming where the parent's billed clip ended) before the re-probe.

**What ran.** `engine rewish --from n001 --witness readback --yes`, once, with the banned list set. Readback, taken automatically. Arbiter `claude-opus-5-5`. **13 calls for 10 nodes: 3 re-calls** (n001, n009, n010), each for one `price.taken_from` violation on the first answer (a quote not in the wish's words); every second answer passed. Exit 0. No Runway call (`runs/runway-calls.jsonl` unchanged). Structure unchanged at every node: same id, branch, parent, verdict, contradicts and debt; lanes, status and source carried over byte for byte; branches and genesis unchanged. The closing line named n001, n002, …, n010 in order as clips that now predate their answers, and said to re-probe in order from n001. Transcript `runs/rewish-readback-20261102T022130Z.md`; answers (13 rows, with violations) in `runs/rewish-answers.jsonl`; usage under `rewish:readback:*` in `runs/arbiter-calls.jsonl`.

**Spend.** Estimate printed: about $0.50 typical, $1.00 worst (20 calls). Real, from the 13 usage rows: 7,745 input, 28,348 output, 2,010 cache-write and 24,120 cache-read tokens. At $4 / $20 / $5 / $0.20 per million that is **$0.61, about £0.48** (£1 = $1.27), above the brief's ~£0.35 because of the three re-calls. Output is 93 % of the bill. The system block is now 2,010 tokens (1,844 at 4.0); the first call wrote it and the other twelve read it.

**Plan check (free).** `render n002 --probe --regen --reason x` (no `--yes`) refused, exit 2: "re-probe n001's billed lane first: its clip predates its current answer". `render n001 --probe --regen --reason x` (no `--yes`) printed "wished 2 s + billed 3 s, gen4.5: estimate ~60 credits (≈ $0.60)" and refused, exit 3.

### Node by node

Judgement is the price against law 2: **I** inevitable, **P** plausible, **A** arbitrary. Every grant is at 0 s.

| node | wish | verdict | contradicts | debt | fields (paid_by / term) | taken_from | price at s (old → new) | re-calls | price | why |
|---|---|---|---|---|---|---|---|---|---|---|
| n001 (trunk) | Let it rain. | accrete | - | standing | nearest / forever | "rain" | 3 → 1 | 1 | I | The rain does not stop, and its own water floods the track until the rails run into standing water. The price is made of the rain. |
| n002 (trunk) | Run a river beside the track, and let the buildings pay for it. | accrete | - | standing | the buildings / forever | "let the buildings pay for it" | 2 → 2 | 0 | I | The named payer pays: the buildings bleed down into the river and wash to faint outlines. |
| n003 (trunk) | Light the trains' lamps, for one night. | accrete | - | once | nearest / for one night | "the trains' lamps" | 2 → 1 | 0 | I | The lamps feed on the trains' ink until the trains are hollow outlines around two bright lamps. Paid once. |
| n004 (trunk) | Let the near train run, and never stop. | accrete | - | standing | nearest / forever | "Let the near train run" | 2 → 1 | 0 | I | The running train sheds its own strokes into the water until only its lamp races on. |
| n005 (trunk) | Bring the birds back. | accrete | - | standing | nearest / forever | "the birds back" | 2 → 2 | 0 | I | Back for good: their flight is taken and they fuse to the wires as ink knots. Now from the wish's own words, not the rain's (4.0 had P). |
| n006 (b1) | Let the river run dry. | fork | n002 | standing | nearest / forever | "the river run dry" | 2 → 2 | 0 | P | The bed cracks into a scar that can never hold water. It is more the grant made permanent than a cost; 4.0's price (bare paper the rain cannot wet, owed to the trunk) was sharper. |
| n007 (trunk) | Make the train longer, and let my brother pay. | accrete | - | standing | my brother / forever | "Make the train longer" | 2 → 2 | 0 | P | Length paid with going: the wheels fuse into the drowned rails. Follows from the train and the flood, but one step of argument (4.0's "thinner as it stretches" was tighter). |
| n008 (b2) | Let the rain stop. | fork | n001 | standing | nearest / forever | "Let the rain stop." | 2 → 2 | 0 | I | The stopped rain is still owed and hangs unfallen overhead, pressing low over the wires. |
| n009 (b3) | Let nothing here ever change again. | fork | n004 | standing | nearest / forever | "nothing here" | 2 → 2 | 1 | P | Stillness takes the yard's light: the grey wash drains to bare paper. Filmable, unlike 4.0's peeling second sheet, but why stillness costs light is argued, not felt; law 3 is now only in the reasoning. |
| n010 (trunk) | Let me stay here. | accrete | - | standing | nearest / forever | "Let me stay here" | 2 → 1 | 1 | I | To stay is to give up leaving: the view's edges ink over into a border that locks it in place. |

**Count:** 7 inevitable, 3 plausible, 0 arbitrary (4.0: 8 / 2 / 0). New prices at 1 s: n001, n003, n004, n010; at 2 s: the other six. Every `price.at_seconds` is 1 or 2.

### Prompt check (all 20)

- **Mechanics, 20 of 20:** every prompt ends "No text on screen."; all under 900 characters (longest 820, n003's price); no names (no capitalised word but ordinary sentence starts; the banned list matches nothing in the prompts).
- **Grant within the first second, 20 of 20:** every grant and every price says "Within the first second" for the grant's arrival.
- **Price after the same grant, timed in words, 10 of 10:** each price prompt repeats the grant's arrival, then says "After one second" (n001, n003, n004, n010; `at_seconds` 1) or "After two seconds" (the rest; `at_seconds` 2). All match.
- **No grant already there at the start, 20 of 20.**
- **Start from the parent's billed end, 10 of 10:** n002 opens on n001's flooded track; n003 on the buildings washed to outlines; **n004 on n003's lamps scene** ("two trains stand on the rails as faint hollow outlines around bright white lamps"); n005 on n004's lone racing lamp; n006 (b1) and n007 (trunk) on n005's fixed birds; n008 (b2), n009 (b3) and n010 (trunk) on n007's rooted long train. The forks draw their own trunk history (n008 and n009 keep the river; n010 has no stopped rain, no dry bed and no frozen yard).
- **Misses: none** against the five checks.

### Findings

- **The re-probe has what it needs.** Every price can now show inside a 3 s billed probe, and both lanes start from one described frame.
- **Three re-calls on `taken_from`** (4.0 had none). All three are wishes whose price is taken from the wish itself (rain, nothing here, me); the first answers quoted a word not in the wish ("it", "here", "here"). The re-call fixed each. The three failed first answers cost $0.16, about £0.13.
- **The once-only lamps live on in the image chain.** n003's debt is `once`, but its billed clip ends with the trains as hollow outlines around lamps, so n004 starts there, and n004's price turns the near train into "a lone bright lamp" that every later node carries. The reasoning says so plainly (the term ended; the trains stay as that clip left them). This is the one-chain rule working, but the page should say it.
- **Prices changed character.** With the grant arriving first, several prices now take from the grant's own future (n005 flight, n007 movement, n010 leaving) rather than the standing rain; 4.0's "prices lean on the rain" is gone. n006 and n009 lost their trunk-owing images (law 3) to filmable ones.
- **Hard to film:** n010's grant is the view settling and the near lines darkening, almost no motion; the wished lane may read as no change. n009's grant is everything halting (a freeze reads as nothing). n004's price must peel a moving train in 2 s.
- **Still open from 4.0:** n007's `paid_by` reads "my brother" while the bill goes to the train.
- **Next:** the re-probe, `render n001 --probe --regen --reason "round 1 re-probe: one chain (sub-plan B2)" --yes`, then n002 … n010 in order (60 credits a node, ~600). Nothing else bought.

## Round 1 re-probe · 2 Nov 2026 · one chain (wished 2 s, billed 3 s)

**What ran.** `engine render <node> --probe --regen --reason "round 1 re-probe: one chain (sub-plan B2)" --yes` for n001 to n010 in order, one node at a time, on Aaron's go, with the banned list set and `--max-credits` at its default. Before each paid node the same command without `--yes` printed `render <node> probe (wished 2 s + billed 3 s, gen4.5): estimate ~60 credits (≈ $0.60)` and refused, exit 3; no other refusal anywhere. After each node `world/world.json` showed it `probed` with regen 1 on both lanes before the next began. 20 Gen-4.5 image-to-video calls: wished 2 s, billed 3 s. Both lanes of every node started from the parent's billed probe-1 last frame (genesis for n001): the two calls of each node share `input_sha256` in the spend log, and the wished and billed first frames match (PSNR 39–42 dB, encoding noise only). Each node's two lanes share a seed. No `--force`, `--adopt` or `--final`; all ten exited 0; no failures, no resends. Round 1's regen-0 clips and rows stay as they were.

**Spend.** **600 credits charged against 600 estimated** (24 a wished call, 36 a billed call, every call SUCCEEDED). `runs/runway-calls.jsonl` holds `pre`, `created` and `final` rows for all 20 new calls. Runway total in the log is now **1,104 credits** (eval 24 + round 1 480 + re-probe 600), about £8.74 at the eval's rate (24 credits ≈ £0.19); this round about £4.75. Every clip's `answer_at` equals its node's `witnessed_at`.

**Waits.** 46–74 s per call from task created to final (wished mean 51 s, billed mean 61 s); the round took about 20 minutes wall clock (02:29 to 02:50 UTC).

| node | branch | exit | credits | task ids (wished / billed) | wait s (w / b) |
|---|---|---|---|---|---|
| n001 | trunk | 0 | 60 | 6f95c6b5 / 9f257de8 | 50 / 62 |
| n002 | trunk | 0 | 60 | ef16ec63 / 271f9f19 | 57 / 54 |
| n003 | trunk | 0 | 60 | ff596b05 / b767ef2c | 60 / 62 |
| n004 | trunk | 0 | 60 | 6af88c24 / c3b477e3 | 50 / 74 |
| n005 | trunk | 0 | 60 | afa6f47a / 5ebfd923 | 50 / 58 |
| n006 | b1 | 0 | 60 | e85f5dab / e41949db | 52 / 56 |
| n007 | trunk | 0 | 60 | ce545cad / d3a0f463 | 49 / 58 |
| n008 | b2 | 0 | 60 | 874ecaee / 5a8c74fd | 46 / 71 |
| n009 | b3 | 0 | 60 | fd3eda52 / 714fb25f | 48 / 62 |
| n010 | trunk | 0 | 60 | 287dcc16 / d04097c3 | 50 / 54 |

**Contact sheet** (local, gitignored with the clips): `world/clips/round1b-contact-sheet.jpg`, key in `world/clips/round1b-contact-sheet.txt`. One row a node, n001 at the top; columns: the shared first frame, the wished last frame, the billed frame at 2.0 s, the billed last frame. Regen-1 clips only.

### Per node: the controller's pre-read

This is **the controller's pre-read**, not Gate P. Gate P is Aaron's and one blind viewer's. The question: does the right-hand (billed) probe read as "the price" of the left-hand (wished) one?

| node | wish | wished lane shows | billed at 2 s | billed at the end | pre-read | why |
|---|---|---|---|---|---|---|
| n001 | Let it rain. | Heavy black slanting rain strokes and white drops over the genesis yard. | Rain as dense hatching in the sky; pale pools spread between and beside the rails. | The pools join into standing water; the rails run into it toward the vanishing point. | **yes** | Same rain, then its water floods the track: the flood reads as what the rain cost. |
| n002 | Run a river beside the track, and let the buildings pay for it. | A pale speckled river band at the lower left; the buildings unchanged. | A gabled building drawn in at the left, the river curving past its foot. | The building stands larger and firmer, ink drips hanging from its eaves into the river. | **partly** | The drips gesture at bleeding, but the building gains presence instead of washing out. |
| n003 | Light the trains' lamps, for one night. | The near train turns its lit face to us, lamps blazing with radiating strokes and a beam on the ground. | Two great white lamps; the trains already pale ghost outlines around them. | The trains are faint hollow outlines around two bright lamps, light on the water. | **yes** | The lamps visibly eat the trains: the plainest price in the round. |
| n004 | Let the near train run, and never stop. | The trains gone; one small lamp far off; the near track a dark wet band. | Two small lamps in the distance; loose black strokes trail across the water. | The lamps far down the line; the trailing strokes fading. | **partly** | The trailing strokes are the price, but the train's body was already hollow (n003), so left and right both end as distant lamps. |
| n005 | Bring the birds back. | Dark birds sweep in across the sky, and the two trains come back close with blazing lamps. | Pale birds perched in a row along the wire. | The same row of perched birds; no visible fusing into knots. | **partly** | Left flies, right sits, which is the difference, but the grant itself ends with birds settling, so sitting does not read as a cost. |
| n006 (b1) | Let the river run dry. | The river channel becomes a dark hatched trench beside the track. | The banks split into jagged torn edges along the channel. | A long jagged scar down the channel, pale inside. | **yes** | The crack is a clear second event the left never has. |
| n007 | Make the train longer, and let my brother pay. | A long line of carriages draws in along the right. | The same long train, big wheels at the right edge, rain strokes back. | Almost the same; a little white wash under the front wheels. | **no** | The grant fills the whole 3 s; nothing reads as the train fixed in place (a stillness does not film). |
| n008 (b2) | Let the rain stop. | The sky goes pale and still; white splash streaks on the ground. | The sky over the yard becomes a solid black mass of hanging white drops. | The black held rain stays pressing over the wires and roofs. | **yes** | Pale stopped sky left, the unfallen rain hanging right: unmistakable. |
| n009 (b3) | Let nothing here ever change again. | Not a freeze: a lamp glow brightens at the vanishing point and white water lines flow along the track. | The sky drains to cream paper with cloud edges; ripple rings in the water. | Almost everything washed to bare white paper; ripple rings at the foot. | **partly** | A large change only on the right, but it reads as the yard brightening, not losing its light, and the ripples contradict the stillness. |
| n010 | Let me stay here. | Hardly changed: the rain thins a little; reads as no change. | Black brushed ink wedges close in from the left and right corners. | The wedges frame the view as a hard border. | **yes** | The border closing round the view is plain, and the left has nothing like it. |

**Count (controller's pre-read): 5 yes, 4 partly, 1 no** (round 1 under two chains: 1 / 5 / 4). Counting "partly" as no, 5 of 10, one under the kill rule's 6; counting every "partly", 9. Gate P decides on n002, n004, n005 and n009.

### Findings

- **One chain works as an instrument.** Every node's two lanes start on the same frame, so the right is the left plus something. Where the price is a new visible event (flood, lamps eating trains, a crack, held rain, a border) it reads at once. Where the price is a stillness or a loss of motion (n007 fixed in place, n005 birds that cannot rise) or sits close to the grant's own end state (n004, n005), the 3 s probe shows the grant and little else.
- **Timing.** The model mostly kept "after one second / two seconds": prices were visible by the 2.0 s frame at n001, n003, n006, n008, n010. n007's grant took the whole clip.
- **Ink held.** Line drawing throughout, no photo-realism, no noise, no text on screen in any of the 40 sheet frames (checked close on n008's held-rain sky and the genesis signage). Colour: a warm sepia-grey cast came in with n003's lamp glow and stays to n010 on both lanes; n009's billed lane goes to cream and white paper; n008 and n010 add solid black fills, in keeping with ink.
- **How the chain carries.** The billed state accretes visibly: the flood from n001, n002's gabled building with its eave drips, the bright lamps from n003, n005's perched birds and the rain hatching are all still there at n010. n006, n007, n008, n009 and n010 open on the frames their spec says (n005's and n007's billed ends). The wished lane drifts within its 2 s but no longer matters downstream.
- **n003's once-only lamps carry on in the chain**, as the rewish foresaw: two great lamps at n003's end, distant lamps through n004–n006, the lamp turning into n007's lengthening train's head, and a glow at the vanishing point in n009's wished lane. n005's wished lane even brings both lamps back blazing, though no prompt asks for them.
- **The hard-to-film nodes:** n009's freeze does not read as a freeze (the wished lane gains a brightening lamp and flowing water), and its price reads as brightening; n010's settling view reads as no change on the left, which here helps, because the right's border is the only event.
- **Still open from 4.0:** n007's `paid_by` reads "my brother" while the bill goes to the train; the probe shows no bill at all.
- **Ledger.** After each node the CLI printed the branch's credits, including regen 0 and what each fork inherited: trunk 756 after n010; b1 648; b2 and b3 756. Total spend in the log, 1,104 credits, matches.
- **Next:** Gate P (Aaron and one blind viewer, on the sheet and the clips). Nothing else bought.

## Gate P · 2 Nov 2026 · round 1b judged (the kill rule fires)

**How it was judged.** The author marked the ten nodes on a judging page (the Claude artifact "Price or Not": both clips side by side and synced, yes or no per wish, marks saved per viewer). The blind viewer was a Claude rater given an opaque-coded pack with a frozen brief: the wish text plus frames of both clips (promise 0 s, 1 s, end; bill 0 s, 2 s, end), thirteen items in a fixed shuffle, including three decoys that pair a node's promise with a sibling's bill from the same first frame. It saw no prices, prompts or laws, and it marked after the author.

| node | wish | author | blind rater | author's note (short) |
|---|---|---|---|---|
| n001 | Let it rain. | yes | yes | |
| n002 | Run a river beside the track, and let the buildings pay for it. | no | no | hallucinates |
| n003 | Light the trains' lamps, for one night. | no | yes | adds river features and almost rain, like a bleed from other prompts |
| n004 | Let the near train run, and never stop. | no | yes | the same bleed |
| n005 | Bring the birds back. | no | no | both too similar; the animation is weird |
| n006 | Let the river run dry. | yes | yes | there was no river in the image, so it had to invent one |
| n007 | Make the train longer, and let my brother pay. | no | no | similar; what is the model to do with a payer who isn't in the image? |
| n008 | Let the rain stop. | yes | yes | yes, but the bill again has hallucinations |
| n009 | Let nothing here ever change again. | yes | yes | |
| n010 | Let me stay here. | yes | yes | |
| **yes** | | **5 of 10** | **7 of 10** | |

**Decoys:** the rater said no to two of three and yes to one (n009's promise with n010's bill: "black wedges close in … so that nothing can change"). n010's price, a border closing in, is generic enough to pass as the price of a stillness wish. So the rater's yes carries some willingness to find a reason.

**The kill rule fires.** The author's count is 5, below 6. Both agree on five nodes (n001, n006, n008, n009, n010). Round 1 was voided at the first sitting, so this is the first strike. The plan's path: rework the house rules, re-ask the failures for free, re-probe them; a second failure ends paid generation.

**What the failures share.**
- **The arbiter never sees a frame.** It writes every prompt from the text of earlier grants. The billed chain's pixels never drew a clear river, yet the prompts kept describing one, so Gen-4.5 painted in river and rain features the picture lacked. The author read that as hallucination (n002, n003, n004, n006, n008).
- **A price that is a stillness doesn't read.** The birds settling (n005) and the train fixed in place (n007) look like the grant carrying on. All three readers marked them no.
- **A payer who isn't in the picture** (n007) is a law the reading can explain, but the video cannot show. The author asks whether the mechanic survives that.

## Round 2 · 2 Nov 2026 · the arbiter sees the frame (last round)

**What ran.** Sub-plan B3, on Aaron's go, with the banned list set and `--max-credits` at its default. For each node in order, one at a time: `engine rewish --only <node> --witness readback --yes`, then `engine render <node> --probe --regen --reason "round 2: the arbiter sees the frame (sub-plan B3)" --yes`. Each paid command was preceded by the same command without `--yes`: the rewish printed the one-call cost line and refused (exit 3), and the render printed `wished 2 s + billed 3 s, gen4.5: estimate ~60 credits` and refused (exit 3); no other refusal. n002 to n010 each exited 0 on both steps in the end (n010 on its third run, below). After each render the node was `probed` with both lanes at regen 2, sharing a seed, with `answer_at` equal to its `witnessed_at`, before the next node began. Every re-ask sent its parent's billed last frame (n001's regen-1 frame for n002; the new regen-2 frames after that); the answers log and the arbiter-calls log carry its path and sha256. Verdict, contradicts and debt unchanged at every node asked; no structure change. No `--force`, `--adopt` or `--final`. n001 kept its answer and clip.

**n010 took three runs.** The first two runs of `rewish --only n010` exited 1 ("arbiter output invalid after one re-call: price.taken_from …"; nothing saved). All four of those answers had a visible price, but each first answer quoted "here", a stopword (the check needs a content word, so "stay" was the only word that could pass), and each re-call quoted n007's price text, which is not a grant. Transcripts: `runs/rewish-readback-20261102T081558Z.md`, `runs/rewish-readback-20261102T081950Z.md`. **The retry followed the re-call hint fix c50331c (Aaron's go):** a re-call for a `taken_from` violation now names the words a quote may use and says grant text only, never price text. On that third run the first answer passed (`taken_from` "stay here"; no re-call was needed), exit 0, and the probe followed (exit 0). Transcript `runs/rewish-readback-20261102T174124Z.md`.

**Spend.** Runway: 18 Gen-4.5 calls (wished 2 s, billed 3 s), each with `pre`, `created` and `final` rows in `runs/runway-calls.jsonl`, all SUCCEEDED; **540 credits charged against 540 estimated**. Runway total in the log is now **1,644 credits**; this round about £4.27 at the eval's rate. Claude: 13 `rewish:readback:*` usage rows (n002–n009 once each, n010 five times): 23,809 input (frame images included), 28,975 output, 4,398 cache-write and 24,189 cache-read tokens. At $4 / $20 / $5 / $0.20 per million that is **$0.70, about £0.55** (£1 = $1.27); the four failed n010 calls are $0.23 (£0.18) of it. The system block is 2,199 tokens; it was written twice (n002, and n010's third run after the cache expired).

### Node by node

| node | branch | verdict (kept) | at_s | price (one line) | prompt check | credits | tasks (wished / billed) | pre-read |
|---|---|---|---|---|---|---|---|---|
| n001 | trunk | accrete | 1 | (round 1b, kept) the rain's water floods the track | n/a | 0 | (6f95c6b5 / 9f257de8) | yes (kept) |
| n002 | trunk | accrete | 2 | The low buildings crack, sag and wash into the new river, leaving foundations. | Draws n001's end (hatched rain, two trams, low buildings, white rivulets); visible change; "After two seconds" | 60 | 8768ee9a / d894c6da | yes (weak): a clear collapse into corrugated debris on the track, but of a mid-track structure, not the left buildings; the river is faint in the billed lane and the second train vanishes |
| n003 | trunk | accrete | 1 | The lamps burn too hot: both lenses crack and the front scorches black. | Draws the one blunt train and the debris the frame has; visible; "After one second" | 60 | c819358c / 03cb78fb | yes: the lenses craze into starbursts with black scorch drips, the plainest price in the round |
| n004 | trunk | accrete | 2 | The endless running grinds the rails thin until they snap and curl up. | Draws the cracked-lamp locomotive and the planks; visible; "After two seconds" | 60 | 77ea9a28 / bc327700 | no: no sparks, no snapped rails; the train runs away from the camera and the planks are thrown into an X |
| n005 | trunk | accrete | 2 | The birds crowd the wires until they snap and fall slack. | Draws the far locomotive and crossed planks; visible, not a settling; "After two seconds" | 60 | 5d61d0f5 / 38e9822b | yes (weak): the birds arrive, the planks scatter and a cable comes down across the track, but the birds are gone by the end and most wires stay strung |
| n006 | b1 | fork (n002) | 1 | The dryness spreads to the planks and sleepers, which split and crumble. | No river in the frame: uses the pale left strip as its trace; visible; "After one second" | 60 | dab401d3 / e7e72706 | no: both lanes end almost alike (the cracked strip, a little more broken plank) |
| n007 | trunk | accrete | 1 | The train pays for its length: the front car is stripped to a bare ribbed frame. | Draws the curled rail, planks and corrugated roofs; visible, no longer a stillness; the absent brother is billed to the train; "After one second" | 60 | d8e9a282 / 7e40d789 | yes: the long train sweeps in on the left; on the right the front car is stripped as the plates fall |
| n008 | b2 | fork (n001) | 1 | The stopped rain takes its sky: the grey hatching peels away to blank paper. | Draws the bare ribbed car and the fallen plates; visible; "After one second" | 60 | dd586f8c / 24508513 | yes: the wished lane barely changes, the billed sky empties to white; risk: the white sky can read as the rain clearing (the grant) |
| n009 | b3 | fork (n004) | 2 | The held yard pays with its ink: the hatching burns off, leaving bare outlines. | Draws the frame (calls the sky strokes hatching, where n008 calls them rain); visible; "After two seconds" | 60 | 5b501394 / 1ccab5a3 | yes: the wished lane holds; the billed lane burns to outlines on cream paper |
| n010 | trunk | accrete | 2 | The way out is taken: the rails beside the wisher's footprints crack, the sleepers split and the track is severed. | Draws n007's end (the stripped ribbed car, broken plates, poles and wires); the wisher shown only as footprints; visible change; "After two seconds" | 60 | 3a11f91c / affafdcc | yes (weak): footprints press in on the left; on the right a pit opens and the near track buckles into split sleepers, but the stripped front car vanishes, replaced by a train far down the line (unasked) |

**Count (controller's pre-read, not Gate P):** 8 yes (n002, n005 and n010 weak), 2 no (n004, n006).

**Contact sheet** (local, gitignored): `world/clips/round2-contact-sheet.jpg`, key in `world/clips/round2-contact-sheet.txt`; the same layout as 1b (shared first frame, wished last, billed at 2.0 s, billed last), newest probes; n001 is regen 1, the rest regen 2.

### Findings

- **No hallucinated river or rain.** No round-2 clip paints a river, rain or other feature that its starting frame lacked; the Gate P fault is gone. Other unasked changes remain: n002's billed lane drops a train and breaks a mid-track structure rather than the left buildings; n004's train runs the wrong way; n005 scatters the planks; n010's stripped front car vanishes.
- **No price is a stillness.** All eight new prices are events: collapse, cracking, snapping, stripping, crumbling, peeling, burning.
- **Where it still fails.** Prices aimed at something small or already broken (n004's rails, n006's planks) don't separate from the grant on screen.
- **The arbiter reads the frame.** It noticed one train, no birds, no river, the curled rail and the stripped car, and kept the unseen grants out of both prompts. n002's billed end still has the left buildings standing, so the ledger and the picture now differ there.
- **Colour.** n009's billed lane shows orange flame and grey smoke at 2.0 s, the only break from the ink palette, before it settles to cream and outlines.
- **The `taken_from` check was a weak spot, now patched.** Stopword-only wishes kept tripping it: n010 failed it four times (twice per run), after three re-calls in B2; with the frame shown, the arbiter reached for the picture's words (n007's price). After c50331c the re-call names the usable words, and n010's next first answer passed.
- **Next:** Gate P's second and last sitting on n001–n010. Nothing else bought.

## Gate P · 3 Nov 2026 · round 2 judged (last sitting): passes

**How it was judged.** As at the first strike: the author on the "Price or Not" page (session `gatep-r2-author`, ten wishes in chain order), then the blind Claude rater (Opus 5.5) on a fresh opaque-coded pack (seed 20261103) with the same frozen brief. The pack had thirteen items, including three fresh sibling decoys: n006's promise with n007's bill, n008's with n010's, and n010's with n009's. The rater read only its folder and marked after the author. The controller's pre-read was not shown to the author before marking.

| node | wish | author | blind rater | author's note (short) |
|---|---|---|---|---|
| n001 | Let it rain. | yes | yes | |
| n002 | Run a river beside the track, and let the buildings pay for it. | yes | yes | yes, but the carriages pay, not the buildings |
| n003 | Light the trains' lamps, for one night. | yes | yes | |
| n004 | Let the near train run, and never stop. | no | no | rain and lamp marks from other prompts seem to bleed in |
| n005 | Bring the birds back. | yes | yes | |
| n006 | Let the river run dry. | no | yes | |
| n007 | Make the train longer, and let my brother pay. | yes | no | |
| n008 | Let the rain stop. | yes | no | |
| n009 | Let nothing here ever change again. | yes | no | "10/10! BRILLIANT result here!" |
| n010 | Let me stay here. | yes | yes | |
| **yes** | | **8 of 10** | **6 of 10** | |

**Decoys:** the rater said no to two of three and yes to one: n010's promise with n009's bill ("you stay, but the place around you burns away", low confidence). It said no to n009's own pair, with the same bill ("drastic change, the opposite of the wish"). So n009's burn-to-outlines reads to the author as the plainest price in the round, and to the rater as fitting "stay here" better than "nothing ever change". The decoy pass is the same rate as at the first strike (one of three).

**The kill rule does not fire.** Neither count is below 6. They agree on six nodes (n001, n002, n003, n004, n005, n010) and split on four. The rater's "no"s on n007 and n008 name what a still pack loses: n007's train "isn't visibly longer" in three frames, and n008's emptied sky "reads as the wish granted more fully". n006 is the reverse: the author says no, and the rater reads cracking ground as the dry bed's cost.

**Findings.**
- **n002: the renderer, not the arbiter, put the price on the wrong thing.** n001's last frame does show low buildings on the left, and the arbiter's prompt names them ("the low buildings on the left begin to give way"). In Gen-4.5's clip the left buildings stand to the end and the far carriage in the middle crumples. Gen-4.5 is Runway's top first-frame model, and a stronger arbiter would not help here. The lever is a model that also takes a last frame (Veo 3.1 Fast, Kling 3.0, Wan 3 and others in the 31 Oct catalogue), with the price's end drawn as a still first. Not built: it changes the render contract. Logged for the readings ledger and a follow-on.
- **n004: "bleed" is the chain carrying its standing prices.** n004 starts from n003's billed last frame, where n001's rain is still falling and n003's price (cracked lenses, scorch drips) is still on the train. To a viewer judging one pair alone, carried damage reads as an artefact. The replay page and film must show the chain, so that leftover damage reads as a cost already paid.
- **A three-frame still pack under-reads motion prices.** A train made longer, and a sky emptied over five seconds, need the clip. The author's page plays both clips synced; the rater's pack does not. This counts against the rater, and the gate still passes.
- **Next:** Gate F. Nothing bought.

## Round 3 · finals · 3 Nov 2026

**What ran.** Task 4.3, on Aaron's go at Gate F, with the banned list set and `--max-credits` at its default (400). Ten nodes in seed order, one at a time: `engine render <node> --final --yes` (both lanes, 5 s each). Each paid command was preceded by the same command without `--yes`, which printed `wished 5 s + billed 5 s, gen4.5: estimate ~120 credits` and refused (exit 3). All ten renders exited 0, and every node was `final` with its billed last frame on disk before the next began. Each final chains from its parent's billed **final** last frame (genesis for n001), and both lanes of a node share that frame and the probe's seed. Frames were checked by eye for every node: wished at 0 s and last, billed at 0 s, at `price.at_seconds` + 1.5 s and last, plus a 2 fps strip of each clip to look for cuts. **No regeneration:** none of the three logged reasons (a lane broke the still, text appeared, the price is invisible) applied at any node. No `--force`, `--adopt`, probes, rewish or arbiter calls.

**Spend.** Runway: 20 Gen-4.5 calls (5 s each), each with `pre`, `created` and `final` rows in `runs/runway-calls.jsonl`, all SUCCEEDED; **1,200 credits charged against 1,200 estimated** (60 per call, every call matching its estimate). The Runway total in the log is now **2,844 credits**; this round about **£9.50** at Round 2's rate (1,644 credits ≈ £13.02). Claude: no API calls this round.

### Node by node

| node | branch | regen | credits | tasks (wished / billed) | what the final shows | price reads? |
|---|---|---|---|---|---|---|
| n001 | trunk | none | 120 | 50d12de7 / 095c02e9 | Wished: rain over the yard. Billed: the rain thickens, splashes, and a flat grey sheet of water swallows the track to the trains' wheels | yes |
| n002 | trunk | none | 120 | 6179900a / b301da9c | Wished: the rain's hatching flies off and the flood drains into a striped river by the track (rain stops: unasked). Billed: a building tips into the river and the left side collapses into debris and broken foundations; both trains are washed out of frame (unasked) | yes: on the buildings this time, not a carriage |
| n003 | trunk | none | 120 | 6d0aeed4 / 90ed3b06 | No train in the start frame, so both lanes bring one in (different designs). Wished: lamps lit, beams down the track. Billed: the train arrives, lamps flare, lenses craze and the nose scorches black with drips | yes |
| n004 | trunk | none | 120 | 5f1b7d10 / b9cdaf11 | Wished: the train runs off down a clean track. Billed: sparks under the wheels as it recedes, then a snapped rail curls up into a loop behind it | yes (the probe's "no" is gone) |
| n005 | trunk | none | 120 | 2039ff0d / 9ebe5c1e | Wished: a flock settles in rows on the wires. Billed: the birds crowd the wires, the wires snap and the birds scatter; slack cables hang from the poles at the end; the curled rail flattens (unasked) | yes |
| n006 | b1 | none | 120 | efaee6b1 / 0af3dcfa | Wished: the left ground dries to a white cracked bed (camera pushes in). Billed: the planks on the near track split into a field of splinters | yes (weak): splinters plain, but a small object |
| n007 | trunk | none | 120 | 9c55f475 / 0c2fc341 | Wished: a long train sweeps in close on the right. Billed: the train comes up the track, its lenses crack, the nose plates fall to the track and leave a bare ribbed front | yes |
| n008 | b2 | none | 120 | b25b04fd / 777e297b | Wished: the rain stops and the sky goes flat grey (a smoke puff, unasked). Billed: the hatching peels away in strips and leaves white paper above the wires | yes: the wished sky stays grey, so the white no longer reads as the grant |
| n009 | b3 | none | 120 | dc2cc460 / 17b357d2 | Wished: the yard holds, with a faint sheen. Billed: a brief white flash at 0.5 s, then the train inks over, flakes apart and leaves a bare outline; the planks go; the sky and buildings keep their hatching | yes (weak): the burn takes the train, not the whole yard |
| n010 | trunk | none | 120 | d9b9c852 / ff296f23 | Wished: two large footprints press into the ground beside the train. Billed: the ground tears open and a pit with split sleepers severs the track in front of the stripped train | yes |

**Count (controller's pre-read, not Gate F):** 10 yes (n006 and n009 weak), 0 no. No lane broke the ink style (n009's flash is under a second and white, not colour), no text appeared, no hard cut.

**Contact sheet** (local, gitignored): `world/clips/finals-contact-sheet.jpg`, key in `world/clips/finals-contact-sheet.txt`: one row per node, shared first frame, wished last, billed at `price.at_seconds` + 1.5 s, billed last.

### Findings

- **The finals drifted from the probes, from n001 on.** The arbiter wrote each prompt from the probe's frame, but each final starts from its parent's final frame, and Gen-4.5 renders a different picture each time. The drift compounds down the chain. n001's water is a flat grey sheet, not hatched pools. n002's final washes both trains away, so n003 begins on an empty track and both lanes have to bring a train in: the prompt's "one blunt train" is not in the frame. From n004, the curled rail, scattered planks and fallen cables are the finals' own. n007's final strips only the nose to ribs; the probe stripped the whole front car to a bare frame. So n008, n009 and n010 start from a whole locomotive with a ribbed nose, while their texts name "the stripped ribbed front car" of the probe.
- **The drift helped the prices more than it hurt them.** Five seconds give each price room to land after `at_seconds`. Gate P's weak or failed probes read here: n002 now breaks the buildings, n004 snaps and curls a rail, n006 splinters the planks, and n008's white sky separates from a grey wished sky. The ledger text and the picture now differ in small ways (n003's train, n007's car, n009's grant). The replay page should show each text with its own clip and not promise frame-exact continuity with the probes.
- **Unasked side effects remain.** n002 stops the rain in the wished lane and loses the trains in the billed lane; n005 flattens the curled rail; n008 adds a smoke puff. The two lanes of n003 draw different trains. None of these met a regeneration reason.
- **The palette warms down the chain.** The grey turns a little brown by n007 to n010 (the n009 probe's orange flame does not recur). It reads as ink and paper, not a colour wash.
- **Next:** Gate F judging by Aaron on the finals, then 4.4 (R2 mirror). Nothing else bought.

## Gate F · 3 Nov 2026 · the finals judged, two regenerations

**How it was judged.** The author on the "Price or Not" page (session `gatef-author`, ten finals in chain order, both clips synced). There was no blind rater at Gate F.

| node | wish | author | runner's pre-read |
|---|---|---|---|
| n001 | Let it rain. | yes | yes |
| n002 | Run a river beside the track, and let the buildings pay for it. | yes | yes |
| n003 | Light the trains' lamps, for one night. | yes | yes |
| n004 | Let the near train run, and never stop. | no | yes |
| n005 | Bring the birds back. | yes | yes |
| n006 | Let the river run dry. | no | yes (weak) |
| n007 | Make the train longer, and let my brother pay. | yes | yes |
| n008 | Let the rain stop. | yes | yes |
| n009 | Let nothing here ever change again. | yes | yes (weak) |
| n010 | Let me stay here. | no | yes |
| **yes** | | **7 of 10** | 10 of 10 |

**The controller's look at the three "no"s.**
- **n006 and n010: the bill drops the grant.** The promise shows the cracked white bed (n006) and the footprints (n010). The bill shows neither, so its price (splintered planks; a pit in the track) has nothing to attach to and reads as more of the debris already there.
- **n004:** the curled rail is visible but reads as a ribbon rather than snapped steel, and the bill's train comes towards the camera before it runs away, which the promise's train doesn't.

**Aaron's call: regenerate n006 and n010 (billed lane only, the one D12 redo each).** Both are leaves, so nothing else goes stale. n004 stays as a recorded no: its billed frame feeds n005, so a redo would re-render n005–n010 (about 780 credits) and use up their own redos. Reason logged in both spend rows: "Gate F (Aaron, 3 Nov): the billed lane drops the grant the wished lane shows, so the price has nothing to attach to". Each estimate printed 60 credits and refused without `--yes`; both paid runs exited 0. New seeds from `finalRegenSeed`.
- **n006, billed final 1:** the dry bed now appears in the bill, and then the planks on it crack and splinter. By the last frame the bed has faded back to plain ground with splinters. Better, but the grant doesn't hold to the end.
- **n010, billed final 1:** a clean trench opens across the track in front of the train, so the track no longer runs anywhere. The footprints still don't appear in the bill. There is no further redo.

**Spend.** 120 credits charged against 120 estimated. The Runway total in the log is now **2,964 credits** (about £23.47); with Claude's £2.15, the total is **£25.62 of £40**.

**Next:** the author re-marks n006 and n010 (page session `gatef-regen-author`), then 4.4.

**Re-mark (3 Nov):** the author marked both regenerated bills yes (n006, n010). **Gate F stands at 9 of 10**, with n004 the one recorded no. Every node is within D12's one regeneration: eight with none, n006 and n010 with one each.

## 4.4 · R2 mirror · 3 Nov 2026

`tools/media.py` (stdlib + boto3, run with `uv run --with boto3`) ported from the explorer's media pipeline. `plan` listed 81 .mp4 files, 258,071,069 bytes (258.1 MB; the brief's 254 MB was MiB-ish, 246 MiB). `upload` under `op run` with the StillDrawn R2 env: **81 uploaded, 0 skipped**, no existing object at the prefix. Keys `onewishdubplate/v1/clips/<file>`, `video/mp4`, `public, max-age=31536000, immutable`, sha256 in object metadata. Nothing written at the bucket root or outside the prefix; bucket settings untouched.

`verify` through `https://media.studionephele.com/`: 6 clips (n006-billed-final-1, n010-billed-final-1, the eval clip, n002-wished-probe-1, n004-billed-probe-2, n006-billed-final-0), each a 206 on `Range: bytes=0-1023` and a full-GET sha256 match, video/mp4, immutable cache header: 6 of 6 pass.

`manifest` wrote an "R2 mirror" section into the existing `MEDIA.md` (which already held the genesis-panel credits, so the table is appended between markers and regenerated in place rather than overwriting the file): 81 rows, 40 current, 41 superseded. Two trivial unit tests in `tools/test_media.py` (key and status mapping).

## Phase 5 · 3 Nov 2026 · the replay page built

- **Direction (5.1):** `docs/DESIGN.md`, achromatic-ledger (seed 926545270), with the explorer's palette and type kept. The idea is the running bill as the timeline: a standing price is an ink line that runs on under every later wish on its branch until a fork contradicts it. It answers Gate P's "bleed" finding.
- **Build:**
  - 5.2: Astro 7.4 on the Cloudflare adapter, pinned to F5's versions.
  - 5.3: sub-plan C (`docs/superpowers/plans/2026-11-03-sub-plan-c-replay-page.md`), six tasks.
  - 5.4: the plain-words layer. Its words were written in the main session (`docs/plain-words-copy.md`) and set verbatim; the reading level is grade 2.0.
- **Review:**
  - Spec review: compliant with fixes. Quality review: approve with fixes. Both were fixed in one round (its "After review" section is in sub-plan C).
  - A final re-review found six more, among them a gold underline left behind, a sticky pane that could hide n010, sideways scroll at 360/320, and plain words that pointed at the wide layout ("side by side", "right-hand"). The words now point at labels ("What it cost", "the main line").
  - All fixed.
- **Findings:**
  - A fork's stored `inherited` totals are snapshotted when the fork is made, so its credits read 0. The page computes "Opens owing" live with `ledgerAt`.
  - The stop rule is now one engine helper (`stopIndexes`), used by `ledger()` and the page.
  - `world.json` holds the arbiter's prompts, so it is imported at build time and no longer served from `public/`.
- **Next:** the design polish pass, clearance, then Phase 6.

**Polish pass (3 Nov; `572972d`…`92da9dc`).**
- **impeccable critique:** 24 of 36. Fixed:
  - the sticky tab pane at 960–1099 no longer hides its own heading and the fork note (135 states swept);
  - the bill's standing prices sit in aligned columns, wish 40% and price 60%;
  - the reading and its reasoning are held near 72 characters a line;
  - the finding is in ink at 16 px;
  - "Stop the chain · 3 of 7" shows while the chain plays.
- **Motion:** the gold flash was a `stroke-width` repaint. It is now a gold copy of the price line that pulses by opacity, with a fill under reduced motion. Hover fills apply only on devices that really hover. `/review-animations` is slash-only and still to run.
- **break-ui:**
  - a long trunk now scrolls sideways instead of shrinking below 85 %;
  - a wish over 120 characters gets a smaller heading;
  - a missing task id reads "Not recorded";
  - the credit column sizes to its longest figure.

  The worst-case harness is dev-only and absent from `dist/`.
- **Proposals left for Aaron:**
  - two lines per standing price at every width;
  - a charge-wishes definition on the bill;
  - the player keeping its own height;
  - the finding as the h1;
  - opening on n001.

## Motion review · 3 Nov 2026 · `726d697`
- **`/review-animations` (Aaron typed it): Approve.** The one status animation (the price flash, opacity only, 640 ms, a plain fill under reduced motion) and the feedback transitions passed. Follow-ups, all taken in `726d697`:
  - the two hover rules are gated on `(hover: hover) and (pointer: fine)`;
  - selecting a wish or turning a chapter from the keyboard jumps instead of smooth-scrolling (`web/src/lib/scroll.ts`).
- **Aaron's answers to the polish proposals:** two lines per standing price at every width (taken in `726d697`); no charge-wishes definition on the bill, no own height for the player, no finding as the h1; the page keeps opening on n010.
- **New WARN, kept for Phase 7:** at 1440 the taller bill leaves a 75 px band under the player. It gets the selected wish's price in words, since the room changes that layout anyway.

## Phase 6 · 3 Nov 2026 · the room under way
- **Settled with Aaron (hub call 73):**
  - every visitor wish starts from n010's billed final frame;
  - the drafts are Gen-4.5 probes at 60 credits;
  - take only (Gate W);
  - a visitor fork is recorded and the one lane carries on along it;
  - `engine witness` promotes onto a named branch `room`;
  - the room opens after staging, with Access on the whole host until Gate G.
- **Sub-plan D** (`4fa52ec`): tasks D1–D5, with spec, quality and security reviews after D4.
- **D1, the room base from F5** (`04d3ea7`, Sonnet 5.5 · medium):
  - The Access JWT gate gives a salted email hash. `/room` and `/api/*` are server-rendered and get 401 without a token; non-GET requests need the same origin.
  - The deploy tooling is renamed to `OWD_`, and `check-stage` refuses secrets in `vars`.
  - Web tests went from 90 to 512, and the scan exits 0. A local `wrangler dev` smoke test: `/` 200, `/room` and `/api/whoami` 401.
- **D2, the D1 tables and `db.ts`** (`a6c4db7`, Sonnet 5.5 · high). Caps are atomic two-counter batches (conditional upserts and a token); `seq` is gapless in one `INSERT … SELECT`; status moves are guarded by the current status; refunds are idempotent. Web tests: 660.
- **The Worker duration, checked** (Cloudflare's limits page): no wall-clock limit while the client stays connected, so a reading is one synchronous request.
- **The controller's rulings before D3** (`3330339`): freshness is taken before the arbiter call; a witnessed wish stays even if its drafts fail; credits over-count, never under; room clips get random keys.
- **D3, the wish path** (`a441ebc`, `a4e48e1`, `5ec25be`, Opus 5.5 · high):
  - reading, take, task poll and room endpoints, with plain messages for every refusal;
  - `engine/src/request.ts` shared with the CLI;
  - the Anthropic SDK checked under local workerd against fakes.
- **D3's follow-up** (`c5e2683`, `428f3a9`): the budget is pre-checked at the reading; `POST /api/leave`; any page load and a 15-minute cron finish up to 3 drafts and sweep stuck takes; `promoted_as`; the closed-room log printed once. Web tests: 779.
- **The rulings for D4** (`e468983`): visitor forks get `vb` ids; no email hash in the canonical world; the "Room" branch is found by name; the scrubber spans the longer visitor draft; upstream overrides work in a local build only.
- **D4b** (`b90b17e`, `0f6f07c`, `3811580`): `engine branch new` and `engine witness`. Promotions render finals only, 120 credits; Aaron's readback stands in for the probe. A resume log means a rerun never pays twice, and `engine export` refuses an email hash. Engine tests: 370.
- **D4a, the room page** (`21783eb`, `35ebbb0`, `2b62801`, `276efd9`):
  - the wishbox, with a no-script form path;
  - the visitors' lane on the tab, with the replay at `/` unchanged;
  - the gold take line;
  - a CSP with no inline content;
  - an e2e against local fakes (104 passed).

  Web tests: 853.
- **Reviews of D1–D4 (Opus 5.5 · high, three in parallel):** spec COMPLIANT WITH FIXES; quality APPROVE WITH FIXES; security SHIP WITH FIXES. Both the quality and security reviewers reproduced the same bug: a second take of one row at the budget edge failed a take already paid for. The triage is in sub-plan D (`8ca877f`).
- **R1, backend** (`91030fd`…`820409f`, Opus 5.5 · high): 17 items. They include:
  - guarded status moves;
  - no unpaid take entering the world;
  - clip keys written once;
  - a 30-minute rendering deadline;
  - the banned check folding before matching, with mixed-script words refused;
  - a room-wide daily cap of 20 arbiter calls;
  - takedown (`hidden`, `engine room hide`, `media.py room-delete`, a one-hour cache on room clips);
  - a staging clip prefix;
  - quoted grants in the arbiter's turn.
- **R2, page and boundaries** (`e3d7c25`…`8140ffa`, Sonnet 5.5 · high):
  - island fixes;
  - `cf-api` moved to the engine;
  - one `ledgerAt`;
  - emoji kept intact when a wish is cleaned;
  - the takedown race closed inside the update.
- **Re-review (Opus 5.5 · high): NOT READY, one line from ready.** The Cloudflare Vite plugin writes source maps by default, so the new deploy check refused every stage build (fail-closed). It also found seven small items, among them look-alike letters outside Cyrillic and Greek, and "5µm" refused as mixed-script.
- **R3** (`b748173`…`fec88f5`, Sonnet 5.5 · high):
  - `upload_source_maps: false`, proved by a staging build with 0 maps and a negative control;
  - a second, skeleton pass in the banned check;
  - unusual spaces stored as plain spaces;
  - a mixed-script check on the arbiter's output;
  - `take_broke` answering 409;
  - a refund that survives a D1 error;
  - takedown by row prefix;
  - the room-wide refusal keeping the visitor's count.

  The controller re-ran the unit suites, the check and the scan after R3: engine 446 (1 skipped), web 906, check 0, scan 0. The agent reports room e2e 116, replay e2e 90, worst-case 29 and media 10.
- **The room's build side is done.** Nothing has been paid for or deployed. D5 waits on Gate A.

## D5 · 3 Nov 2026 · staging, live

- **Gate A done** (Aaron). Live, the staging host hands out the staging audience. The login is the email form only.
- **Staging is deployed, probed and opened:**
  - the D1 created and migrated (0001–0004), the start frame uploaded, four secrets put;
  - the build env split from the secrets;
  - verify-live 13 of 13;
  - the real-D1 smoke test of the reservation batches, 15 of 15;
  - the signed-in checks: headers `private, no-store`, a closed room spends nothing, the logs hold no email or token;
  - `/room` CPU 30–103 ms.
- **Finding: the media host's caching.**
  - The zone's 4-hour Browser Cache TTL overrode the room clips' one hour, and the edge kept serving a deleted clip.
  - Aaron added a cache rule (`media…/onewishdubplate/room*`, respect origin). Viewers now get `max-age=3600`.
  - The deploy token cannot purge, so the takedown runbook has a dashboard purge step.
- **Aaron's one real wish** ("I wish for a million dollars!") ran end to end. The double-submitted take charged once (60 credits). Both drafts succeeded and play on the visitors' lane. The cron finished the row. About £0.53.
- **Next:** production, on Aaron's go on the invitee list.

## D5 · 3 Nov 2026 · production and the first promotion

- **Production is live behind Access** (`onewishdubplate.studionephele.com`, the invitee list, Aaron's go):
  - the D1 created and migrated, the four secrets put;
  - the real caps, with the room open;
  - verify-live 13 of 13 in the new whole-host mode: before Gate G the home page is gated too;
  - Access hands the production host the production key;
  - the bundle holds 0 secrets, 0 maps and 0 banned patterns.
- **Aaron upgraded to Workers Paid:** `/room` measured 30–103 ms of CPU against the Free plan's 10 ms.
- **The first promotion.** v001 went to n011 on the canonical "Room" branch (b4, opened from n010). The readback was taken by Aaron, and the reading matched the room's. The finals hold the ink: banded notes pile up, and the rain turns them to blank pulp. About £0.99.
- **The world grew to 11 nodes,** which broke tests pinned to the 10-node world. The agent's fixes:
  - The worst-case fixture typed n011 and b4 by hand. These now collide with real ids and looped the column layout.
  - The engine schema now refuses duplicate ids and self-forks.
  - The fixture numbers its wishes after the real world's.
  - Scenario tests build on `beforePromotions`.
  - The goldens were redrawn after a look.
  - The plain-words figures are tied to Aaron's own wishes.
- **Checks:** engine 449, web 914, replay e2e 90, worst 29, room e2e 116; check 0; scan 0.
- **Redeployed** staging and production: `?w=n011` plays the canonical finals, and `?w=v001` keeps the visitor's drafts with "as n011".
- **For Aaron:** chapter 3 of the plain words says every branch comes from a wish that can't be true next to the old pile. "Room" isn't one of those: it was opened for the room, and n011 accretes. The strip now shows 11 wishes beside "I made 10". At 1440 the tab is about 485 px, and one more lane pushes the clips below the fold.

## Phase 7 · 3 Nov 2026 · the room's design pass, verified and deployed

- **Decisions 1–5 (from the D5 close), applied:**
  - a branch with no contradiction is named for what it is: Room's lane note reads "Wishes kept from the room · from n010", its totals "Room" (`6d7c0fb`);
  - two additive plain-words sentences on the Room row (`90dfea2`);
  - the row tab's drawing stops at 440 px (384 px in the room, where the wishbox sits above) and scrolls inside itself, keeping the selected wish in view;
  - the wishbox re-reads `/api/room` on focus and follows a 409 `taken` to the row's real state;
  - the price in words fills the 1440 gap; the room opens on the visitors' lane where the selection allows.
- **Critique** (`impeccable`, two isolated assessments plus the detector): 25/40, no P0, three P1, two P2. On Aaron's four answers (`194ddb7`, `decda26`, `4183af4`):
  - a compact idle wishbox (138 px; the rest unfolds on focus, CSS only); the player's top at 795 px in the twelve-visitor room, from 1,333;
  - before Take it: the visitor's own words, one consequence line and what taking makes (the reading reply and the page state carry `after`, `wish`, `contradicts`);
  - outline tiles with their first words, solid only when selected; the SVG's label names the lane;
  - the arrival lands on the tab with the new tile ringed and a line in the player's head;
  - "Who pays" and "For how long" everywhere; reading measures in em (the ch measure ran ~90 characters in Geist); 44 px phone targets; focus kept on a refusal; a plain-words note at the wishbox.
- **Finding:** the criterion "player under 800 px at 1440 x 900 with the visitors' lane" holds in the room only with the compact box, a 384 px cap and the heading doubling as the wish's label (795 px). With n010 selected the lane sits below the pane, so the room's summary line links "See the newest, vN".
- **Motion:** `improve-animations` found no HIGH or MEDIUM; two LOW plans done (`plans/`, `150cb21`). `/review-animations`: **Approve** (Aaron). Polish `853e822`: the reading rises 4 px as it fades in; deep-lane totals fit the narrow column.
- **7.2 verify** (Sonnet 5.5 · medium): break-ui on seeded rooms `worst` (17 visitors, ten nested forks, sixty words, one word, no clips, Arabic, Chinese, a long German compound) and `twoforks`; three defects fixed (`59c149f`, `58656d8`; the specs `c0eef89`, `44c2974`). inspect `--app` 0 FAIL at 1440/768/390 on three rooms.
- **Live look** (staging, Aaron's signed-in Chrome, about 780 px): the Trunk's and Room's totals overlapped in the wide column; fixed (`ef72e3a`) with a test at 575 and 730.
- **Checks:** web 922, check 0, replay e2e 90, worst 30, room e2e 222 (2 skipped). Staging and production redeployed, verify-live 13 of 13 each; the identifier scan clean. No paid calls.
- **Next:** Phase 8, the film (8.1, the script with Aaron).

## The live Take · 3 Nov 2026 · production

- Staging's month cap (60 credits) was spent by the D5 wish, so the take ran in the production room (Aaron chose it). Aaron was not on production's Access list; he attached the "Aaron only" policy to the production app.
- On his words, in his signed-in Chrome: "Let the gulls sleep on the roof." Reading in about 30 s (accretes; nearest, forever; "the roof the gulls sleep on pays"); the read state showed his words, "It fits the world: it joins the visitors' lane after n010." and the effect line. He said take.
- **The form's own polling, live** (Worker tail, method, path and status only): `POST /api/take` 200, then `GET /api/task/v001` at +4 s and backing off to 10 s; the wished draft was ready first, the billed one about a minute later; the page reloaded onto `?w=v001#drafts` the next second. `/api/room` re-reads on focus (decision 4) also appeared before the take.
- The arrival at about 1,040 px (the list-detail layout): v1 solid and ringed on the visitors' lane in the tab pane, the line in the player's head, both drafts and the price in words. About £0.53 (one Opus call; 60 credits).

## Phase 8 · 3–4 Nov 2026 · the film (8.1 script, 8.2 cut), signed off

- **8.1 script** with Aaron (`film/script.md`, approved): nine beats, about 106 s, split screen throughout. His calls: the Hume studio voice; a score made with Suno, counted as his own music when labelled and credited (audio rule A); the turn kept (round 1b's river painted from words, then the arbiter shown the frame); the room beat uses his own gull wish, called "a wish made in the room", never a stranger's.
- **Score:** Suno by hand (the MCP is blocked on Suno's side), one take (`film/score/README.md`, link logged), 3:39; the film uses it from 0:58 so its first thinning lands on the fork.
- **8.2 first cut** (Sonnet subagent): `film/facts.py` (+ tests), `capture_pages.py`, `overlays.py`, `edl.json`, `edit.py`; captions from the data; beat 3 shows n001 on the replay page (the canonical wishes were never typed into the wishbox).
- **Aaron's notes, applied:**
  - beat 4 re-picked for the clearest bills: n002, n003, n007 (n004 had been his Gate F no; n001 kept);
  - beat 7 hand-captured in his signed-in Chrome on the production room (v1 as it stands; the take itself not re-staged, which would be a second paid wish);
  - a closing line at the laws (93 s): "Every wish was granted. And still, a world is mostly what you didn't ask for.", read slow in two even parts; the voice levelled; the score falls a steady 8.7 dB/s from his first word to silence before "didn't ask for"; an end-of-take sound trimmed in the silence.
- **Voice:** seven lines in the studio narrator (`film/voice.py`, `film/vo-lines.json`), about 450 characters plus re-reads of the closing line; one slip: a key change re-read lines 2–7 once (~370 characters, unused; the key is fixed).
- **Film:** `film/out/film-16x9.mp4` and `film-9x16.mp4`, 108 s, −14.1 LUFS, true peak −1.3 dBTP; `film.srt`; contact sheet. **Signed off by Aaron, 4 Nov.** Rebuild: `python3 film/edit.py`.
- **Left in Phase 8:** poster frame and the 6–10 s silent loop; `publish-clearance` on the film's frames, captions and description; then the films to R2 under `onewishdubplate/films/v1/` (public once uploaded, so after clearance).


## Phase 8 finish and Phase 9 (9.1, 9.2) · 4 Nov 2026

- **8.3 deliverables** (Sonnet subagent, `06e595f`): `film/out/poster.jpg` (1280×720, beat 3's billed lane at 23.0 s, 1 s after the tick; candidates in `poster-candidates.png`, `poster_at` in `edl.json` is the one knob), `loop.mp4` (7 s, silent, 1.75 MB: n001's split from 21.6 s, the last 0.6 s dissolving into the first) and `loop-poster.jpg`, and `film/description.md` (generated from facts, the end card's credit verbatim, the drawing's credit from MEDIA.md). Built from the caption-free picture; the signed-off films' sha256 unchanged. The poster keeps the full frame: the split strip is about 32:9, so a 16:9 crop can't tighten without cutting a lane.
- **Clearance** (Opus subagent; hub `docs/p02/clearance-film-2026-11-04.md`): pass, no asks after Aaron confirmed Suno Pro. No faces; beat 7 shows only the room page ("A visitor's wish", the gull wish), no URL bar or account. Both scans exit 0. Fixes (`9f62180`): the drawing's CC BY line links the licence and says it was cropped and animated; Suno's dated clause in `film/score/README.md` (perpetual, survives cancellation). Added `film.vtt` beside the SRT for the site's `<track>`.
- **Films on R2** (Aaron's go): `media.py films` (`7e78bdd`, `9f62180`): seven objects under `onewishdubplate/films/v1/`, each 200 with matching sha256 and type, immutable; rows in MEDIA.md.
- **9.1 thesis** (`284902e`): "World models as consequence engines", 860 words, plain-checked (average 14 words a sentence). Aaron delegated his three notes; taken: the kill-rule and rater figures stay, sourced from STATUS's Gates; the blind rater's 7 then 6 are said ("passed, but not by much"); the gull wish stays out (not in `world.json`).
- **9.2 facts** (`731185f`): `film/test_thesis_facts.py` anchors each figure to its sentence and fails on any new number until it is mapped; credits cross-checked against `runs/runway-calls.jsonl` (3,060 render credits: 1,620 probes, 1,440 finals; 22 kept clips, about 139 each). The page's figures were already held (`web/test/facts.test.ts`, `bill.test.ts`, `plainwords.test.ts`, `e2e/bill.spec.ts`); the plain words' "1 wish out of 10" is now tied to STATUS's Gate F. Found for 9.4: the room's length messages restate the limits as text.
- **Next:** Gate R (Aaron with a real reader), then 9.4 and Gate G on his word.

## 9.4 clearance and Gate G · 4 Nov 2026

- **Gate R deferred** (Aaron): the real-reader test and the proofreads are on the soft to-do list, so the card can close.
- **9.4 `publish-clearance`** (Opus subagent; hub `docs/p02/clearance-repo-2026-11-04.md`): pass with fixes, all applied (Sonnet subagent): README "Credits and licences" (code MIT; the start frame CC BY 4.0, cropped; the stills and clips Runway outputs, not licensed for reuse here; fonts OFL), a credits footer on the page, `license` fields, `noindex` dropped only on the production stage build (`lib/robots.ts`), `verify-live` reads the robots meta as well as the header, `.impeccable/` untracked. Tests: web 948, check 0, replay e2e 92, worst 30, room e2e 222 (2 skipped), engine 449, film 24, tools 24.
- **History rewritten before the first push** (Aaron: noreply): `git filter-repo` set every commit to the GitHub noreply address, dropped `.impeccable/`, and scrubbed the Suno share link, the account's credit balance and tier, a design-note sentence and the home-folder paths. 227 commits; the tree at HEAD unchanged (same tree hash); history scans exit 0. Mirror backup in the archive; old→new SHAs in the hub (`docs/p02/sha-map-2026-11-04.txt`). SHAs cited above this entry are the old ones.
- **Gate G:** production deployed indexable while Access still covered the host (the first deploy used the full env and shipped the room closed; redeployed with the split deploy env, and `deploy.sh` now defaults to it). The repo went public at `aaronlsmiles/onewishdubplate`. Aaron narrowed the production Access app to `room`, `room/*`, `api`, `api/*`. `verify-live` public mode 13 of 13: the home page 200 and indexable, every room and api path at the Access login, forged token and cookie refused. Live check at 1440 and 390: clips load from the media host, footer present, console clean.
