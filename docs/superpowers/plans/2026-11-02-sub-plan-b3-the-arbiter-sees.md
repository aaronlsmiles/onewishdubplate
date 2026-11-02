# Sub-plan B3: the arbiter sees the frame (after the first strike, 2 Nov 2026)

**Why.** Gate P (LOG.md, "Gate P · 2 Nov 2026"): the author marked 5 of 10 and the blind rater 7 of 10, so the kill rule fired. It is the first strike. The two causes:

1. **The arbiter has never seen a frame.** It writes prompts from the text of earlier grants. The billed chain's pixels never drew a clear river, but the prompts kept describing one, so Gen-4.5 painted in rivers and rain the frame lacked. The author read that as hallucination (n002, n003, n004, n006, n008).
2. **Prices that are a stillness don't read** (n005, the birds settle; n007, the train is fixed). They look like the grant carrying on.

**Aaron's decision (2 Nov):** rework, then the last round. A second failure ends paid generation, and the card ships as text and stills.

**What changes:**
- The arbiter gets the frame the wish starts from as an image.
- Two house rules change: draw only what the frame shows, and a price is a new visible event.
- Re-asking goes one node at a time, interleaved with its probe: under one chain, n003's starting frame exists only once n002's new probe has landed.

n001 passed with both readers. It keeps its answer and its clip.

## Task 1: the frame goes to the arbiter

Files: `engine/src/arbiter.ts` (the request and the message content), `engine/src/cli.ts` (`request`, `cmdWish`, `cmdRewish`), tests. Check the image content block's shape against the installed `@anthropic-ai/sdk` types in `node_modules`, not from memory.

- `ArbiterRequest` gains an optional `frame: { path: string; media_type: "image/png" | "image/jpeg"; data: string /* base64 */ }`. When it is present, the user turn is an image block, then the existing text. The system block (laws and house rules, cached) is unchanged.
- **Which frame:** for a wish on a branch, the start frame is the branch head's billed lane `frame_out`, or `world.genesis.frame` when the branch has no nodes. The head's billed clip must be current: its `answer_at` equals the head's `witnessed_at`, the rule `planRender` already applies. If it isn't, refuse with exit 2: "probe <head> first: the arbiter looks at its billed last frame".
- **Size:** send the PNG as it is if its base64 is under 5 MB. Otherwise downscale with ffmpeg to 1280 wide as JPEG. Test both paths.
- `wish` (real and `--dry`) and `rewish` send the frame. `seeds run` stays text-only: it is the round-0 tool and runs before any frame exists. Say so in its usage text and in a comment.
- The Frame text line stays, as a caption for the image.
- The answers log (`*-answers.jsonl`) and the arbiter-calls log record the frame's repo path and sha256, never the base64.
- Tests (fake client): the request carries the image block and the right frame for the root, for a trunk node and for a fork's first wish (its `from_node`'s billed frame); a stale head refuses; the JPEG path above 5 MB; the logs carry the path and sha, not the data.

## Task 2: house rules

Files: `engine/src/laws.ts`, laws tests.

- **Replace** "Describe the world as the standing prices have left it (the billed world as it stands before this wish), not the untouched first frame." with: "You are shown the frame this wish starts from. Draw only what it shows, naming its objects as they look there. A standing grant or price that the frame does not show stays out of both prompts; the ledger still counts it."
- **Add:** "The price is a new visible change that the grant alone does not have: something taken, broken, emptied, worn or burned away, which a viewer can point to in the last frame. Never a slowing, a stillness, a settling, or the grant simply carrying on."
- The other rules stay. Tests check that both texts are present and the replaced one is gone.

## Task 3: `rewish --only <node>`

Files: `engine/src/cli.ts`, `engine/test/rewish.test.ts`, the usage text.

- `engine rewish --only <node> --witness readback --yes [--dry]` re-asks exactly one node in place, with the same replay, structure check, R7 reload, mode check, finals refusal, transcript and logs as `--from`. It sends the node's start frame (Task 1). Nodes after it are untouched; their clips now predate a changed parent and refuse to chain until each is asked and probed in turn.
- `--from` with frames: each asked node needs its parent's billed frame to be current. At the first node whose parent frame is stale, stop with exit 2, saying what was saved and naming the next step: "probe <parent> first, then rewish --only <node>". In practice `--from` asks one node and stops, which is right.
- `--only` and `--from` are mutually exclusive (exit 2).
- Tests: `--only` asks one node and leaves the rest byte for byte; it refuses when the parent's billed frame is stale; `--from` stops at the first stale parent with what was saved; a structure change under `--only` stops with exit 3.

## Gate

At each task's end, `npm test`, `npm run check`, `npm run lint` and `p02-scan` must pass, and each task gets its own commit. One spec reviewer and one quality reviewer then read all three tasks together, followed by fixes and a re-review. No paid call happens inside this plan.

## Running it (the controller, after review and Aaron's go)

For each node k in n002, n003, n004, n005, n006, n007, n008, n009, n010, in that order:

