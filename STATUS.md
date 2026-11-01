# One Wish Dubplate — status
Card: P02 · Started: 1 Nov 2026 · Public slug: onewishdubplate (cleared 1 Nov 2026)
## Criteria (frozen 1 Nov 2026, Gate C)
- **Success:**
  1. Ten seed wishes produce coherent grant + price pairs with at most one regeneration each, judged at Gate P and Gate F and recorded per node.
  2. Accrete and fork both occur in the seed world, and the ledger persists and agrees with `ledger()` on the page and in the CLI.
  3. The replay page, the film and the essay are live and cleared.
  4. The room works for one real invitee on staging and in production under its caps.
- **Kill rule:** at Gate P, fewer than 6 of 10 right-hand probes read as "the price" of the left to the author and one blind viewer → stop the chain, rework the house rules, re-run round 0 free, re-probe failures only. A second failure ends paid generation and the card ships as text + stills with the finding reported.
- **Budget:** 10 focused days; £40 on API; hard stop in the engine at 7,000 credits (about £55) across `runs/runway-calls.jsonl`, a backstop above the forecast; `--max-credits` on every run, default 400.
- **Spend forecast:** eval 24 credits; probes ~480; a failed kill-rule round re-probes up to 480; finals ~1,200; regenerations up to 1,200 (one per wish, both lanes); room drafts up to 1,000 during the build; Claude ~£5; narration on the existing plan, not counted. Typical about £25; worst 4,384 credits (about £34) plus Claude, about £40.
- **Outside the budget:** the room's running cost after launch. Its caps are daily (2 wishes per invitee, 10 in all, 500 credits), at most about £4 a day; a monthly ceiling is to be set before sub-plan D.
- **Gates before paid work:** no paid call before Gate C (these criteria frozen); no Runway call before Gate T (credits and tier confirmed). Every Runway call goes through the engine's client with `--yes` and `--max-credits` and writes the `pre`, `created` and `final` spend-log rows.
## Rounds
| # | Date | What was tried | Result | Kept? | £ |
|---|---|---|---|---|---|
| 0 | 1 Nov 2026 | Ten seeds, text only, both witness modes (21 Opus calls) | 2 of 3 forks (s06 accreted in both modes; reword); prices 8 inevitable / 2 plausible / 0 arbitrary per mode; one re-call, no errors; cache works | n/a | £0.77 |
## Run log
| Date | Task | From | To | Why |
|---|---|---|---|---|
| 1 Nov | Controller (0.1, wave-1 dispatch) | Opus 5.5 · high | Sonnet 5.5 | The session opened on Sonnet; tasks still ran at their own Run lines. Back on Opus 5.5 before the genesis pick. |
| 1 Nov | 0.2 scaffold | Sonnet 5.5 · medium | as planned | npm workspaces instead of pnpm (not installed); three small deviations accepted. |
| 1 Nov | 0.3 laws + seeds, 0.5 genesis crop | Haiku 5.5 · low | as planned | One agent ran both in sequence (two commits) to avoid two writers in one repo. |
## Spend: £0.77 of £40 · £ per keeper: n/a
## Links: demo · film · thesis · repo
_None yet._
## Next
Phase 2: round 0 (text only, about 20 arbiter calls), then Gates W and S.
