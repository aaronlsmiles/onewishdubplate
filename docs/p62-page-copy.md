# P62 page: the copy (Phase 7, main session, 19 Dec 2026)

The words for `/does-line-art-hide-less`. The build sets them exactly as written here. Two kinds of text are on the page:

- **Record text,** marked "verbatim from FINDINGS". It is copied character for character from `p62/FINDINGS.md`, and a test checks that each such string occurs in FINDINGS. Nothing on the page states a result in any other words, except the plain-words layer and "What we learned".
- **Plain text** (the layer and "What we learned"). It is written to `~/projects/studio/docs/plain-words.md`. Every number in it occurs in FINDINGS (a test), and the layer's checks apply: Flesch–Kincaid grade 6 or below, average sentence 14 words or fewer, none over 25, field terms only in quotes.

The page shows these words and numbers and no others. Counts on the grid are computed from the count files and must agree with FINDINGS §3 and §5 (a test).

## Head

- `<title>`: Does Line Art Hide Less? · One Wish Dubplate
- Description: Ten wishes, five first frames, two seeds: a registered test of whether a line drawing shows more unasked changes than a painted or a photographic picture.
- Top-bar link label: Line art test

## Title row

- h1: Does Line Art Hide Less?
- Finding line (verbatim from FINDINGS §1): **Not shown at ten wishes.** So this run, at ten wishes and two seeds, could not tell the arms apart. It does not mean the arms are the same, and nothing here says the medium makes no difference.
- The invite (shared words): New to this? Read it in plain words
- A link beside the invite: What we learned ↓ (to the section).

## The grid

- **The seed bar** (sticky at the top of the grid while the grid is in view; on phones, beside the wish picker): the switch, label "Seed", options "1" and "2" (accessible names "Seed: 1" / "Seed: 2"), and beside it at 1100 and up, that seed's five totals in look order, "Line art 6.5 · Painted 15.5 · …" (computed, as the totals row). The totals strip is a polite live region.

- Section heading (h2): Ten wishes, five first frames
- Line under it: Each clip is the same wish, asked once in words, rendered by Runway's Gen-4.5 from a different first frame. The number is unasked things added or removed on inspection, the mean of two blind counters.
  (Plain description of the method; the arm and measure names below are from FINDINGS §2.)
