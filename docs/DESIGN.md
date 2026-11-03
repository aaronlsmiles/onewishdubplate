# One Wish Dubplate replay: design direction

This direction was set on 3 Nov 2026 (task 5.1) with `design-taste-frontend`, using the app-screens run:
- style **achromatic-ledger**, seed 926545270, kind report, light;
- palette and type kept from the StillDrawn explorer's `docs/DESIGN.md` and the studio's house faces.

The draw also offered framed-sheet. Achromatic-ledger won because the page is a ledger first and a player second: ink for everything, and one hue for the one thing that matters.

## The screen's question and finding

- **Question:** what did each wish cost, and what does the world still owe?
- **Finding** (under the h1, built from `ledger()`): "Seven wishes on the trunk: 6 prices still standing, billed 17 times." Every figure in the line is computed; none is typed in.
- **Default selection:** n010, the trunk's last wish. The page opens on the end of the chain, so all the carried damage is in the frame, and the reader walks back from there.
- **Most frequent job:** watch a wish, promise beside bill. The primary action, "Play the chain", plays the trunk's wishes in order, one pair at a time.

## The idea

**On this page, the world's running bill becomes the timeline.** Every price is a line item, and a standing price stays on the bill: it is drawn as an ink line that starts at its wish and runs on under every later wish on that branch, until a fork contradicts it (reading B, `LEDGER_RULES`).

This is the Gate P finding made visible. A viewer judging one pair alone read carried damage (n001's rain, n003's cracked lamps) as a glitch. On the tab it reads as a price still being paid.

The banned list (`OWD_BANNED_FILE`) runs over every built page.

## Signature element: the tab

This is a branching SVG across the column, drawn at its own size (1174 px wide at 1440, no scaling; from 1100 to 1279 it narrows to fit, never below 85% of its drawn size, and a trunk too long for that scrolls sideways in its card with a drawn thin scrollbar, keeping the chosen wish in view) and about 380 px tall, so about 440 px with its card: four lanes each hold a 54 px thumbnail, and that is the floor. The wish's heading and the top of both clips sit on the first screen at 1440 x 900.
- **Trunk:** runs left to right.
- **Forks:** drop into lanes below at their `from_node`. b1 opens at n005; b2 and b3 open at n007.
- **Each wish:** a 96 × 54 thumbnail of its billed last frame, with the wish's number in a small chip inside it, bottom centre. That is the one place the selection loop never crosses.
- **Under the thumbnails:** one 2 px ink line per standing price, starting at its wish and ending where a fork contradicts it. It ends in a short tick with the word "stopped" in grey.
- **Column totals:** the number of lines crossing a column is that wish's standing count. At each branch's end, its totals (wishes, standing, charge-wishes, credits) are set in tabular figures.
- **Selection:** the selected wish is circled in `--gold-line`, the explorer's grease-pencil keeper loop, and its own price line turns gold. Its frame turns a 2 px ink line, not gold. The loop never crosses a label, in any tab width (a test samples it).
- **A stopped price:** it arrives at the fork's rail from the left and ends in a tick, with "n002 stopped" to its left. Each fork lane says in its empty left what it did, in two lines.

Everything else stays ink and grey. Clicking a wish selects it; the arrow keys walk the chain, and Up and Down change lane at a fork.

## Blocks, in reading order

