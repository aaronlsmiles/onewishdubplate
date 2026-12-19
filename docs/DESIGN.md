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
7. **Footer** (publication clearance, 4 Nov): the credits and licences, last on the page, under a hairline on the same column. Geist at 12 px in `--muted`, like the panels' notes (nothing here is an id, so no mono).
   - the start frame's credit: "Start frame: StillDrawn est-line-2 (Aaron Smiles), CC BY 4.0, cropped and animated.", with CC BY 4.0 linked to the licence;
   - the tools: "Clips made with Runway Gen-4.5; readings by Claude." The clips are given no licence;
   - "Code: MIT", linked to the repo, and "Watch the film", linked to the film on the media host.

   One row at 1440; stacked on the phone, where the two links are 44 px targets. It starts exactly where the page used to end, so nothing above it moves. `test/footer.test.ts` and `e2e/page.spec.ts` hold the wording and the links.

The film and the essay are linked from the title row once they are live. Gate marks and rater results stay in the process log, not on this page.

## Tokens

The explorer's tokens are taken, with one departure: `--control` is raised so non-text marks reach 3:1 on the ground and on the surface (dark `#857e73`, not `#6e675d`; light `#7f7a71`, not `#8a857c`: 3.28:1 on the ground, 3.57:1 on the surface; a test holds both): ground `#e2e2de` paper / `#1c1915` ink; surface, raised, border, rule, control, text, muted, faint and context; gold `#c4922a` and gold-line `#9a6a12` (light), gold `#d6a43c` (dark), with on-gold ink. The pencil wash, pencil and pencil-ink are for plain words only.

