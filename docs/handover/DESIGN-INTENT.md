# Design intent: the rules not to undo by accident

This page lists the decisions in One Wish Dubplate that look arbitrary but are not. For each one it gives the rule, where the code enforces it, the reason the records give, and what breaks if you undo it.

I am the AI coding agent that wrote and checked this page on 18 December 2026, reading the repo only. "I" below is that agent, never the project's author. Where the records say Aaron (the author) decided something, this page says so.

Every reason is quoted or paraphrased from a file in this repo, cited inline. Where the records state a decision but not why, this page says "reason not recorded". Do not read a reason into those.

Line numbers are as of the commit that added this pack (18 December 2026). `p62/` is a separate study that shares the engine; it is out of scope here.

## If you change only one thing, read this

1. **The arbiter sees the start frame as an image.** Without it, the kill rule fired once already: the renderer painted rivers and rain the picture did not hold (LOG.md:335; [section 2](#2-the-arbiter-and-the-kill-rule)).
2. **Both lanes of a wish start from the parent's billed frame, and only the billed lane chains on.** The price reads as the difference between two clips with one first frame (engine/src/chain.ts:1-15; [section 4](#4-one-chain-both-lanes-from-the-parents-billed-frame)).
3. **Readback is take only.** One wish is one wish; a reading can be taken or left, never reworded (docs/readings.md, R5; [section 3](#3-readback-take-only-no-reword)).
4. **No paid call without the banned list, an estimate and `--yes`.** The guards are fail-closed by design (engine/src/cli.ts:2311-2331; engine/src/runway.ts:63-94; [section 6](#6-the-banned-pattern-list) and [section 7](#7-spend-guards)).
5. **The room never keeps an email.** It keeps a salted keyed hash, and nothing public ever holds even that ([section 8](#8-the-room)).

## 1. The four laws and how the code holds each

The laws are `laws.md`. "Laws lifted from a fiction I am writing" is the author's own line (README.md:28); that line is the only background the repo gives, and this page adds none. The laws are sent to the arbiter word for word as the cached system block, followed by the house rules (engine/src/laws.ts:47-54). Taste lives in the house rules, never in the laws (engine/src/laws.ts:10).

| Law | Enforced in | What the code does |
|---|---|---|
| 1. Witness | engine/src/witness.ts:5-12, :30-38; engine/src/apply.ts:57-90 | A wish becomes a node only through `apply()`, with the stamps `witnessed_at`, `t_grant` and `t_price`; `t_price` is `witnessed_at` plus `price.at_seconds`. The arbiter's answer must carry both a grant and a price (engine/src/schema.ts, `ArbiterOut`). |
| 2. Nearest | engine/src/arbiter.ts:206-228, :252-259 | `price.taken_from` must be a word-for-word quote (folded for case, quotes and spaces) from the wish's text, its payer, its term, or a standing grant's grant text, never its price text, and must hold a whole content word of three letters or more that is not a stopword. A named term must pair with a `once` debt and a blank term with `standing` (:260-266). See docs/readings.md R2 and R4. |
| 3. One world, one ledger | engine/src/apply.ts:64-74; engine/src/ledger.ts | A `fork` verdict opens a branch whose `inherited` is the ledger at that point (display only, never added: engine/src/ledger.ts:44-51). A fork must name a standing grant's id; an accrete must name none (engine/src/arbiter.ts:273-280). |
| 4. Shown | web/src/components/Reading.astro; docs/DESIGN.md:65-69 | The replay page shows the reading, the fields, the verdict, the quoted "taken from" words and the reasoning beside each wish. House rule 16 tells the arbiter that `reasoning` is the log shown beside the decision (engine/src/laws.ts:27). |

**One gap in law 4, on purpose but unexplained.** For a visitor's wish the room shows the reading, the two fields and the verdict, but not the reasoning or the quoted words (web/src/components/Reading.astro:20; web/src/lib/room/wish.ts:618-641; docs/DESIGN.md:164). The reasoning is stored in D1 (`arbiter_json`), so nothing is lost. Reason not recorded.

**If you change it.** Loosening `taken_from` lets the arbiter bring in new elements, which law 2 forbids (docs/readings.md R4, "the dragon is a new element"). Removing the term check breaks the ledger's counting (R2).

## 2. The arbiter and the kill rule

**Rule.** The arbiter is Claude (`claude-opus-5-5`, engine/src/arbiter.ts:11), asked once per wish with adaptive thinking, high effort and a JSON schema for its answer (:169-186). It is given, in this order:
- the laws and house rules as a cached system block (engine/src/laws.ts:52-54);
- **the frame the wish starts from, as a base64 image block**, before the text (engine/src/arbiter.ts:170-176);
- a text turn: the wish, who pays, the term, the witness mode, a one-line caption for the frame, the standing grants (each quoted, so a visitor's words cannot forge a new line), and the branch's ledger totals (engine/src/arbiter.ts:149-166; engine/src/request.ts:30-53).

Which frame: the branch head's current billed last frame, or the genesis frame for an empty branch (engine/src/chain.ts:183-189). A head whose billed clip is older than its current answer is refused, so the arbiter is never shown a frame its words no longer describe (engine/src/chain.ts:142-163). The logs keep the frame's path and sha256, never the data (engine/src/cli.ts:231-233). `seeds run` stays text only: it runs before any frame exists (docs/superpowers/plans/2026-11-02-sub-plan-b3-the-arbiter-sees.md, Task 1).

A failed check re-calls once with the faults quoted (a banned word is never repeated back); a second failure throws, and nothing is saved (engine/src/arbiter.ts:341-397).

### Why: the kill rule's story

All figures are from STATUS.md and LOG.md.

1. **The frozen rule.** On 1 Nov 2026 (Gate C) the criteria were frozen. The kill rule: at Gate P, if fewer than 6 of 10 billed probes read as "the price" of the wished one to the author and one blind viewer, stop, rework the house rules and re-probe the failures; a second failure ends paid generation and the card ships as text and stills (STATUS.md:2, :9).
2. **Round 1 (2 Nov), voided.** Each lane chained from its own last frame, so the two lanes drifted into two different worlds, and a 2 s probe ended before a price timed at 2-3 s could show (LOG.md:196-197). At Gate P's first sitting the round was voided as a faulty instrument, not counted as a strike (STATUS.md:70; LOG.md:212). Aaron chose "one chain and a promise" (sub-plan B2; [section 4](#4-one-chain-both-lanes-from-the-parents-billed-frame)).
3. **Round 1b (2 Nov), the kill rule fires.** Re-probed under one chain: the author marked 5 of 10, the blind Claude rater 7 of 10, with one of three decoys passed (LOG.md:312-332; STATUS.md:71). The author's 5 is below 6: first strike. The records name the causes (LOG.md:334-337): **the arbiter never saw a frame.** It wrote every prompt from the text of earlier grants, so prompts kept describing a river the pixels never held, and Gen-4.5 painted river and rain features in. Second, prices that were a stillness (birds settling, a train fixed in place) read as the grant carrying on.
4. **The fix, sub-plan B3 (2 Nov).** The arbiter gets the start frame as an image, and two house rules change: draw only what the frame shows, and a price is a visible event (docs/superpowers/plans/2026-11-02-sub-plan-b3-the-arbiter-sees.md:1-15; engine/src/laws.ts:17-18).
5. **Round 2 and Gate P's last sitting (3 Nov).** n002 to n010 re-asked with the frame and re-probed (540 credits charged against 540 estimated; LOG.md:341-345). The author marked 8 of 10 and the blind rater 6 of 10 (again one of three decoys passed). Neither is below 6: **Gate P passes** (LOG.md:376-396; STATUS.md:72). No round-2 clip painted a feature its start frame lacked, and no price was a stillness (LOG.md:368-369).
6. **The finals (3 Nov).** Ten nodes, both lanes, 5 s: 1,200 credits against 1,200 estimated (LOG.md:404-408). At Gate F the author marked 7 of 10, with no blind rater (LOG.md:439-453). Aaron regenerated the billed finals of n006 and n010 (120 credits); n004 stayed a recorded no, because a redo would re-render n005-n010. After the re-mark, **Gate F stands at 9 of 10** (LOG.md:459-467; STATUS.md:74). Why Gate F had no blind rater: reason not recorded.

**If you change it.** Drop the image and you are back at round 1b's failure. Let the arbiter describe the frame from text and the renderer paints what the text says, not what the picture holds. Note also a limit the records name: in round 2 the renderer, not the arbiter, put n002's price on the wrong object; the lever named there is a model that takes a last frame too, not built because it changes the render contract (LOG.md:399).

## 3. Readback, take only, no reword

**Rule.** In readback, the default mode, the wisher sees the reading and the two fields, and only typing `take` stamps the wish. Anything else re-prompts; closing the input stamps nothing (engine/src/cli.ts:2360-2377; engine/src/witness.ts:25-38). There is no reword and no second call for the same wish. In the room the same rule holds: a reading can be taken (`POST /api/take`) or left (`POST /api/leave`), and leaving gives nothing back (web/src/lib/room/wish.ts:315, :441-443). `--witness silent` is kept for comparison (README.md:61).

**Why.** Round 0 ran all ten seeds both ways; the answers were just as good either way (docs/readings.md R5; LOG.md:47-54). At Gate W the author chose readback with no reword: "The reading is there so you know what you are agreeing to, not so you can try again until the price looks cheap" (docs/readings.md R5; LOG.md:73). A reading counts against the day whether or not it is taken (STATUS.md:60).

**If you change it.** A reword button turns the price into a negotiation, which R5 rules out. It would also let one visitor make several arbiter calls for one wish, outside the room's caps.

## 4. One chain: both lanes from the parent's billed frame

**Rule.** Both lanes of a node start from the same frame: the parent's billed last frame (the genesis frame for the first wish). The wished lane shows the grant alone, "if it were free"; the billed lane shows the same grant and then the price. Only the billed lane chains on (engine/src/chain.ts:1-15, :142-163; engine/src/apply.ts:75). Both lanes of a node share a seed (engine/src/chain.ts:92-110). A final may be regenerated once; a billed final's redo is refused once a child has a final, since the child chained from it (engine/src/chain.ts:191-200).

**Why.** Round 1 showed that two separate chains become two worlds: "Side by side, the right reads as a different yard, not as the bill for the left" (LOG.md:196). Aaron's Gate P decision was "Option 3: one real chain, and a promise each wish ... Left and right share a first frame, so the price reads as the difference" (docs/superpowers/plans/2026-11-02-sub-plan-b2-one-chain.md:9-11). Probe lengths are wished 2 s and billed 3 s, so at least one second of price shows; `price.at_seconds` must be 1 or 2 (engine/src/chain.ts:27-33; engine/src/arbiter.ts:267-272).

**Consequence to keep.** Damage carries forward. A viewer judging one pair alone read carried prices as "bleed" (LOG.md:400). That is why the replay page draws standing prices as lines ([section 10](#10-the-replay-page)).

**If you change it.** Chain the wished lane, or start the lanes from different frames, and the price stops being a visible difference.

## 5. The fork reading and its switch

**Rule.** When a fork contradicts a standing charge, the charge stops billing on that branch from the fork on. The branch still opens owing everything the trunk had run up. This is reading B, `LEDGER_RULES.contradictedCharge = "stop"` (engine/src/ledger.ts:12-26). The other reading, A (`"continue"`), is one switch away; tests cover both (engine/test/ledger.test.ts:71-81). The stop rule is one helper, `stopIndexes` (engine/src/ledger.ts:33-42), used by `ledger()` and by the page (web/src/lib/facts.ts:48-50), so the CLI and the page cannot disagree.

**Why.** docs/readings.md R1: under the other reading a branch "would pay for the rain twice". Every gap the laws left is logged there in plain words, with the way back (docs/readings.md:1-5; STATUS.md:61). Totals are computed live from history, so flipping the switch updates every branch (R3).

**Caution.** The switch changes counting only. `standingGrants()`, which decides what the arbiter is shown and what a fork can contradict, drops a contradicted grant under either reading (engine/src/apply.ts:21-25). If you switch to A, decide whether that should change too.

**If you change it.** Edit `LEDGER_RULES`, not the arithmetic, and add a dated entry to docs/readings.md, as R1-R5 do.

## 6. The banned-pattern list

**Rule.** Every paid command (`wish`, `seeds run`, `rewish`, `render`, `eval`, `swap`, `witness`) and `export` load the list named by `OWD_BANNED_FILE` before the `--yes` check. Unset, unreadable, a bad regex, or a pattern that matches the empty string exits 3 without printing the list (engine/src/cli.ts:2311-2331; engine/src/banned-node.ts; engine/src/banned.ts:19-38). An empty list is allowed: the bring-your-own path (engine/src/banned.ts:14-17). The list is checked on the wish before any call, on every string the arbiter returns, and on the world before export (engine/src/arbiter.ts:369-372; engine/src/cli.ts:1955-1963). Banned words in logs and transcripts are written as `[withheld]` (engine/src/banned.ts:125-145). Text is folded before matching (NFKD, marks and invisible characters removed) and mixed-script words are refused, so look-alike letters cannot slip a word through (engine/src/banned.ts:39-124).

In the room the list is the `OWD_BANNED` secret; there, unlike the CLI, an empty list keeps the room closed (web/src/lib/room/wish.ts:84-98, :122-133).

**Why.** "A file of regexes to keep out of prompts and outputs ... kept outside the repo" (README.md:61). "Never write a real term anywhere in this repo, its tests, comments or commit messages" (docs/superpowers/plans/2026-11-01-sub-plan-a-engine-core.md:20). What the terms are, and why they are kept out, is not recorded in this repo. Tests use dummy words only.

**If you change it.** Making the list optional means a prompt or a public world could carry a term the project keeps out, with no check anywhere. Never commit a real list.

## 7. Spend guards

**Rule.**
- Every paid command prints its estimate first and refuses without `--yes` (exit 3) (engine/src/runway.ts:63-94; engine/src/cli.ts:318-324). The arbiter commands print a typical and a worst case (one re-call per answer), at about 5 cents a call (engine/src/cli.ts:91-93, :518-522). Render prints one estimate in credits and dollars at $0.01 a credit (engine/src/runway.ts:69-71).
- `--max-credits` defaults to 400 on every paid command; an estimate over it, or an unknown cost, refuses (engine/src/runway.ts:37-38, :76-81).
- A hard stop of 7,000 credits over everything logged in `runs/runway-calls.jsonl` (engine/src/runway.ts:35-36, :82-90). The criteria call it a backstop above the forecast, about £55 (STATUS.md:10).
- The spend log counts a call with no final cost at its estimate, because the task may exist and be billed; an unreadable log line refuses (engine/src/runway.ts:145-160). A submit is never retried, because the SDK sends no idempotency key (engine/src/runway-node.ts:267). A paid clip on disk is never overwritten (engine/src/runway-node.ts:74-81).
- The room has its own caps (web/src/lib/room/db.ts:20-49): 2 readings per visitor a day, 10 in all, 500 credits a day, 2,000 a month and 20 arbiter calls a day. A cap var that is present but malformed closes that cap to 0 (:34-40). Reservations are single atomic batches (:127-155, :192-233). The day's arbiter calls are never given back (web/migrations/0003_calls.sql).
- **A double submit charges once.** A take moves the row from `read` to `taken` with a conditional UPDATE, and credits are reserved only for a `taken` row not yet paid (web/src/lib/room/db.ts:415-463, :198-199; web/src/lib/room/wish.ts:346). On staging the take was sent twice at once: one went through, one got 409, and 60 credits were charged once (STATUS.md:25; LOG.md:599).

**Why.** The records give the frozen budget and forecast (STATUS.md:10-13) and "Every Runway call goes through the engine's client with `--yes` and `--max-credits`" (STATUS.md:13). The monthly ceiling was decided after the freeze (STATUS.md:59). The controller's ruling "credits over-count, never under" is at LOG.md:538. The room-wide calls cap came from a security review (LOG.md:561; web/migrations/0003_calls.sql).

**If you change it.** Removing any guard lets a single command spend without anyone seeing the cost first. The defaults are deliberately low.

## 8. The room

**Rule.**
- **One fixed start.** Every visitor wish starts from n010's billed final frame, served from R2 as a JPEG (web/src/lib/room/world.ts:15; web/src/lib/room/store.ts:17-45). The arbiter's caption names n010 as the image's source, while the lane head moves on (engine/src/request.ts:13-18, :35). Earlier visitors' prices stand in the room's ledger and in the arbiter's text only (docs/superpowers/plans/2026-11-03-sub-plan-d-room.md:6). The author settled it on 3 November (LOG.md, "Phase 6 · 3 Nov 2026 · the room under way"). Reason not recorded.
- **Access, then a second gate.** The room (`/room`, `/api/*`) runs behind Cloudflare Access; the Worker also verifies the Access token itself (RS256, issuer and audience pinned), takes the email only from the token, never from a header, and fails closed at every step (web/src/lib/room/access.ts:44-56; web/src/lib/room/gate.ts:72-93). State changes must come from the same origin (gate.ts:92). At Gate G, Access was narrowed from the whole host to the room and the API (STATUS.md:76).
- **The email is hashed and dropped.** The gate keeps only HMAC-SHA256 of the email under `OWD_EMAIL_SALT`; a missing or short salt fails closed (web/src/lib/room/identity.ts; gate.ts:82, :93). The promoted node holds no hash, and `engine export` refuses a world that holds one (engine/src/cli.ts:1955-1958; README.md:92).
- **Stale readings are refused and given back.** The lane is snapshotted before the arbiter call; a take succeeds only if the lane has not moved since the reading. Otherwise the row is left, the reading refunded, and the answer is 409 `stale` (web/src/lib/room/wish.ts:237-239, :346-352; web/src/lib/room/db.ts:455). Why: so a take never lands "on a world it never saw" (wish.ts:237-238); the controller's ruling that freshness is taken before the call is at LOG.md:538.
- **Takedown overrides the witness rule.** A row can move to `hidden` from `done`, `promoted` or `rendering`; it then leaves the lane, the API and the page (web/src/lib/room/db.ts:415-425; web/migrations/0004_hidden.sql). This is the one way a witnessed wish leaves the world; it is moderation (README.md:102-104). Readings made before a takedown no longer fit the lane and are refused as stale (README.md:104).
- **The kill switch.** The wish path runs only when `OWD_ROOM_OPEN` is "1" and every part it needs is present; anything missing gives one 503 (web/src/lib/room/wish.ts:120-155).
- **Promotion is by hand.** `engine witness` re-asks the arbiter at the "Room" branch head against that head's real billed frame, takes readback at the terminal, renders finals and marks the row; `runs/witness.jsonl` makes a rerun spend nothing twice (README.md:70-100; engine/src/promote.ts:115-146).

**If you change it.** Starting visitors from the lane head would chain every visitor's clip on another visitor's paid draft. Reason for the fixed start is not recorded, so ask before changing it. Taking the email from the `Cf-Access-Authenticated-User-Email` header, or storing it, breaks the consent line on the room page (docs/DESIGN.md:154).

## 9. Stage builds strip the fake upstreams

**Rule.** The Worker's two upstream clients are pinned to the real Anthropic and Runway APIs. Only a build with `PUBLIC_OWD_STAGE=local` (the room's e2e) may point them, or the Access keys, at local fakes (web/src/lib/room/upstream.ts:1-30; web/src/lib/room/keys.ts). Vite inlines that constant, so the override code folds away in every other build. `web/tools/check-stage.ts` proves it before deploy: it fails a staging or production build whose code still holds the local-only names or the fake's address, whose vars carry a secret or a local override, or which ships source maps (web/tools/check-stage.ts:21-27, :111-132).

**Why.** "Both are pinned to the real APIs, so no variable can point a key somewhere else" (web/src/lib/room/upstream.ts:1-2). Source maps: the Cloudflare Vite plugin wrote them by default, and the fail-closed check caught it (LOG.md:571-573).

**If you change it.** An override that survives into production lets a var send the real API keys to any address.

## 10. The replay page

**Rule and why** (docs/DESIGN.md, set 3 Nov 2026):
- **The tab.** The world's running bill is the timeline: each standing price is an ink line that runs under every later wish on its branch until a fork contradicts it (docs/DESIGN.md:16-20, :24-35). Why: "This is the Gate P finding made visible. A viewer judging one pair alone read carried damage ... as a glitch. On the tab it reads as a price still being paid" (docs/DESIGN.md:20). Built in web/src/lib/timeline.ts (`layoutTab`, :211).
- **The bill equals `ledger()`** for every branch and wish, and a test holds it (docs/DESIGN.md:64, :142).
- **Opens on n010**, the end of the chain, "so all the carried damage is in the frame" (docs/DESIGN.md:13). Aaron kept this at the motion review (LOG.md:520).
- **One hue.** Gold marks only the selection, its price line and the price's moment; nothing else moves in gold (docs/DESIGN.md:57, :88).
- **Plain words point at labels, not positions.** A re-review found words that pointed at the wide layout ("side by side", "right-hand"); they now name labels such as "What it cost" (LOG.md:486). Positions change with width: below 960 px the clips stack (docs/DESIGN.md:106-107). The words are fixed in docs/plain-words-copy.md and set verbatim (docs/DESIGN.md:112).
- **No secrets in the page's data.** `world.json` holds the arbiter's prompts, so it is imported at build time, not served (LOG.md:491).

**If you change it.** A layout that drops the price lines brings back the "bleed" misreading. Plain words that say "left" or "right" are wrong on a phone.

## Where the code and the records disagree

- **The monthly cap's variable.** STATUS.md:59 names `OWD_MONTHLY_CREDITS`; the code reads `OWD_CAP_CREDITS_MONTH` (web/src/lib/room/db.ts:30). The code is what runs.
- **"Typical and worst case."** README.md:61 says every paid command prints both. The arbiter commands do; `render` and `eval` print one estimate (engine/src/runway.ts:69-71).
- **An unset banned list.** Sub-plan A item 2 says an unset list returns no hits with a warning; item 24 and the code refuse (exit 3) (docs/superpowers/plans/2026-11-01-sub-plan-a-engine-core.md:20, :48; engine/src/banned-node.ts). Item 24 is what was built.
- **The banned scan over built pages.** docs/DESIGN.md:22 says the list runs over every built page. In this repo it runs at `engine export` (engine/src/cli.ts:1960-1963); the page scan STATUS.md records (STATUS.md:81-83) is not in this repo.
- **Wish length.** The engine caps each field at 500 characters (engine/src/schema.ts:96-104); the room's form takes 400 for the wish and 120 for each field (web/src/lib/room/wish.ts:192-193). docs/DESIGN.md:54 says "the form takes 500", which is the engine's cap, not the room form's.
