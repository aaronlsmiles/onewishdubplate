# Sub-plan B2: one chain and a promise (Gate P rework, 2 Nov 2026)

**Why.** Round 1's probes (480 credits) showed two faults upstream of taste (LOG.md, "Round 1"; calls 46–47):

1. **The lanes started from different worlds.** Each lane chained on its own last frame, but the arbiter writes both prompts for the billed world (house rule: "describe the world as the standing prices have left it"). The wished lane drifted into a world neither prompt describes, and the price prompt assumed a grant that the billed lane's frame never held.
2. **A 2 s probe ends before a price timed at 2–4 s.**

**Aaron's decisions (2 Nov, Gate P):**
- **Option 3: one real chain, and a promise each wish.** Both lanes of a node start from the parent's *billed* frame. The left (wished) lane shows the grant alone, what the wish would have been if free. The right (billed) lane shows the same grant arriving and then the price, and only the billed lane chains on. Left and right share a first frame, so the price reads as the difference.
- **Round 1 does not count as a kill-rule strike.** It was a faulty instrument. The re-probe is round 1's real test; the kill rule applies to it as frozen.

**Controller's choices (for the reviewer):**
- `price.at_seconds` narrows to **1 or 2** (house rule plus validation). The `ArbiterOut` schema is unchanged; the narrowing lives in `validate()`, like the prompt ending.
- **Probe lengths per lane:** wished 2 s, billed 3 s (so at least 1 s of price shows). 24 + 36 = **60 credits a node**. Finals stay 5 s on both lanes (120 a node).
- **`engine rewish`** (call 34(2): built only if Gate P's path needs it; it does) re-asks the arbiter in place and refuses any change of structure.
- Round 1's clips stay on disk and in the log as regen 0. The re-probe is `render <node> --probe --regen --reason "…" --yes`, so every old file and row stays.

## Task 1: house rules and validation

Files: `engine/src/laws.ts`, `engine/src/arbiter.ts` (`validate`), their tests.

- Replace the house rule `grant.prompt and price.prompt each describe one continuous 5-second motion from the same still frame, …` with words that say: both prompts start from the same still, the world as the standing prices have left it *before this wish*; `grant.prompt` shows the grant arriving; `price.prompt` shows the same grant arriving in the same way and then, from `price.at_seconds`, the price taking hold, and never describes the grant as already there at the start. Keep "one continuous 5-second motion", "under 900 characters", "no text on screen and no names".
- Change the at_seconds rule to: `grant.at_seconds` is always 0; `price.at_seconds` is 1 or 2.
- `validate()`: `price.at_seconds` must be a whole number 1 or 2 (message names the rule). A violation re-calls once, as now.
- Tests: the new rule texts are in `systemText`; `validate` passes 1 and 2, fails 0, 3, 4 and 1.5. Update any fixture answers with `at_seconds` 3 or 4 so existing tests still describe valid answers.

## Task 2: the chain

Files: `engine/src/chain.ts`, `engine/src/cli.ts` (render's estimate and messages), `engine/src/runway*.ts` only if needed, tests (`chain.test.ts`, `render-cli.test.ts`).

- **`frameIn`:** a root node's lanes both start from `world.genesis.frame`. Otherwise **both lanes start from the parent's billed lane**: a probe from the parent's billed `frame_out`, a final from the parent's billed final's last frame (refuse until the parent has a billed final). The refusal messages name the billed lane. The wished lane's own `frame_out` is still recorded (for the page) but nothing chains from it.
- **Per-lane probe seconds:** `secondsFor(kind, lane)`: probe wished 2, probe billed 3, final 5 on both. `RenderPlan.seconds` uses it; `render`'s estimate is the sum over the lanes it will run (both: 60 for probes, 120 for finals) and its cost line names each lane's seconds. `eval` keeps its 2 s.
- **Final regeneration and orphans:** regenerating a node's *billed* final is refused once any child has a final on *either* lane (both chained from it). Regenerating a *wished* final orphans nothing, so no child check.
- `--adopt`'s stale-input check (R21) must follow the new `frameIn` (it should, if it uses `planRender`); add a test that a wished-lane adopt checks against the parent's billed frame.
- Update the module comment at the top of `chain.ts` (the round 1 / round 2 bullets) to the new rule.
- Tests: wished and billed of a child plan the same `frameIn`; a wished probe refuses until the parent's billed probe exists (even if the parent's wished probe exists); finals likewise on billed finals; probe seconds 2/3; render estimate 60 and 120; the regen orphan rule both ways; a fork node (parent on another branch) chains from its `from_node`'s billed frame.

## Task 3: `engine rewish`

Files: `engine/src/cli.ts` (new `cmdRewish`; keep it near `cmdSeedsRun` and reuse its pieces), tests (`seeds-run.test.ts` or a new `rewish.test.ts`), the CLI usage text.

`engine rewish --from <node> --witness readback|silent --yes [--dry]`

- Re-asks the arbiter for `<node>` and every node after it in `order`, one at a time, with the current laws and house rules, in place. Readback auto-takes, as in `seeds run`.
- **How:** replay. Build a scratch world from `world.genesis`; for each node in order, if it is before `--from`, re-apply its existing answer and stamps unchanged; from `--from` on, build the request exactly as `seeds run` did (`request(scratch, <the branch the wish was made on>, node.wish, mode)`: the parent node's branch for a fork, the node's own branch otherwise), call the arbiter, and `apply` the new answer. After each apply, the new node must have the **same id, branch, parent, verdict, contradicts and debt kind** as the old one. If any differs, stop: save nothing for that node, exit 3, print old and new (verdict, contradicts, debt) and say this is Aaron's call. Otherwise carry the old node's `lanes`, `status` and `source` onto the new node (paid clips are never dropped) and save the world after every node, so a stop part-way keeps what was paid for.
- New answers replace `arbiter`, `witnessed_at`, `t_grant`, `t_price`. The old answers survive in `runs/arbiter-calls.jsonl`, `runs/seeds-answers.jsonl` and git history; rewish writes its own `runs/rewish-<mode>-<UTC stamp>.md` transcript and appends answers to `runs/rewish-answers.jsonl`, with `rewish:<mode>:<node>` labels in `runs/arbiter-calls.jsonl`.
- Same guards as `seeds run`: the banned list via `OWD_BANNED_FILE` (A24 handling), the cost line first, refuse without `--yes` (exit 3), `--dry` runs against the injected fixture client and writes nothing to `world.json`. Unknown `--from` exits 2.
- Tests with the fake client: a full rewish keeps structure and lanes and replaces the answers; a verdict change stops at that node with exit 3 and leaves it (and later nodes) unchanged on disk; `--dry` leaves `world.json` byte-identical; no `--yes` refuses; nodes before `--from` keep their answers byte for byte.

## Gate at the end of every task

`npm test`, `npm run check`, `npm run lint` green; `tools/p02-scan.sh` clean (or the grep the repo uses); commit per task. One spec reviewer and one quality reviewer (Opus 5.5 · high, in parallel) read all three tasks together afterwards (calls 18 and 35); fixes and a re-review before any paid call.

## Running it (after review; the controller runs these, nothing paid inside this plan)

```bash
ENV=(op run --env-file="$STUDIO/tools/onewishdubplate.env.op" --)
"${ENV[@]}" npm run engine -- rewish --from n001 --witness readback --yes     # ~10 Claude calls, ~£0.35
"${ENV[@]}" npm run engine -- render n001 --probe --regen --reason "round 1 re-probe: one chain (sub-plan B2)" --yes   # 60 credits; n001 … n010 in order
```

Stop and ask if any rewish refuses on structure. The re-probe is ~600 credits; then a contact sheet, findings in LOG.md, and Gate P (Aaron and a blind Claude rater with decoys).

## Departures

- **`rewish --dry` writes its own files:** `runs/rewish-dry-<mode>-<UTC stamp>.md`, `runs/rewish-dry-answers.jsonl` and `rewish-dry:<mode>:<node>` labels, as `seeds run --dry` uses `round0`, so a dry run's answers never mix with a real run's. A real run writes the names above.
- **`rewish` stops at the first failed answer too** (a decline, an invalid answer after its re-call, an API error): exit 1, the nodes before it stay saved, and the message gives `--from <node>` to resume. `seeds run` goes on past such a seed; a replay cannot, since every later request is built on this node.

## After review (2 Nov)

Fix round 1:

- Rewish asks from a scratch world with no lanes, so every request is the one seeds run sent (no clip credits); the lanes go onto the saved world only.
- House rule: describe "the billed world as it stands before this wish". `apply` sets both lanes' provisional `frame_in` to the parent's billed `frame_out`.

Fix round 2:

- Rewish keeps R7: before each save it checks `world.json` is still what it last wrote (or loaded); if not, it stops (exit 1), the change stands, and it prints the resume line.
- A real rewish must use the world's witness mode (exit 2); `--dry` may differ. Rewish refuses (exit 3) once any node from `--from` on has a final, before the cost line (`--dry` too).
- Every rewish stop names the node, says what is saved and gives the resume line.
- `Clip.answer_at` (optional): the node's `witnessed_at` when the clip was rendered or adopted. `planRender` refuses to chain from a parent's billed clip whose `answer_at` is missing or not the parent's current `witnessed_at` ("re-probe <parent>'s billed lane first"), so worlds older than the stamp refuse too. Rewish's closing line names the nodes whose clips now predate their answers.
- Render's meta carries `seconds`; `--adopt` refuses (exit 3) a logged call of another length (`meta.seconds`, else `our_estimate` over the model's rate).
- The arbiter's frame line describes the frame the wish starts from: the genesis line before any wish, else "The frame starts where <head>'s billed clip ended: <grant> Then: <price>" (head = the branch's last node; a fork's from_node). For wish, seeds run and rewish alike.
- House rules: `price.prompt` names the moment in words ("after one second", "after two seconds"); the grant arrives within the first second in both prompts. The 3 s billed probe gives a price at 1 or 2 s room to show only if the model keeps that timing.
- `askLogged` and `closeRun` are shared by seeds run and rewish; `renderTranscript` takes one options object.

Fix round 3:

- The frame line keeps the genesis scene on every request; after the first wish it adds "The frame starts where <head>'s billed clip ended: …" after it, on the same `Frame:` line.
- A final refuses while the node's own lane probe predates its current answer (`answer_at` missing or not the node's `witnessed_at`): "re-probe <node>'s <lane> lane first".
