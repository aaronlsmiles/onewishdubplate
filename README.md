# One Wish Dubplate

A world-authoring tool that bills you: type a wish, and an arbiter writes the grant and the price, then two video lanes start from the same frame: the wish as promised, and the wish as billed.

A dubplate is a record cut once, for one person.

```
One Wish Dubplate: the laws

1. Witness. A wish exists only as a witnessed record. The arbiter is the witness.
   It writes two timestamped actions: the grant and the price. Nothing is granted
   that is not recorded, and nothing recorded is free.

2. Nearest. The price is taken from what the wish holds nearest: something the wish
   names or necessarily implies, never a new element. If the wish names who pays,
   they pay. If it names a term, the charge ends; if it does not, the charge stands
   and is billed again at every later wish.

3. One world, one ledger. A world is the set of wishes that do not contradict each
   other. A compatible wish accretes to the trunk, permanently. A contradicting wish
   forks: it is true in the branch, and its price is the trunk, which the branch now
   owes.

4. Shown. Every decision the arbiter makes is logged with its reasoning and shown
   beside the thing it decided.
```

Laws lifted from a fiction I am writing.

## Credits and licences

- **Code:** MIT (`LICENSE`).
- **Start frame:** `world/frames/genesis.png` is StillDrawn panel est-line-2 by Aaron Smiles ([doi:10.5281/zenodo.23072784](https://doi.org/10.5281/zenodo.23072784)), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cropped.
- **Stills, thumbnails and clips:** the stills and thumbnails in `web/public/world/` and the clips on the media host are Runway Gen-4.5 outputs. They are not covered by the MIT licence or by CC BY, and are not licensed for reuse here.
- **Readings:** the grants and prices are read by Claude, the arbiter.
- **Fonts:** Geist and Geist Mono, under the SIL Open Font Licence 1.1 (`web/public/fonts/OFL.txt`).

## What it explores

Whether the laws of a generated world can include a ledger. Every wish carries a price, and the world must render that price as well as the wish itself.

## Why it matters

Today's generative worlds render what you asked for and nothing it cost. A wish that is free every time teaches nothing about consequence.

## What it suggests

The unit of interaction in generated story is the consequence, not the prompt.

## Run it with your own keys

You need Node 24, ffmpeg, `ANTHROPIC_API_KEY` for the arbiter and, from the render phase on, `RUNWAYML_API_SECRET`.

```
npm install
npm test
npm run engine -- wish "Let it rain." --yes
npm run engine -- ledger
```

Every paid command prints what it will spend (typical and worst case) and refuses without `--yes`. The paid commands also need `OWD_BANNED_FILE`: a file of regexes to keep out of prompts and outputs; an empty file is fine. One regex per line, kept outside the repo; without the variable they exit 3, and so does a pattern that matches the empty string. Readback is the project's mode and the default: the CLI shows you the reading and the two fields (who pays, for how long), and only typing `take` stamps the wish. One wish is one wish, so a wish cannot be reworded once it has been read back; closing the input stamps nothing. Readback needs a terminal. `--witness silent` (stamp at call completion, reading to the log only) is still built, for comparison.

### swap (P62)

`swap` asks the same ten wishes about a different first frame, and renders what comes back. It is a separate pair of commands: `wish`, `seeds run`, `render` and the room behave exactly as before.

- `engine swap ask seeds.yaml --strings strings.json --yes` asks each wish once, text only, on its own empty world. The strings file replaces four strings: the caption that describes the first frame, and house rules 1, 4 and 6 (`{ "version": 1, "genesis_caption": "...", "house_rules": { "1": "...", "4": "...", "6": "..." } }`). Words that name the picture's medium are refused in all four, before any call. The answers go to `p62/runs/swap/swap-answers.json` with the hashes of the strings and the seeds file, and a second run needs a new `--out`.
- `engine swap render --answers p62/runs/swap/swap-answers.json --wish s01 --arm L --frame frames/L.png --seed 7 --yes` renders one answer's price prompt (3 s) from one 1280x720 frame at a fixed seed, so two arms differ only in the frame. It spends against `p62/runs/runway-calls.jsonl` with its own stop of 4,300 credits and never touches `runs/`.

## The room: promoting a visitor's wish

Visitors' wishes live in the room's D1 (and their drafts in R2) until Aaron promotes one into the canonical world. `engine witness` does it on his go. It spends about 1 arbiter call (about 5 cents) and 120 Runway credits, and writes to the room's D1 (marks the row), so it never runs unattended.

```
engine branch new --name <name> --from <node> [--world PATH]
engine witness <visitor-node> --stage staging|production [--world PATH] [--max-credits N] --yes
```

1. **Pick the wish.** It must be `done` (both drafts finished) and not promoted. Anything else gets a plain error and nothing is spent.
2. **Run it under `op run`,** which supplies `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` (to read the row and mark it), `ANTHROPIC_API_KEY` and `RUNWAYML_API_SECRET`, plus `OWD_BANNED_FILE`. The hub's `tools/onewishdubplate.env.op` holds the references:

   ```
   op run --env-file="$HOME/projects/studio/tools/onewishdubplate.env.op" -- \
     npm run engine -- witness v003 --stage production --max-credits 120 --yes
   ```

   Without `--yes`, or when the estimate is over `--max-credits`, it prints the estimate and stops before any network call.
3. **What it does,** in order:
   - reads that row from the stage's D1 (the row's id, status, lanes and wish; never the email hash);
   - finds the branch named "Room", or opens it from n010 the first time (`engine branch new` is the same code);
   - re-asks the arbiter with the visitor's words (who pays, for how long) at that branch's head, against the head's real billed last frame. You read the reading in the terminal and type `take`; there is no reword, and a declined readback leaves the row and `world/world.json` untouched;
   - stores the node with `source: "visitor"` and no `visitor` field: `world.json` goes public, so the email hash never enters it, and `engine export` refuses a world that holds one;
   - renders both lanes' finals (5 s each, 120 credits) through `engine render`'s path and its spend gate (no probe: the visitor's room drafts were the preview);
   - marks the row `promoted`, `promoted_as = <the new node>`, with an UPDATE that needs it to be `done` and unpromoted;
   - exports to `web/.world-export`.
4. **If it stops part-way** (a render fails, the API refuses the mark), run the same command again. `runs/witness.jsonl` remembers the node, so the second run asks the arbiter nothing, renders only what is missing and marks the row.
5. **Then Aaron** (the command prints this list too):
   - mirror the new finals: `uv run --with boto3 python tools/media.py plan`, then under the R2 env `tools/media.py upload` and `tools/media.py manifest`;
   - rebuild the page's data: `npm run world -w web` (reads the export and MEDIA.md; writes `web/src/data/world.json`, the thumbs and the stills);
   - deploy: `web/tools/deploy-staging.sh`, check it, then `GO_LIVE=yes web/tools/deploy-production.sh` (Gate G rules apply).

### Taking a wish down

Aaron can take any visitor's wish out of the room: one that is `done`, `promoted` or still `rendering`. Its row goes `hidden`, which leaves the visitors' lane, `/api/room` and the page. This is moderation, and it overrides the witness rule: a witnessed wish otherwise stays in the world for good. Readings made on the lane before the takedown no longer fit it, so their takes are refused as stale and given back.

1. **Hide the row** (it writes to the stage's D1, so it needs `--yes`; no paid call):

   ```
   op run --env-file="$HOME/projects/studio/tools/onewishdubplate.env.op" -- \
     npm run engine -- room hide v003 --stage production --yes
   ```

   It prints the row's R2 keys (`onewishdubplate/room/…` in production, `onewishdubplate/room-staging/…` in staging). An upload in flight at the moment of the hide is removed by the Worker when it lands (the clip is deleted and its key cleared from the row), and a hidden row never gains a new key.
2. **Delete the drafts** under the R2 env. The command refuses any key outside the two room prefixes, and then deletes nothing:

   ```
   op run --env-file=<the R2 env> -- uv run --with boto3 python tools/media.py room-delete <key> <key>
   ```
3. **If the row was rendering, sweep a few minutes later.** A draft still downloading when the row was hidden is deleted by the Worker when it lands, and that delete only logs a warning if it fails. A few minutes after hiding, delete everything under the row's prefix (`<stage's room prefix><id>-`), whatever it holds:

   ```
   op run --env-file=<the R2 env> -- uv run --with boto3 python tools/media.py room-delete --row v003 --stage production
   ```

   It lists the stage's prefix only, and refuses any id or stage it does not know. Running `room hide` again on an already-hidden row changes nothing and prints the keys and these steps again.
4. **Purge the clip URLs from the edge.** The media host keeps serving a deleted clip from its cache (checked live on 3 Nov), and the deploy token cannot purge. In the Cloudflare dashboard, open studionephele.com → Caching → Configuration → Purge Cache → Custom Purge → URL, and paste each `https://media.studionephele.com/<key>`. Without a purge, the edge serves its copy for up to an hour. A cache rule on `media.studionephele.com/onewishdubplate/room*` keeps the room's own `max-age=3600` for browsers (otherwise the zone's 4-hour Browser Cache TTL wins), so a browser that already loaded the clip can keep it for up to an hour after a purge.

A promoted wish's canonical node stays in `world/world.json`; taking it out of the canonical world is a separate call.

### The room page and its tests (`/room`)

`/room` is the replay with a wishbox above the tab and the visitors' lane drawn in the tab (docs/DESIGN.md, "The room page"). The page is server-rendered behind Access and works without script: its forms post to `/room` and answer 303 back to it.

- **Unit tests:** `npm test` (engine and web).
- **The replay's e2e:** `npm run e2e -w web`.
- **The room's e2e:** `npm run e2e:room -w web`. It builds the Worker with `PUBLIC_OWD_STAGE=local` against `web/wrangler.e2e.jsonc`, makes a test Access key and five local rooms (0, 1, 3 and 12 visitor wishes, and one the flows change) with a local D1 and R2, and starts `web/tools/e2e-fakes.ts`, a small fake Anthropic and Runway on 127.0.0.1. Nothing leaves the machine and no account is touched. In a local build alone the two upstream base URLs may point at the fakes (`web/src/lib/room/upstream.ts`); `web/tools/check-stage.ts` proves that code is gone from every stage build.

## Taking it over

A handover pack for a team picking the project up cold is in [docs/handover/](docs/handover/README.md): architecture, an integration checklist, design intent, telemetry and a cold pickup log. AI coding agents wrote and checked it for the author, and two fresh AI agents ran the cold pickup. The replay page needs no paid keys.

## Status

See [STATUS.md](STATUS.md).
