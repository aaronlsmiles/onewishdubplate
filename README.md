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

## What it explores

Whether the laws of a generated world can include a ledger. Every wish carries a price, and the world must render that price as well as the wish itself.

## Why it matters

Today's generative worlds render what you asked for and nothing it cost. A wish that is free every time teaches nothing about consequence.

## What it suggests

The unit of interaction in generated story is the consequence, not the prompt.

## Run it with your own keys

You need Node 24, `ANTHROPIC_API_KEY` for the arbiter and, from the render phase on, `RUNWAYML_API_SECRET`.

```
npm install
npm test
npm run engine -- wish "Let it rain." --yes
npm run engine -- ledger
```

Every paid command prints what it will spend (typical and worst case) and refuses without `--yes`. The paid commands also need `OWD_BANNED_FILE`: a file of regexes to keep out of prompts and outputs; an empty file is fine. One regex per line, kept outside the repo; without the variable they exit 3, and so does a pattern that matches the empty string. Readback is the project's mode and the default: the CLI shows you the reading and the two fields (who pays, for how long), and only typing `take` stamps the wish. One wish is one wish, so a wish cannot be reworded once it has been read back; closing the input stamps nothing. Readback needs a terminal. `--witness silent` (stamp at call completion, reading to the log only) is still built, for comparison.

## Status

See [STATUS.md](STATUS.md).