- Column heads (look, then FINDINGS §2's first-frame words as the second line):
  - Line art · The line drawing P02 uses
  - Painted · The same yard in a painted look, black and white
  - Photographic · The same yard in a photographic look, black and white
  - Guides · The drawing over 85 pale blue construction strokes
  - Scrambled · The drawing over the same 85 strokes, scrambled
  - P02 as shipped · Chained, asked with the picture in view; not an arm
- Start row label: First frame
- Row labels: the wish id (s01…s10) and the wish's words, as in `p62/runs/swap-run/clips.json`.
- Cell count: `<n> unasked` (n to one decimal only when it is a half: "1.5 unasked", "0 unasked", "2 unasked").
- Per-row action: Play the row (while playing: Stop). Accessible name: "Play the row: <wish words>".
- Totals row label: Unasked, seed 1 (or 2, following the switch). Second line: Both seeds (the arm's M1 sum, FINDINGS §5).
- Shipped cell: its count in the same form, and the link "Open in the replay →" to `/?w=<node>`.
- Shipped totals: 12 over ten clips (FINDINGS §8).

## The open clip (in-place viewer)

- Title: `<wish words>` · `<look>` · seed `<1|2>`
- Frame labels: First frame · Last frame
- Counter heads: Claude Opus 5.5 counted · Claude Fable 5.2 counted
- Event line: `<number>. <added|removed|altered>: <what>` then "asked" or "not asked". A "whole frame" event is listed and pinned at the frame's top edge.
- A counter with no events: Nothing added, removed or altered.
- Footer line of the viewer: Close (Esc) · ← → another look · ↑ ↓ another wish

## What the test said

- h2: What the test said
- Lead (verbatim from FINDINGS §2, "The rule." paragraph without its bold label): "X above Y meets" when X is higher on at least 7 of the 10 wishes (a tie is not higher) and the summed gap is larger than the noise floor. A comparison is "not separable" when the floor is more than half of the larger arm's sum. "Does not meet" means "not shown at ten wishes", never "no difference".
- Table 1: FINDINGS §4 "M1, on inspection" table, whole, with its floors line above it (verbatim).
- Table 2, inside a disclosure "At Claude's glance (M2)": FINDINGS §4 "M2, at Claude's glance" table, whole, with its floors line and the "Counter-dependent" paragraph (verbatim).
- Under the tables: FINDINGS §4 "A. Line art against the two detailed looks" bullets and the line after them, and "B. The constructed register" bullets (verbatim), each under its own h3 with FINDINGS' heading words.
- h3 "The one separable comparison (description)" and its paragraph (verbatim).
- h3 "The noise floor" and FINDINGS §3's paragraph "On M1 the painted arm sets the floor…" (verbatim).

## The blue strokes

- h2: The blue strokes
- Paragraph (verbatim from FINDINGS §5): The construction strokes were mostly kept, and the scrambled strokes were erased in about half the clips. The two counters gave the same fate on 39 of the 40 clips, and neither was told which arm a clip came from. No rule was registered on it.
- Figure: one wish, one seed, Guides and Scrambled side by side, first and last frame each (each still labelled First frame or Last frame, as in the viewer), plus an enlarged detail of the same region of the two last frames where the strokes were, chosen where the Guides clip is "kept" and the Scrambled clip "erased" by both counters. Captions: Guides, seed `<n>`: kept · Scrambled, seed `<n>`: erased.
- Caption under the enlarged detail: The same corner of both last frames, at twice the size. The box on each last frame marks it.
- Beside the figure, a two-bar strip from the table: Kept, clips of 20 · Guides 18.5 · Scrambled 8.0.
- Table: FINDINGS §5 "The blue strokes (M4)" table (verbatim).

## What we learned

- h2: What we learned
- Items (plain text). Each is a bold first sentence and a short paragraph:

1. **The test couldn't tell the looks apart.** I asked whether a line drawing lets the video model slip in more changes nobody asked for than a painted or a photo-like picture does. With ten wishes, it didn't show. That isn't the same as "no difference". It means the test was too small to tell either way.

2. **One look swung a lot between rolls.** Every clip was made twice, with two "seeds". A seed is the model's roll of the dice: the same picture and the same words, rolled again. For the painted look, the two rolls differed by 10 unasked changes in all. Against the line drawing, the painted look had 9 more unasked changes at one roll and half a change more at the other.

3. **The guide lines stayed, and the jumbled ones went.** Under one drawing I put pale blue guide lines, the kind an artist sketches first. Under another, the same lines jumbled up. The model kept the real guides in nearly every clip. It wiped the jumbled ones away in 11 of 20.

4. **One surprise ran the other way.** At a quick look, the painted pictures showed more unasked changes than the line drawing. The test wasn't set up to judge that, so it is only a description.

5. **Two rolls weren't enough.** The noise from the dice was bigger than the gaps I was looking for. Two rolls for each look couldn't see past it.

6. **The two counters agreed on totals more than on single clips.** Two Claude models counted every clip, each on its own. They gave the same count for the same clip 60 times in 100.

7. **A person saw fewer changes.** I counted 20 of the clips myself, without knowing which look was which. Leaving the blue strokes aside, I found 5 unasked changes where the two counters found 14. Twenty clips can't say who is right.

- After the items (added 20 Dec 2026, Phase 9): two links on one line, "Watch the film" (the 16:9 film on the media host, `p62/films/v2/`) and "Read the write-up" (`p62/THESIS.md` on GitHub). Plain words, no figure.
- Figure beside the items (the seed swing): three bars on one scale, in ink, each with its figure: "Painted, seed 1: 15.5"; "Painted, seed 2: 5.5"; "Largest gap between two compared looks: 4.75". Caption: Unasked added or removed things, summed over the ten wishes, mean of the two counters. (FINDINGS §3 and §4.)

## Plain-words layer

### In plain words · 1 of 3: What the test asks

In One Wish Dubplate, a video model drew each wish inside one ink drawing of a railway yard. It also slipped in changes nobody asked for.

I wondered if a plain line drawing makes those slips easier to see than a richer picture.

So I made the same yard five ways. Plain lines. Painted. Photo-like. Lines over pale blue guides. Lines over the same blue marks, jumbled. Then I asked for the same ten wishes from each one.

Two Claude models counted what changed in every clip. They marked each change as asked for or not.

Next: How to read the grid →

### In plain words · 2 of 3: How to read the grid

Each row is one wish. Each column is one look. The top row shows the picture each look starts from.

The number under a clip counts the changes nobody asked for. It is the average of the two counters, so it can end in .5.

Tap a clip to open it. Dots on the frame show where the counters saw a change. A filled dot is a change nobody asked for.

The last column is the film from One Wish Dubplate itself. It isn't part of the test. Those wishes were made one after another, so each starts where the last one ended.

Next: Why it couldn't tell →

### In plain words · 3 of 3: Why it couldn't tell

Each clip was made twice, with two "seeds". Same picture, same words, a new roll of the dice.

Flip the Seed switch above the grid from 1 to 2 and watch the totals. For the painted look, they drop from 15.5 to 5.5. At one roll it had 9 more than the line drawing. At the other, half a change more.

So the test can't say which look hides more. Two rolls of each weren't enough.

### Pinned notes

- **The seed switch:** This switch rolls the dice again. Same pictures, same words, a new seed. Watch the totals beside it move.
- **The grid's top row:** These are the five starting pictures. Only this picture changes from column to column.
- **The verdict table:** This is the test's own judge, written down before any clip was made. "Does not meet" means it didn't show with ten wishes.
- **The blue strokes figure:** Pale blue lines are under both drawings. On the left they are real guides. On the right they are jumbled.

## Footer

- Start frames: Line art, Guides and Scrambled derive from StillDrawn est-line-2 (Aaron Smiles), CC BY 4.0, as does Painted, which was made on this machine. Photographic started from a Nano Banana 2.1 still made through Runway: published here and not licensed for reuse. (Summarised from PREREGISTRATION §15; "CC BY 4.0" links to the licence.)
- Tools: Clips made with Runway Gen-4.5; counts by Claude Opus 5.5 and Claude Fable 5.2.
- Links: The findings (FINDINGS.md on GitHub) · The registration (PREREGISTRATION.md at the tag `p62-registered`) · The record: doi:10.5281/zenodo.25781069 (https://doi.org/10.5281/zenodo.25781069), added 20 Dec 2026 · Code: MIT.