1. **Top bar:** 48 px, on the ground, its content on the same 1208 px column as the page (the mark on the column's left edge, the theme toggle on its right). It holds:
   - the mark, also the favicon: a 16 px square frame with a gold loop, the explorer's mark with the frame split in two, for promise and bill;
   - the wordmark "One Wish Dubplate";
   - links: Replay (current), Essay and Code (each appears only once it is live);
   - the theme toggle.

   On the phone "Replay" is hidden (the wordmark is the way home) and the controls are compact.
2. **Title row:**
   - h1 "One Wish Dubplate", 24/600;
   - the finding line, in ink at 16 px (the step under the h1: it is the screen's answer);
   - the plain-words invite (blue pencil, as on the explorer);
   - on the right, the primary "Play the chain": near-black, square, 32 px. While it runs it reads "Stop the chain · 3 of 7".
3. **The tab:** the full column width.
4. **The wish:** a two-thirds and one-third split.
   - **Left (two-thirds): the player.**
     - Heading: the wish's words as an h2 ("Let me stay here."), with its branch and verdict in grey. A wish over 120 characters (the form takes 500) is set at 16/600, in full.
     - Clips: promise and bill side by side at equal width, 16:9, square corners, synced under one scrubber.
     - Captions: each clip is captioned with its role, "If it were free" and "What it cost".
     - The moment the price takes hold: a gold tick on the scrubber at `price.at_seconds`. When playback crosses it, the tick fills and this wish's price line on the tab flashes gold once. This is the only time gold moves.
     - Keys: Space plays and pauses, the comma and full-stop keys step a frame, Home restarts.
   - **Right (one-third): the bill.** This is the ledger for the selected wish's branch up to this wish:
     - wishes, standing, charge-wishes and credits, in tabular figures and right-aligned;
     - the standing prices listed by wish, each with its one-line price text;
     - a fork's first wish adds an "opens owing" row with the inherited totals.

     The panel equals `ledger()` for that branch and wish (a test).
5. **The reading:** under the player, the arbiter's own words, kept as written.
   - the reading;
   - fields (paid by, term) and the verdict;
   - "taken from" with the quoted words marked in the wish text;
   - the reasoning.
6. **Provenance:** a small table.
   - **Per clip:** lane, seconds, seed, Runway task id, credits, regeneration (with its logged reason for n006 and n010);
   - **For the page:** a link to MEDIA.md's sha256 for each clip.

   Ids and hashes are set in Geist Mono; nothing else is. A task id the world does not have reads "Not recorded".

The film and the essay are linked from the title row once they are live. Gate marks and rater results stay in the process log, not on this page.

## Tokens

The explorer's tokens are taken, with one departure: `--control` is raised so non-text marks reach 3:1 on the ground and on the surface (dark `#857e73`, not `#6e675d`; light `#7f7a71`, not `#8a857c`: 3.28:1 on the ground, 3.57:1 on the surface; a test holds both): ground `#e2e2de` paper / `#1c1915` ink; surface, raised, border, rule, control, text, muted, faint and context; gold `#c4922a` and gold-line `#9a6a12` (light), gold `#d6a43c` (dark), with on-gold ink. The pencil wash, pencil and pencil-ink are for plain words only.

- **Gold** marks: the selected wish's loop, its own price line (and the one flash on it), the scrubber tick and its legend diamond, the focus ring, and the brand mark. Nothing else is gold. The "Taken from" underline is ink (2 px `--text`).
- **Pencil blue** is the plain-words voice only.
- **Type:**
  - Geist 400/600/800 at a scale of 12 / 14 / 16 / 24. Figures are tabular. No figure is over 32 px.
  - Geist Mono 400 is used only for seeds, task ids and hashes. This is the style's mono option, narrowed to real identifiers; give the reason in the inspector report.
- **Space and corners:**
  - radius 0 everywhere;
  - a 4 px base and 16 px gutters;
  - page margin 24 at 1440, 16 at 390;
  - a centred 1208 px column, per the sheet's shell;
  - control height 32, with 44 px touch targets on phones.
- **Motion:** feedback only, with the explorer's ease (160 ms). The one status animation is the 640 ms pulse of the wish's price line at the price's moment, which is a status change, not an entrance. It moves opacity only: a 6 px gold copy laid just after each price line swells in and out (0, 1 at 30%, 0). `prefers-reduced-motion` makes it a plain fill for the 640 ms the class is set. Hover fills apply only where hover is real (`hover: hover` and a fine pointer).
- **Focus:** a 3 px `--gold-line` outline with a 2 px offset.

## Layout by width

- **At 1100 and wider:** the tab across the column (the row tab above), then two rows of two: the player with the bill, the reading with the provenance. A row's cards end together; a shorter bill keeps its own height.
- **960 to 1099:** list-detail. The column tab is the left pane (about 40%) and sticks while the wish scrolls. It is never taller than the window (and stops 48 px short, so it still starts inside the window at the page's end): when its drawing does not fit (a short window, or the plain-words note above it) the drawing alone scrolls inside the pane, under the heading and the note, and keeps the selected wish in view, so no wish is hidden and the heading and the note are never cut; the wish (player with the clips stacked, bill, reading, provenance) is the right pane.
- **Below 960:** everything full width, in the order tab, player, bill, reading, provenance. The tab is a column: the trunk runs down the left edge, forks indent at their wish, price lines run beside it. From 641 px it is drawn wider (575, then 730) and sets each branch's totals beside its wishes. Choosing a wish scrolls to it, and a "Back to the tab" link sits above it. Arrow keys swap: Up and Down walk along a branch, Left and Right change lane.
- **At 390:** the column tab is drawn at 324 px, its content box, so nothing is scaled down. The clips stack, promise above bill, under one scrubber. "Play the chain" stays in the title row and brings the wish into view as it starts.
- The standing prices in the bill are two lines each at every width (the wish on one line, its price on up to two, cut with an ellipsis after the second) in two aligned columns, the wish in 40% and its price in 60% (the price is what the list is for); the full text is in the element's title and the DOM, and each wish number and its words select that wish.

## Plain-words layer (5.4)

The layer is the same component and look as the explorer and studionephele.com (same three pencil tokens, mark, hand-drawn rule and control words); `?plain=1` travels on links. The words are `docs/plain-words-copy.md`, set exactly as written in `web/src/content/plainwords.ts`.
- **The invite** sits in the title row's slot, under the finding: "New to this? Read it in plain words". It and the top-bar switch ("Plain words", `aria-pressed`, before the theme toggle) are the only layer markup in the HTML, both hidden until script runs. The band and the notes are built by the island with `textContent`, so with the layer off the page is exactly what it was.
- **The band** sits between the title row and the tab: three chapters ("In plain words · 1 of 3", what a wish is, what the price is, what a fork is), one at a time, "Next: ... →" turns the chapter, "Hide plain words" in every chapter, and on wide screens (1280 and up) a story map with the current chapter ringed in blue pencil. Focus moves into the band on open and on each turn, and back to the invite on hide.
- **Notes pinned**, each before the thing it explains: the bill (above its first figure), the scrubber (before the transport, with the gold mark) and the tab. The tab note sits above the drawing in every layout, and a blue-pencil loop rings the first fork's wish (n006, computed from the data) on each tab variant so its "Here" has something to point at.
- **`?plain=1`** is set on `<html data-plain>` in the head before first paint, is remembered (`owd-plain`), survives wish changes and Play the chain, and is dropped from the address by the reader's own toggle. Links into other studio pages carry it (none exist on this page yet).
- **Top bar on phones:** one row from 360 px up. At 640 and below "Replay" is hidden (it is the only page; the wordmark is the way home), and the switch and the theme toggle are compact (12 px, 6 px padding); the toggle shows just its value, with "Theme: " kept in its accessible name, and keeps its 1 px border so it reads as a control. Below 360 px the bar wraps to two rows. The switch is pushed to the right at every width, beside the toggle. No sideways scroll at 390, 360 or 320, layer on or off.
- **First paint:** with the layer on, an empty band shell (the wash, sized to the first chapter at each breakpoint) is put in the band's place by a small inline script right after the title row, so the page does not jump when the island fills it. With the layer off nothing is added.
- **The notes row (1100 and up):** the bill's and the scrubber's notes sit in a row of their own above the player and the bill, each as wide as its words, at the foot of the row, so the cards still end together. Below 1100 they sit inside the cards. A chapter turn on a phone scrolls the band's top into view.
- **The fork ring:** the pencil loop round n006 (8 px outside the frame) tightens to 2 px outside it when n006 is selected, so it sits just inside the gold selection loop and the two never cross (a test samples both).
- **Checks** (`test/plainwords.test.ts`, `e2e/plain.spec.ts`): digits from the data, field terms only in quotes, Flesch-Kincaid grade at most 6, average sentence at most 14 words and none over 25, the words equal the copy file, the layer-off round trip leaves no trace, keyboard reach, no sideways scroll down to 320 px, AA on the wash.
- **Also (5.4):** below 640 px a standing price in the bill gets two lines, not one. The "Taken from" underline is ink (`--text`), never gold.

- **A clip that will not load:** one line, "The films didn't load.", with a "Try again" button that reloads the current wish's clips.

## Data and media

- **The page's data:** `engine export`, with the banned list applied. The page renders from it; nothing fetches any API.
- **Clips:** `https://media.studionephele.com/onewishdubplate/v1/clips/`, current finals only.
- **Thumbnails and posters:** built at 5.2/5.3 from the last-frame PNGs (gitignored) as WebP in `public/world`, plus a first frame per wish for the posters.

**Open for sub-plan C, to settle before the bill panel is built:**
- `ledger` prints "opened at n005 owing … credits 0" for every fork. Check whether inherited credits really are 0 under reading B, or whether the CLI drops them.
- Say on the panel what "credits" counts: finals only, or every call along the branch.

## Checks this direction must pass

- `inspect.mjs --app`: 0 FAIL at 1440, 768 and 390; colour share under 1–3%; mono allowed for identifiers only, with the reason given.
- Light and dark: every text token 4.5:1 or more on its surface; non-text marks 3:1.
- Every wish selectable by click and by keyboard alone.
- The bill's clip starts with the promise's, and the gold tick sits at `price.at_seconds`.
- The bill panel equals `ledger()` for every branch and wish, and a fork's row shows the inherited totals.
- Console clean; `?plain=1` opens the invite; the plain-words checks pass.
- `p02-scan` exit 0 on the built page.
- The worst case holds (break-ui, 3 Nov): `test/worst/world.ts` is the real world with its realistic worst values (wishes near the 500-character cap, long prices, ten standing prices on one branch, five forks, seven-digit credits, an unrecorded task id). `OWD_WORST=1` builds the page from it into `dist-worst/` (dev and tests only; nothing of it is in the production build): `npm run dev:worst` to look, `npm run e2e:worst` and `test/worst.test.ts` to hold it.