```bash
"${ENV[@]}" npm run engine -- rewish --only k --witness readback --yes
"${ENV[@]}" npm run engine -- render k --probe --regen --reason "round 2: the arbiter sees the frame (sub-plan B3)" --yes
```

- Stop on any structure change (Aaron's call) and on any failed render.
- Cost: about 9 × $0.07 of Claude, and 9 × 60 = 540 credits.
- Then: a new session on the judging page, Aaron's marks, the blind rater with a fresh coded pack and fresh decoys, and Gate P's second and last sitting.

**Known risk, carried forward:** a final starts from its parent's final last frame, which is not the probe frame the arbiter looked at. Finals keep the probe's prompt and seed. If Gate F shows drift from that, the answer is a frame-aware re-ask before the finals; it is not built now.

## Departures

- **`wish` has no `--dry`.** The engine never had one, so "real and `--dry`" lands on `wish` (real) and `rewish` (real and `--dry`); both send the frame.
- **Frames on disk.** A start frame missing from disk refuses with exit 2 ("<path> is not on disk"). A file that is not a PNG fails with exit 1 (`FrameError`). The 5 MB limit is 5 × 1024 × 1024 base64 characters, strictly under. The JPEG path is `ffmpeg -vf scale=1280:-2 -q:v 2` piped to memory (no temp file), and a JPEG still at or over the limit fails with exit 1.
- **What the logs keep.** Both logs keep `frame: { path, sha256 }`, where `sha256` is the file on disk even when a downscaled JPEG was sent. The media type is not logged.
- **When the stale check runs.** `rewish` checks the first asked node's frame before the cost line (free). `wish` checks it after loading the world, which comes after the `--yes` check. No call is made either way.
- **`--from` goes past siblings.** It stops at the first node whose parent's billed clip is stale, as specified, so it goes on past a sibling whose parent it did not re-ask. In the real world, n006 and n007 are both children of n005, so `--from n006` asks n006 and n007, then stops at n008 (a child of n007).
- **`--only`'s finals refusal checks the node alone.** A child's final needs its parent's billed final, so a node with a child that has a final already has a final itself.
- **Rewish tests rewritten.** B2's multi-node rewish tests could no longer run as written, because `--from` can't ask two chained nodes. They now ask a single node, or step through every node, re-probing between runs.
- **Rule overlap, settled.** The B2 rule "…from the same still frame: the world as the standing prices have left it before this wish…" competed with the new "draw only what it shows" rule. The controller's fix (a) settled it: the shared still is now "the frame you are shown, before this wish" (commit 9d374c6).

## After review (2 Nov)

The controller's fixes before review:

- (a) One start frame in the house rules: the B2 rule's still is the frame the arbiter is shown (9d374c6).
- (b) With an image, the Frame line no longer quotes the head's grant and price (cfaeddc).

Fix round, from the spec review (compliant) and the quality review (approve with fixes):

- **What the arbiter reads.**
  - With an image, the Frame line is `<genesis line> The image is this frame.` for the root. After that it reads "The image is the frame this wish starts from: the last frame of <head>'s billed clip. Draw from the image, not from any text here.", with no genesis words and no wish.
  - The Standing grants header says what the grants' text is for: "for the ledger, price.taken_from and forks; draw one only where the image shows it".
  - Text-only runs (seeds run) are unchanged.
- **House rules.**
  - "Draw only what it shows" gains: show a named thing the frame lacks through its traces, say so in reasoning, never paint it in.
  - The price is "a visible change to something the wish names or the frame shows".
  - A payer is looked for in the frame only.
- **`rewish --from`.**
  - The cost line says "up to N arbiter calls".
  - A dry run that re-asked the parent stops with "--dry stops here: <node> would start from <parent>'s new probe, which a dry run cannot have". It names no paid render. The render line is printed only on a real run.
- **Code.**
  - `currentBilledFrame(node)` in chain.ts is shared by `frameIn` and `wishFrame`.
  - frames.ts exports `PNG_SIGNATURE`, and the test fixtures use it.
  - Stale comments fixed (`GENESIS_FRAME_LINE`, `frameLine`).
- **Tests.**
  - The exact 5 MB boundary: a padded real PNG at the limit takes the JPEG path; 4 base64 characters under, it is sent as a PNG.
  - A non-PNG start frame exits 1.
  - Seeds run sends no image and logs no frame.
  - A ten-node fixture shaped like today's real world runs n002 to n010 through `--only`, one node at a time, each followed by its probe.
- **The traces rule spares what the grant brings.** As first worded, the traces sentence covered the grant's own arrival ("Let it rain", "Run a river") and fought rule 4. It now applies only to something named "as already there that the frame does not show (not what the grant itself brings)".
- **The re-call names the words a quote may use.** In real runs, n010's "Let me stay here." failed `price.taken_from` four times: the arbiter quoted the stopword "here", then n007's price text. A re-call made for a `taken_from` violation now adds three things: the content words the wish's own fields offer (here, "stay"), the shortest quotes that pass, and the rule that a quote from a standing grant comes from its grant text, never its price text. Both the word list and the quotes come from the validator's own helpers (`quotesASource`, `contentWords`). The validator's behaviour is unchanged.
