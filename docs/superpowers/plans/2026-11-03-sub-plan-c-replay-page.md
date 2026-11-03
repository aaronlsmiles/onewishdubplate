# Sub-plan C: the replay page (task 5.3, 3 Nov 2026)

**Goal.** The public replay page at `/`, built from `world.json` alone, as `docs/DESIGN.md` sets it. Its order:
1. the title row and its computed finding;
2. the tab, the branching bill and the signature element;
3. the selected wish: promise beside bill, the bill panel, the reading and provenance.

No fetch to any API; static output.

**Base.** Task 5.2's scaffold (`web/`: Astro + the Cloudflare adapter, tokens, shell, vitest, Playwright).

**Run:** Sonnet 5.5 · high · subagent, one task at a time with a commit each. One spec reviewer and one quality reviewer then read all six tasks together; the fixes follow, then a re-review.

**Rules for every task:**
- `npm test`, `npm run check`, the root lint and `npm run build -w web` pass.
- The P02 scan exits 0: `OWD_BANNED_FILE=tools/p02-banned.txt tools/p02-scan.sh prototypes/onewishdubplate`. Count its hits only; never print them.
- No paid calls, no deploy.

## Departures from the plan's 5.3 text, settled here

- **The bill starts with the promise.** The plan's "the right one started `at_seconds` later" predates one chain (sub-plan B2). Both clips now start from the same frame at the same moment. The price takes hold at `price.at_seconds` inside the bill, and a gold tick on the shared scrubber marks it.
- **"Opens owing" is computed live.** A branch's stored `inherited` was snapshotted when its fork was made, before any clip existed, so its credits read 0. The engine documents it as display-only and never adds it into the ledger. The page computes the row as `ledgerAt(parentBranch, from_node)` from the live world instead.
- **What credits count.** `nodeCredits` sums every probe and final on both lanes, regenerations and voided rounds included. The panel labels the figure "Runway credits on this branch's clips, every take included".

## Task C1: data and media

Files: `web/scripts/build-world.mjs`; generated `web/public/world/` (committed, so the build never needs the gitignored frames).

- Run `npm run engine -- export` (with `OWD_BANNED_FILE` set). It writes `world.json` and the frame PNGs to `web/public/world/`.
- Convert every frame to WebP with ffmpeg:
  - thumbnails at 192×108 (shown at 96×54);
  - posters at 960 wide;
  - quality about 80.
- Delete the PNGs from `public/world` once converted.
- `web/src/lib/media.ts`: `clipUrl(path)` returns `https://media.studionephele.com/onewishdubplate/v1/clips/<basename>`. The page uses each lane's current `final` only. `MEDIA_BASE` is one constant.
- Tests:
  - every current final has a clip URL whose key is in `MEDIA.md`'s R2 table;
  - every node has a thumbnail and a poster file.

## Task C2: `ledgerAt` and the facts

Files: `web/src/lib/facts.ts` and its tests.

- Import `ledger`, `history` and the types from the engine workspace; one source of truth, no copy of the arithmetic. If the engine package doesn't export them for the web workspace, add the export there and say so.
- `ledgerAt(world, branchId, nodeId)` gives the totals for the branch's history cut at `nodeId`, with nodeId included. It is pure. Build it by running `ledger()` over a world truncated to that history, so the rules (reading B) apply unchanged.
- `standingAt(world, branchId, nodeId)` lists the standing prices still billing at that wish: node id, wish text, price text, and the node where each stopped, if any. Its length equals `ledgerAt(...).standing`.
- `finding(world)`: "Seven wishes on the trunk: 6 prices still standing, billed 17 times." Build the sentence from `ledger(world, "trunk")`. The count that opens the sentence is a word up to ten (and a figure above); the figures after the colon stay figures.
- Tests:
  - for every branch, `ledgerAt(head) === ledger(world, branch)`;
  - for every branch with `from_node`, the opens-owing row is `ledgerAt(parent, from_node)`;
  - `standingAt` agrees with `standing` at every node;
  - the finding equals the CLI's `ledger` figures. Run against the real exported world, and against a small fixture with two forks and a contradicted charge.

## Task C3: the tab (`timeline.ts`)