- **Gold** marks: the selected wish's loop, its own price line (and the one flash on it), the scrubber tick and its legend diamond, the focus ring, the brand mark, and (the room page, D4a) the line the wish taking fills under the reading. Nothing else is gold. The "Taken from" underline is ink (2 px `--text`).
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
- **Motion:** feedback only, with the explorer's ease (160 ms). The room adds the house's strong ease-out (`--ease-out`, `cubic-bezier(0.23, 1, 0.32, 1)`, studionephele.com's) for the one new animation: see "The room page". The one status animation is the 640 ms pulse of the wish's price line at the price's moment, which is a status change, not an entrance. It moves opacity only: a 6 px gold copy laid just after each price line swells in and out (0, 1 at 30%, 0). `prefers-reduced-motion` makes it a plain fill for the 640 ms the class is set. Hover fills apply only where hover is real (`hover: hover` and a fine pointer).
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


## The room page (`/room`, sub-plan D4a)

`/room` is the replay with the wishbox above the tab and the room's world drawn in. It is server-rendered behind the gate, so the wishbox and the lane are on the page the first byte arrives, and it works without script.

- **The wishbox** sits between the title row (and the plain-words band's place) and the tab, in a card like the others:
  - **Fields:** the wish (required, up to 400 characters), "Who pays" and "For how long" (optional, up to 120 each); each limit is a line under its label and in `aria-describedby`. From 900 px the wish is on the left and the two optional fields stack on the right.
  - **Above the button:** the consent line ("Your wish and its reading appear on this page as 'a visitor'. Your email is never shown or kept.") and the help line (a reading counts whether or not it is taken, and closing the page during one still counts it).
  - **States:** idle ("2 of 2 wishes left today"); reading ("The witness is reading your wish…", the button shut, no second submit); read (the reading, Who pays, For how long, **Take it**, **Leave it**); rendering (the two drafts as "waiting to start", "rendering", "ready" or "did not render"); done (the page reloads onto the new tile with the two drafts in the player). Without script the same blocks are forms that post to `/room` and answer 303 back to it, `?e=<code>` on a refusal, and a "Refresh to see the drafts" link replaces the polling.
  - **One live region**, polite, for state changes only (a reading arrived, taken, left, refused, done; never per poll or per frame). The wish heading and the clip error line carry no live role here; the player says its error through the one region.
  - **Focus** moves to the reading when it arrives, to the progress heading when the wish is taken, and to the drafts (`#drafts`, the wish's heading) after the reload.
- **The gold take:** the one new animation that earns gold. On a successful take, a 3 px `--gold-line` line under the reading fills once from the left: `transform: scaleX(0 to 1)`, `transform-origin: left`, 640 ms, `--ease-out`. Under reduced motion it just appears; a page reloaded while the drafts render draws it already filled. No other new gold.
- **The visitors' lane** is drawn in the tab, beneath the canonical graph, as a lane opened at n010 (a fork's rail, its totals "Visitors", its note "Wishes from the room, after n010"). `layoutTab` takes the visitor wishes as an option and moves the trunk-branch visitor nodes onto that lane before drawing, so the replay's tab is byte for byte unchanged (the golden SVGs).
  - Each visitor wish is an **ink tile** with its number (`v1`, not `v001`), not a thumbnail: its first frame is n010's, so a picture would repeat. A promoted wish carries a small corner mark and "as n011"; a wish whose drafts are still rendering is a dashed outline that says "drafting" and holds no words (another visitor's words are shown only once their drafts are ready).
  - Visitor forks (`vb1`, ...) drop below the lane from the wish they contradict and stop their prices, as in sub-plan C. The row tab is drawn at a fixed scale (`fixedScale`: the whole drawing in the 1440 box when it fits, never below 85%), with no inline style; a long lane scrolls sideways in its card, opened with the lane's first wishes in view.
  - Keys: from n010, Down in the row (Right in the column) enters the lane; Left and Right walk it; Up returns.
- **The player on a visitor wish:** wished is 2 s and billed 3 s. The scrubber spans the longer clip, the billed clip is the master, and the shorter one holds its last frame (a clip that has ended is never started again). The gold tick sits at the reading's `at_seconds` on that range. The poster is n010's still (`/world/stills/n010-start.webp`, both drafts start from it). A draft with no clip (failed, or rendering) says so in plain words under its caption, and the draft that did render plays under the browser's own controls.
- **The bill, the reading, provenance:** the bill is the lane's ledger at that wish; the reading is the arbiter's words as written, with the two fields and the verdict (no reasoning or quoted words); provenance shows "Draft from the room", the seconds and the credits, with no task ids, seeds or hashes. Geist Mono stays for identifiers only.
- **No inline anything:** the room's policy is `default-src 'none'`, `script-src 'self'`, `style-src 'self'`, `connect-src 'self'`, `media-src https://media.studionephele.com`, `font-src 'self'`, no `'unsafe-inline'`. The build emits every script and style as a file (`inlineStylesheets: 'never'`, `assetsInlineLimit: 0`), and the two head restorations (theme, plain words) are one linked file, `public/boot.js`. The plain-words band's first-paint place is a CSS-shown shell, not an inline script.

## The line art test page (`/does-line-art-hide-less`, P62 Phase 7)

Set on 19 Dec 2026 by the P62 Phase 7 controller. The page sits on this design system as a second page in the app. It deals no new style: tokens, type, the shell, the top bar, the footer, the plain-words layer and the theme are all the replay's. Its words are `docs/p62-page-copy.md`, set exactly.

### The screen's question and finding

- **Question:** does a line drawing show more unasked changes than a painted or a photographic picture of the same yard?
- **Finding** (under the h1, FINDINGS §1, verbatim): "Not shown at ten wishes." and the two sentences after it in the copy deck.
- **Most frequent job:** compare one wish across the five first frames. The primary action is per row, "Play the row", which plays the five clips of that wish together in their cells.

### The idea

**On this page, the seed becomes the switch.** The result turned on the seed: the painted look's two seeds differed by 10 unasked things, more than any two looks did. The one live thing is the Seed 1 / Seed 2 switch in the seed bar, which sticks at the top of the grid while the grid is in view, beside that seed's five totals, so cause and effect are on screen together (critique, 19 Dec). It swaps every still and every count on the grid, and the totals row under it, so the reader rolls the dice and watches the counts move more along a column than across a row. The totals row keeps a second line, "Both seeds", which does not move: that is what the verdicts were run on.

### Blocks, in reading order

1. **Top bar:** the replay's, with one new link, "Line art test", after "Replay" (current on this page). The replay's own bar gets the same link; nothing else on the replay changes.
2. **Title row:** h1, the finding line, the plain-words invite and a "What we learned ↓" link. **The seed bar** opens the grid section and sticks (top 0, on the ground colour) while the grid is in view: the seed switch, a two-option segmented control (32 px, square, 1 px `--control` border as the theme toggle; the chosen option filled near-black on paper, paper on ink in dark). `aria-pressed` on each option. The choice is held in the URL (`?seed=2`; 1 is the default and is not written).
3. **The grid** (h2 and its line). A real `<table>` with a caption for screen readers:
   - **Columns:** a row-label column (200 px at 1440), the five looks at equal width, then a 16 px gap and the "P02 as shipped" column at the same width on the `--surface` step, so the shipped column reads as beside the test, not in it.
   - **Head:** two rows. The look's name (14/600) and its first-frame words (12, `--muted`, two lines at most). Then the **first-frame row**: each look's own first frame as a 16:9 still, the variable the test changes, set once at the top. The shipped column's first-frame cell shows "chained" in muted text.
   - **Body:** ten wish rows. The row label is the wish id in tabular figures and the wish's words (14/600, up to two lines, then cut with an ellipsis; the full words in the DOM). Each cell holds the clip's **last frame** as a 16:9 still (the end is where the changes are), and under it the count, "1.5 unasked" in tabular figures; a zero is set in `--muted`.
   - **Totals:** "Unasked, this seed" (moves with the switch) and "Both seeds" (the arm's M1 sum from FINDINGS §5).
   - **Play the row:** a 32 px control in the row label. It swaps the five stills for their clips (muted, `playsinline`, preload none until pressed), starts them together, and leaves each on its last frame. Space on a focused row does the same.
   - **Opening a clip:** a click or Enter on a cell opens the in-place viewer. The opened cell is ringed in `--gold-line` (the keeper loop, as the replay's selected wish) while the viewer is open and after it closes, until another is opened.
4. **The in-place viewer:** a modal `<dialog>` (the replay's MgZoom rule: Escape, Close or a press outside shuts it; the cell is a real link to the clip file without script). Inside:
   - the clip at 16:9, up to 960 px wide, with the browser's controls;
   - the **First frame** and **Last frame** side by side under it, with the counters' events pinned on them: each event a numbered 20 px dot at the centre of its ninth of the frame (rows A to C top to bottom, columns 1 to 3 left to right; a "whole" event sits at the top edge). Unasked: a filled ink dot with paper figures. Asked: a hollow ink ring. Added events are pinned on the last frame, removed on the first, altered on both. Several in one ninth cluster in a row from its centre, never overlapping;
   - the two counters' lists beside the frames at 1100 and up (below them on smaller screens), numbered to match the pins, Opus's numbers plain and Fable's with a small "F" before the figure so the pins of the two counters never share a label;
   - keys: ← → another look in the same wish, ↑ ↓ another wish in the same look; the viewer's address is `#<wish>-<arm>-<seed>` so a clip can be linked.
5. **What the test said:** the verdict tables as real `<table>`s (lines allowed: they are tables), the M2 table in a `<details>`. The arm codes in FINDINGS' tables stay as written. The h3 subsections follow the copy deck.
6. **The blue strokes:** a figure of one wish's Guides and Scrambled clips (first and last frame each, four stills in a row at 1440, two by two below 960), then the M4 table.
7. **What we learned:** a two-thirds and one-third split. Left, the seven items in the full ink at 16 px, each with its bold first sentence. Right, the seed-swing figure: three horizontal bars on one shared scale in ink (no gold; it is not a selection), labelled at their ends in tabular figures, with its caption. It sticks beside the items at 1100 and up.
8. **Footer:** the replay's footer component with this page's credit lines.

### Layout by width

- **1100 and wider:** the grid as above, across the 1208 column. All sections full column width except "What we learned".
- **960 to 1099:** the same grid; the row label narrows to 160 px and the wish words to one line.
- **Below 960: one wish at a time.** The table becomes a single-wish view: a sticky row with the wish picker (‹ and › buttons, 44 px, around the wish id and its words) and the seed switch, then a look switcher of six buttons (Line art, Painted, Photo, Guides, Scrambled, P02; two rows of three at 390), each carrying its look's last-frame thumbnail and count, so the looks can be compared at a glance. One clip large, with its count, and the viewer's content (frames with pins, both lists) inline under it, no dialog. The seed switch stays in the title row. The totals row becomes a small five-row table under the clip.
- **Verdict tables at 640 and below:** each row restacks as a block (the comparison as its title, then label and value pairs from `data-label`), both tables.
- **Prose** is capped at about 68 characters a line at every width; nothing on the page is set below 12 px; headings and paragraphs use `text-wrap: pretty`.
- **At 390:** page margin 16; in "What we learned" the seed-swing figure sits straight after item 2; the viewer content stacks; no sideways scroll at 390, 360 or 320, layer on or off.

### Tokens, gold and motion

- No new tokens. Gold marks only the opened cell's loop and the focus ring. The pins are ink. Pencil blue is the plain-words layer only.
- Motion is feedback only (160 ms, the explorer's ease). The seed switch cuts between the two seeds with no fade (review-animations, 19 Dec: it is flipped back and forth to compare, like a blink comparator, and a fade smears the change); the viewer opens with opacity and a scale from 0.98 (200 ms, `--ease-out`), instant under reduced motion.

### Data and media

- **Data:** `web/scripts/build-p62.mjs` writes `web/src/data/p62.json` from the P62 records (the clip list, the key, both counters' inspect counts, the M4 fates, the shipped column's clip list). The page renders from it; it fetches nothing.
- **Stills:** first and last frames as WebP at 384 and 768 px wide in `web/public/p62/`.
- **Clips:** web copies (960×540, H.264, no audio, faststart) on the media host under `onewishdubplate/p62/clips/<arm>/<wish>-seed<seed>.mp4`, listed with their sha256 in MEDIA.md. The full-size originals are in the repo under `p62/runs/clips/`.

### Checks this page must pass

- Every "verbatim from FINDINGS" string in the copy deck occurs in `p62/FINDINGS.md` (a test).
- The grid's sums equal FINDINGS: per arm and seed, §3's first-seed-minus-second differences; per arm, §5's M1 sums; the shipped column, §8's 12 (a test).
- Every number in the plain text occurs in FINDINGS; the plain-words checks of the replay apply to this page's layer (reading level, jargon, keyboard, no overflow, layer-off round trip).
- `inspect.mjs --app` 0 FAIL at 1440, 768 and 390; light and dark AA; console clean; the banned scan exit 0 on the built page; `break-ui`'s worst case (a wish of 500 characters, a clip with 14 events in one ninth, a missing clip, a zero row).
