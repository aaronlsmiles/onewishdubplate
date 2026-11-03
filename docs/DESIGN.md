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

This is a branching SVG across the column, about 240 px tall at 1440.
- **Trunk:** runs left to right.
- **Forks:** drop into lanes below at their `from_node`. b1 opens at n005; b2 and b3 open at n007.
- **Each wish:** a 96 × 54 thumbnail of its billed last frame, with the wish's number under it.
- **Under the thumbnails:** one 2 px ink line per standing price, starting at its wish and ending where a fork contradicts it. It ends in a short tick with the word "stopped" in grey.
- **Column totals:** the number of lines crossing a column is that wish's standing count. At each branch's end, its totals (wishes, standing, charge-wishes, credits) are set in tabular figures.
- **Selection:** the selected wish is circled in `--gold-line`, the explorer's grease-pencil keeper loop, and its own price line turns gold.

Everything else stays ink and grey. Clicking a wish selects it; the arrow keys walk the chain, and Up and Down change lane at a fork.

## Blocks, in reading order

1. **Top bar:** 48 px, on the ground. It holds:
   - the mark: a 16 px square frame with a gold loop, the explorer's mark with the frame split in two, for promise and bill;
   - the wordmark "One Wish Dubplate";
   - links: Replay (current), Essay and Code (each appears only once it is live);
   - the theme toggle.

   On the phone, the links fold into a menu sheet.
2. **Title row:**
   - h1 "One Wish Dubplate", 24/600;
   - the finding line;
   - the plain-words invite (blue pencil, as on the explorer);
   - on the right, the primary "Play the chain": near-black, square, 32 px.
3. **The tab:** the full column width.
4. **The wish:** a two-thirds and one-third split.
   - **Left (two-thirds): the player.**
     - Heading: the wish's words as an h2 ("Let me stay here."), with its branch and verdict in grey.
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

   Ids and hashes are set in Geist Mono; nothing else is.

The film and the essay are linked from the title row once they are live. Gate marks and rater results stay in the process log, not on this page.

## Tokens

The explorer's tokens are taken unchanged: ground `#e2e2de` paper / `#1c1915` ink; surface, raised, border, rule, control, text, muted, faint and context; gold `#c4922a` and gold-line `#9a6a12` (light), gold `#d6a43c` (dark), with on-gold ink. The pencil wash, pencil and pencil-ink are for plain words only.

- **Gold** marks one meaning: the selected wish, its price line, and the moment the price takes hold. Nothing else is gold.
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
- **Motion:** feedback only, with the explorer's ease (160 ms). The one gold flash at the price's moment is a status change, not an entrance. `prefers-reduced-motion` makes it a plain fill.
- **Focus:** a 3 px `--gold-line` outline with a 2 px offset.

## The phone (390)

- The tab turns vertical: the trunk runs top to bottom down the left edge, forks indent to the right at their wish, and price lines run down beside it. It scrolls with the page, and there's no horizontal scroll.
- Selecting a wish opens it in place. The clips stack, promise above bill, each full width, under one scrubber. Then come the bill, the reading and the provenance.
- "Play the chain" stays in the title row.

## Plain-words layer (5.4)

The layer is the same component and look as the explorer and studionephele.com; `?plain=1` travels on links.
- **The invite:** under the finding.
- **Three chapter bands:**
  - what a wish is;
  - what the price is;
  - what a fork is: the pile story in the plan.
- **Notes pinned:**
  - at the bill panel: what "standing" and "charge-wishes" mean;
  - at the first fork on the tab: why a contradicted price stops there.

The words are Opus · high, main session. The checks from `docs/plain-words.md` run as tests.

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