Files: `web/src/lib/timeline.ts` (pure layout to SVG markup), `web/src/components/Tab.astro` and the client script.

- **Layout** is a pure function `layoutTab(world, {orientation: "row"|"column"})` returning positions:
  - the trunk runs left to right, and each fork's lane drops below its `from_node`. In the real world b1 drops at n005, and b2 and b3 at n007; order lanes by fork position, then id;
  - each node is a 96×54 thumbnail with its number;
  - one 2 px line per standing price, from its node to the branch's end. Under reading B it stops at the contradicting fork's wish and ends in a short tick with "stopped" in grey;
  - at each branch's end, its totals.

  On the phone the column orientation runs the trunk top to bottom, with forks indented.
- **Rendering:** SVG with `role="group"` and an accessible name.
  - each node is a focusable element (`role="button"`, `aria-pressed`, an `aria-label` of the wish's words and its branch);
  - the selected node gets the gold-line loop, and its own price line turns gold;
  - no colour on anything else.
- **Keys:** the left and right arrows walk along a branch; up and down change lane at a fork; Enter or Space select; Home and End go to the trunk's first and last wish.
- **Tests:**
  - a golden SVG for the real 10-node world (row and column);
  - the fixture's lanes and stopped ticks;
  - every node reachable by keys alone (unit-level on the key map).

## Task C4: the player (`player.ts`)

Files: `web/src/lib/player.ts`, `web/src/components/Player.astro`.

- **Clips:** two `<video>` elements, promise and bill, `muted playsinline preload="metadata"`, with posters from C1. Each is captioned "If it were free" and "What it cost". Above them, an h2 with the wish's words, then the branch and verdict in grey.
- **One scrubber drives both clips.** The bill follows the promise's `currentTime`, re-synced when drift exceeds 1/24 s. The scrubber's range is the shorter duration, 5 s for finals.
- **The gold tick** sits at `price.at_seconds`. When playback crosses it, the tick fills, and the page fires a `price-taken` event. The tab listens and flashes that wish's price line once. Under `prefers-reduced-motion` it just fills.
- **Keys:** Space plays and pauses; the comma and full-stop keys step 1/24 s; Home restarts.
- **Pure helpers, tested:**
  - `tickFraction(atSeconds, duration)`;
  - `needsResync(a, b)`;
  - `crossed(prev, now, at)`.

  Playwright checks that both clips start at 0 together and that the tick's x matches `at_seconds`.

## Task C5: the bill, the reading and provenance

Files: `web/src/components/Bill.astro`, `Reading.astro`, `Provenance.astro`.

- **The bill**, for the selected wish's branch up to that wish (`ledgerAt`):
  - wishes, standing, charge-wishes and credits, right-aligned in tabular figures, with the credits label from the departures above;
  - the standing prices as a list (wish number, wish words, up to two lines of price text);
  - on a fork's first wish, an "Opens owing" row with `ledgerAt(parent, from_node)`.
- **The reading:** the arbiter's own words, unedited.
  - the reading;
  - "Paid by" and "Term" with the fields;
  - the verdict, and the fork's parent when it contradicts;
  - "Taken from", with the quoted words marked in the wish text by a gold-line underline;
  - the reasoning.
- **Provenance:** a real table.
  - one row per lane: seconds, seed, Runway task id, credits, and the regeneration with its logged reason (from the spend log's reason, carried in `world.json` if present; otherwise from a small `regen-notes.json` written from LOG.md's Gate F section);
  - the clip's sha256 from MEDIA.md.

  Ids and hashes are in Geist Mono and nothing else is.
- **Tests:**
  - the bill's figures equal `ledgerAt` for every node, rendered and read back from the DOM in Playwright;
  - the "Opens owing" row appears on n006, n008 and n009 only;
  - "Taken from" marks words that are in the wish.

## Task C6: the page, Play the chain, the phone

Files: `web/src/pages/index.astro` and the client state module.

- **State:** the selected node is in the URL (`?w=n010`, the default). `?plain=1` is reserved for 5.4 and must survive selection changes.
- **The title row:** h1, the finding from C2, and an empty slot for the 5.4 invite. On the right, "Play the chain", near-black, square, 32 px. It plays the trunk's wishes in order (n001 to n005, n007, n010): select, play both, and on end move to the next. Pressing it again, or pressing Escape, stops it.
- **Breakpoints:**
  - 1440: the centred 1208 px column, the tab across it, then the wish in a two-thirds and one-third split;
  - 768: the same, with the bill below the player;
  - 390: the column tab; selecting opens the wish in place, with the clips stacked and one scrubber. No horizontal scroll.
- **Checks**, all run and their results reported:
  - `inspect.mjs --app` on the built page at 1440, 768 and 390, light and dark: 0 FAIL. Any WARN kept gets a one-line reason. Mono is allowed for identifiers only; say so.
  - Playwright:
    - every node selectable by click and by keyboard alone;
    - the bill equals `ledgerAt` everywhere;
    - console clean;
    - no horizontal scroll at 390;
    - the theme toggle works.
  - The `p02-scan` on `web/dist`.
  - Screenshots at 1440 and 390, light and dark, into `web/shots/`, each looked at. Critique them with the app-screens §2.7 questions and write the critique in the report.

## Out of scope here

- 5.4, the plain-words layer: the words come from the main session.
- The film and the essay links: added when those are live.
- `noindex` stays until publication clearance; the deploy comes later.
- The room (Phase 6).

## After review (3 Nov 2026)

Two reviews (spec: compliant with fixes; quality: approve with fixes) and the controller's decisions changed the build as follows.

**Departures from the text above, now settled**
- **The tab below 1100 px is a column**, not the row. Its arrow keys swap (Up and Down walk along a branch, Left and Right change lane). From 641 px it is drawn wider (575, then 730) with the totals beside the wishes; 960 to 1099 is a list-detail layout (column tab left, the wish right); below 960 everything is full width.
- **Selecting a wish on the stacked layouts scrolls to it**, with a "Back to the tab" link (the wish cannot open inside one SVG). "Play the chain" scrolls to the player once as it starts.
- **Tab height:** about 380 px (440 with its card) at 1440, not 240: four lanes each hold a 54 px thumbnail. Each variant is drawn at its box's own width, so nothing is scaled down at 1440 or 390.
- **Thumbnails:** `cwebp` (this machine's ffmpeg has no libwebp). `world.json` lives in `src/data/` and is not served; the export goes to a gitignored folder first.
- **Engine exports:** `engine/package.json` exports `./ledger`, `./graph` and `./schema`, and `ledger.ts` exports `stopIndexes()`, the one stop rule used by `ledger()` and by the page.
- **`regen-notes.json`:** the logged Gate F reason without its prefix, first letter capitalised, replaces the world's missing record.
- **Gold:** the Taken-from underline is ink. Gold keeps the selected wish's loop, its own price line (and the 640 ms flash on it), the scrubber tick and its legend diamond, the focus ring and the brand mark. The selected thumbnail's frame is ink.
- **Dark `--control`** is `#857e73` (3:1 on the surface for non-text marks).
- **Row 2 of the wish at 1100+:** the reading with the provenance (the provenance moved out of its own full-width row so the two rows match in height).

**Fixes made**
- One stop rule (engine helper), with a test tying charge-wishes and the standing ids to it at every node of every branch.
- Standing prices: two lines each at every width (motion review, 3 Nov), a control that selects the wish. Provenance: no note about the mono face; the regeneration count is printed as it is.
- Stopped labels sit left of their stub; lane notes are two lines and stop before the rail; a test checks no two labels overlap and none touches a wish, including a fork that opens at column 1 or 2. The number moved inside the thumbnail so the loop never crosses text (a test samples the loop at every tab width).
- Player: native controls without script; keys act only while focus is inside the player; the readout is a span, and the range carries `aria-valuetext`; a stalled clip holds the other; the resync waits while a clip is seeking; a failed clip shows one line and Play is off; the first paint of a `?w=` link is on that wish.
- Page: the top bar sits on the page's column; the favicon is this app's own mark.
- Tests: a local fixture clip stands in for the media host (one live smoke test keeps the real one); the specs parse the world with the engine's schema; the Tab key reaches the tab; the second press of Play the chain stops it; the flash class is set on the price-taken event; a fork's first wish shows "Opens owing" and its second does not (fixture).
