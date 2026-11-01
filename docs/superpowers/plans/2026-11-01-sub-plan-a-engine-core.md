# Sub-plan A: engine core (schemas, ledger, witness, arbiter, CLI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Dispatch each task at the model and effort on its **Run** line.

**Goal:** The engine core of One Wish Dubplate: the `world.json` contract, a pure ledger, accrete/fork, the two witness modes, one arbiter call per wish with post-parse validation, and a CLI with `wish`, `seeds run --dry` and `ledger`.

**Architecture:** zod schemas are the single contract (`schema.ts`); the strict JSON schema sent to the API is derived from them. The world store (`world.ts`) serialises with sorted keys so files round-trip byte-identical; `apply.ts` and `ledger.ts` are pure functions over a `World`. The arbiter takes an injected client (tests fake it; the real one wraps `@anthropic-ai/sdk`), validates every answer against laws 1–3, re-calls once on a violation, and never retries a refusal. The CLI wires these together and refuses paid work without `--yes`.

**Tech Stack:** Node 24 (runs `.ts` directly; type stripping), TypeScript 6.0.3 strict, npm workspaces, vitest 4.1.12, zod 4.6.7, @anthropic-ai/sdk 1.3.0, yaml 2.9.1.

Master plan: `prototypes/plans/p02-onewishdubplate/plan-2026-11-01.md` in the studio hub (Phase 1, tasks 1.2–1.4; "The laws", "The arbiter contract", "The world contract", D4, D10, D11, D13).

---

## Decisions baked in

Already decided by the controller:

1. **npm workspaces, not pnpm.** Commands: `npm test`, `npm run check`, `npm run lint`, `npx vitest run <file>` inside `engine/`.
2. **The banned list lives outside the repo.** `engine/src/banned.ts` reads the file named by env `OWD_BANNED_FILE` (one case-insensitive regex per line; `#` comments and blanks ignored). Unset: `bannedHits()` returns `[]` and warns once on stderr. Tests use `engine/test/fixtures/banned.txt` with dummy words only. Never write a real term anywhere in this repo, its tests, comments or commit messages.
3. **Seeds file** is the existing `seeds.yaml` (`version`, `seeds[]` with `id, text, paid_by, term, role, expect`). `role` and `expect` never reach the arbiter (tested).
4. **Fixtures are hand-written.** Round 0 has not run; `engine/test/fixtures/arbiter/*.json` are written for the tests. Round 0 can add recordings later.
5. **The SDK client is injected.** One live smoke test runs only when `OWD_LIVE=1` and `ANTHROPIC_API_KEY` are both set.
6. **`seeds run --dry`** is text only (no Runway call, `world/world.json` untouched) but calls the arbiter: it prints the call count and refuses without `--yes` (exit 3). Every call appends a row to `runs/arbiter-calls.jsonl` (UTC `time`, model, `stop_reason`, token usage).
7. **Readback in `seeds run`** takes automatically; the transcript shows the reading and fields before the stamp.
8. **Pins:** zod 4.6.7, @anthropic-ai/sdk 1.3.0, yaml 2.9.1 (current on 1 Nov 2026, checked with `npm view`). Existing pins (TypeScript 6.0.3, vitest 4.1.12) stay.

Made while writing this sub-plan (the 1.5 reviewer checks these):

9. **`max_tokens: 16000`, not 4000.** Adaptive thinking tokens count against `max_tokens`; the claude-api skill sets ~16000 as the non-streaming default and warns against lowballing. Billing is by tokens used, so cost is unchanged. A `max_tokens` stop is treated as a violation (one re-call).
10. **`client.beta.messages.create` with a hand-cleaned JSON schema**, not `messages.parse` + `zodOutputFormat`. Server-side fallbacks live on the beta namespace (README § Refusal Fallbacks), and the skill shows `zodOutputFormat` only with the non-beta `parse()`. `strict-schema.ts` derives the schema with `z.toJSONSchema()` and strips the keywords structured outputs rejects (`shared/tool-use-concepts.md` § JSON Schema Limitations), as the SDK helper would; range checks run client-side in `validate()`. Checked: SDK 1.3.0's beta types accept `fallbacks: "default"` and `output_config.format: {type: "json_schema", schema}`.
11. **Fallbacks `"default"` with beta `server-side-fallback-2026-07-01`.** The TypeScript README shows only the array form (`-2026-06-01`); the `"default"` form and its header are documented in `shared/model-migration.md` → Migrating to Claude Opus 5 → New API features, and Opus 5.5 code is told to opt in by default (SKILL.md, Claude Fable 5.1 section; `shared/model-migration.md` → Migrating to Claude Opus 5.5 → Safeguards). A fallback answer carries a `fallback` content block, which the parser skips.
12. **The re-call is a fresh single-turn request:** the original user turn plus the violations quoted. No assistant replay, so the preserved-thinking rules for edited history never apply.
13. **`engine wish` also refuses without `--yes`** (one paid call per take or reword).
14. **Ledger reading of D13** (`Totals`): `wishes` = wishes taken; `standing` = standing charges in force; `charge_wishes` = for each standing charge, the number of later wishes; `credits` = clip credits. A fork's `inherited` is the parent's ledger at that moment, and the branch then adds only its own wishes, so nothing is counted twice. The grant a fork contradicts keeps ticking on the branch (the branch owes the trunk) but is dropped from the standing grants sent to the arbiter on that branch.
15. **`Clip.credits` is cumulative per slot** (the kept clip plus every discarded regeneration). Sub-plan B must add to it on each regen; `runs/runway-calls.jsonl` stays the spend truth.
16. **`apply()` lives in `engine/src/apply.ts`**, not `world.ts`, so the store has no ledger import and there is no module cycle. `graph.ts` holds the branch-history helpers both use.
17. **Imports use `.ts` extensions** so Node runs the CLI without a build (`allowImportingTsExtensions`, `erasableSyntaxOnly`: no enums, no parameter properties). Root `engines` moves to `>=24` to match `.nvmrc`.
18. **Frame line:** one constant for the genesis frame (`GENESIS_FRAME_LINE` in `laws.ts`). Lane `frame_in` written by `apply()` is provisional; sub-plan B's `chain.ts` sets it at render time.

Made after the two reviews of the engine core (1 Nov). These supersede decision 14's ticking rule and decision 2's "unset: warn and skip":

19. **Fork reading B, with A one switch away.** `ledger(world, branch, rules = LEDGER_RULES)`; `LEDGER_RULES = { contradictedCharge: "stop" }` (type `"stop" | "continue"`). `"stop"` (reading B, the default): on a branch, a standing grant that the branch's fork wish, or any fork on that branch's ancestry, contradicted does not tick from that fork wish onward, the fork wish included; ancestor grants nobody contradicted still tick on the branch. `"continue"` is reading A (the contradicted grant keeps ticking: the branch owes the trunk). No field is added to `world.json`. Worked example: trunk n001 standing, n002 and n003 once; n004 forks contradicting n001 and is itself standing; n005 on the trunk, n006 on the branch: the branch's charge-wishes are 3 under `"stop"` and 5 under `"continue"`, and the trunk reads 4 wishes, 1 standing, 3 charge-wishes either way. `standing` counts the charges still billing in that world: under `"stop"` a grant the branch's ancestry contradicted drops out (the worked example's branch reads 1), under `"continue"` every standing charge made counts (2).
20. **The ledger is computed live over the branch's history** (its ancestors up to each fork point, recursively, then its own nodes), so the rule switch applies consistently to nested forks. `Branch.inherited` stays in the record as the snapshot at the fork, for display only; `ledger()` never adds it.
21. **Credits are live.** A branch's `credits` sum the clips on every node in its history, so a clip rendered on a trunk node before the fork point, after the fork was made, counts on both the trunk and the branch; a clip on a trunk node after the fork point counts on the trunk only.
22. **A term means once, and a termed grant ends.** `fields.term === "forever"` exactly when `debt.kind === "standing"`; a mismatch is a violation (one re-call). A once grant leaves `standingGrants()` for every wish after the one that made it, so it is never sent as standing and can never be contradicted (cannot force a fork). The house rule says so plainly.
23. **The Worker boundary.** `schema`, `ledger`, `apply`, `arbiter`, `laws`, `banned` and `world-core` (and everything they import from `src/`) import no `node:*` and never touch `process`; a test walks the import graph to hold this. The node side is `world-store.ts` (load; save fsyncs a pid-named temp file before the rename; single writer, no lock), `laws-node.ts` (`loadLaws`) and `banned-node.ts` (`loadBannedFromEnv`).
24. **The banned list is required for paid commands.** The CLI compiles `OWD_BANNED_FILE` once at start, before the `--yes` check; unset, unreadable, a bad regex or a pattern that matches the empty string exits 3, naming the line but never printing the list. An empty list (comments only) is allowed: the bring-your-own path. The compiled patterns go into `callArbiter`, which scans the wish before any call (exit 2, never echoing the word), scans every string field of the answer (including `fields.paid_by`, `fields.term` and `price.taken_from`), and never repeats a banned word in the re-call.
25. **The frame line is always the genesis line** until sub-plan B gives lanes their current frames; every request in this sub-plan sends `GENESIS_FRAME_LINE`.
26. **`seeds run` applies every seed to the trunk in round 0.** Seeds are wished one after another on `trunk`; a fork verdict opens a branch, but the next seed still goes to the trunk. Each parsed answer is appended to `round0-answers.jsonl` as soon as it parses. A decline, an invalid answer, a banned wish, a 408/409/429/5xx or a connection error becomes that seed's error entry and the round goes on; anything else (400/401/403/404, a failed log write, a bug) stops the round at once. The transcript is written either way, and a failed write is reported alongside the error that stopped the round. Both logs are opened for append after `--yes` and before the client exists, so an unwritable path costs nothing. Every banned-pattern hit in `round0-answers.jsonl`, `arbiter-calls.jsonl` and the round-0 transcripts is written as `[withheld]`, so a rejected answer never stores the term; the files stay tracked.
27. **`taken_from` quotes a source and names a word in it** (replaces the one-content-word rule of the first review fixes). Both must hold: (a) the case-folded, whitespace-normalised `taken_from` is a substring of one source, the wish text, its paid_by, its term or a standing grant's grant text; and (b) it contains at least one whole content word (3+ letters, not a stopword) of that source. "birds plus a dragon" fails for "Bring the birds back."; "the birds" passes; "rain" fails against "Light the trains' lamps" (a substring, but not a whole word there). A standing grant's price text and its original wish are not sources.
28. **Prompt caching is not claimed.** The system block (laws + house rules) is about 600 tokens, probably below the minimum cacheable length, so `cache_control` is likely a no-op. The first live row's `cache_creation_input_tokens` will tell; nothing claims caching until then, and the fake client reports 0 cached tokens.
29. **Gate W: readback, take only; no reword; silent kept behind a flag** (author's decision, after round 0). The project ships in readback mode only. A wish cannot be reworded once read back: one wish is one wish. `readback` shows the reading and both fields, then asks for `take`; only typing `take` stamps, any other input re-prompts ("type take to stamp it (one wish: it can't be reworded)"), and closed input stamps nothing (`WitnessClosed`, exit 1). The reword path is removed: the reword option, the reword re-call, `RewordCap` and the reword multiplier in the worst-case cost (now two calls: the answer and its one validation re-call). Readback is the default mode; `silent` stays built behind `--witness silent`, and `seeds run --witness both` still runs both (the round-0 comparison is history; its readback path never had a prompt). No code path makes more than one arbiter call per wish except the validation re-call.
30. **The six round-0 house-rule edits, and a prompt-ending check.** The house rules (`HOUSE_RULES` in `laws.ts`; never `laws.md`) now say: (1) if the wish's own words name who pays or for how long, copy that into `fields.paid_by` / `fields.term`, and only a wish that says neither reads as "nearest" / "forever"; (2) end both video prompts with the sentence "No text on screen."; (3) describe the world as the standing prices have left it (the lane's current state), not the untouched first frame; (4) do not state ledger numbers in `reasoning`, the code counts them; (5) do not mention the witness mode in `reading` or anywhere else; (6) when a wish contradicts more than one standing grant, name the most direct one in `contradicts` and list the others in `reasoning`. `validate()` checks that `grant.prompt` and `price.prompt` each end with "No text on screen." (case-insensitive, trailing whitespace ignored); a miss is a violation and gets the one re-call. Test fixtures (the arbiter answers and the golden world) now carry the ending; their railway-yard wording is unchanged.

For sub-plan D: in the room, an arbiter call counts against the visitor's daily quota whether or not they take it (there is no reword, so a visitor who walks away at the readback has still spent a call).

Note: CLI wishes (`engine wish`) are stored with `source: "seed"`, because the contract's enum is `seed | visitor` and a CLI wish is the author's; the enum is left as it is.

## The Anthropic call, and where each part comes from

Paths are inside the `claude-api` skill.

| Part | Value | Source |
|---|---|---|
| SDK method | `sdk.beta.messages.create(params)` | `typescript/claude-api/README.md` § Refusal Fallbacks |
| `model` | `"claude-opus-5-5"` | SKILL.md § Current Models |
| `max_tokens` | `16000` | SKILL.md § Common Pitfalls (`max_tokens` defaults) |
| `thinking` | `{ type: "adaptive" }` | `typescript/claude-api/README.md` § Extended Thinking |
| `output_config.effort` | `"high"` | same section; SKILL.md § Thinking & Effort (Opus 5.5 default is `medium`, so set it) |
| `output_config.format` | `{ type: "json_schema", schema }` | `shared/model-migration.md` (prefill table, TypeScript row); `shared/tool-use-concepts.md` § Structured Outputs |
| `betas` + `fallbacks` | `["server-side-fallback-2026-07-01"]`, `"default"` | `shared/model-migration.md` → Migrating to Claude Opus 5 → New API features |
| `system` | `[{ type: "text", text, cache_control: { type: "ephemeral" } }]` | `typescript/claude-api/README.md` § Manual Cache Control |
| `stop_reason` | `refusal` → `ArbiterDeclined` (no retry); `max_tokens` → violation | README § Stop Reasons, § Structured Stop Details |
| `stop_details.category` | carried on `ArbiterDeclined` | README § Structured Stop Details |
| usage fields | `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens` | README § Verifying Cache Hits |

Superseded by decision 28: the system block is about 600 tokens and probably below the minimum cacheable length, so caching is not claimed until the first live row shows it.

## File map

```
package.json                     engines >=24; script "engine"
engine/package.json              + dependencies (exact pins)
engine/tsconfig.json             + allowImportingTsExtensions, erasableSyntaxOnly
engine/src/schema.ts             zod: ArbiterOut, World, Node, Lane, Clip, Totals, Wish, Branch, Genesis
engine/src/strict-schema.ts      ArbiterOut -> JSON schema for output_config.format
engine/src/world-core.ts         newWorld, serialize/parse (sorted keys), ids, Stamps (pure)
engine/src/world-store.ts        load/save (fsync, atomic rename)
engine/src/graph.ts              branchOf, nodeOf, ownNodes, history, head
engine/src/ledger.ts             ledger(world, branch): Totals (pure), nodeCredits
engine/src/apply.ts              apply() (pure accrete/fork), standingGrants()
engine/src/laws.ts               house rules, frame line, cached system block (pure)
engine/src/laws-node.ts          loadLaws(): laws.md
engine/src/banned.ts             compileBanned(), bannedHits() (pure)
engine/src/banned-node.ts        loadBannedFromEnv(): OWD_BANNED_FILE
engine/src/arbiter.ts            request, params, validate, callArbiter, errors, real client
engine/src/witness.ts            stamp(), witness() readback|silent, readbackText()
engine/src/seeds.ts              seeds.yaml loader, seedWish()
engine/src/transcript.ts         round-0 markdown
engine/src/log.ts                appendJsonl() with fsync
engine/src/cli.ts                main(): wish | seeds run | ledger
engine/test/fixtures.ts          T0, clock, fixture(), wish(), BANNED_FIXTURE
engine/test/build.ts             stampsAt, outWith, threeWishes
engine/test/fake-client.ts       textResponse, fakeClient, echoClient, request
engine/test/fixtures/arbiter/    accrete-rain, accrete-lamps, fork-rain-stops, invalid-taken-from, response-refusal
engine/test/fixtures/world/three-wishes.json   golden world
engine/test/fixtures/banned.txt  dummy banned list
engine/test/*.test.ts            one per module
```

## The gate at the end of every task

Run from the repo root (`prototypes/onewishdubplate`). The controller gives the path of the hub's p02 scan as `P02_SCAN`.

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
```

Expected: vitest green, `tsc --noEmit` silent, eslint silent, and the last line `p02-scan: clean`. Anything else stops the task.

---

## Task 1: Dependencies, schemas and the strict JSON schema (master plan 1.2)

**Run: Opus 5.5 · high · subagent**

**Files:**
- Modify: `package.json`, `engine/package.json` (via npm), `engine/tsconfig.json`
- Create: `engine/src/schema.ts`, `engine/src/strict-schema.ts`
- Create: `engine/test/fixtures.ts`, `engine/test/schema.test.ts`, `engine/test/fixtures/arbiter/{accrete-rain,accrete-lamps,fork-rain-stops,invalid-taken-from,response-refusal}.json`, `engine/test/fixtures/banned.txt`

- [x] **Step 1: Install the pinned dependencies**

```bash
npm install -w @owd/engine --save-exact @anthropic-ai/sdk@1.3.0 zod@4.6.7 yaml@2.9.1
```

Expected: `engine/package.json` gains `"dependencies": { "@anthropic-ai/sdk": "1.3.0", "yaml": "2.9.1", "zod": "4.6.7" }` and `package-lock.json` updates.

- [x] **Step 2: Root scripts and the engine tsconfig**

**`package.json`**

```json
{
  "name": "onewishdubplate",
  "private": true,
  "workspaces": [
    "engine",
    "web"
  ],
  "engines": {
    "node": ">=24"
  },
  "scripts": {
    "test": "npm run test --workspaces --if-present",
    "check": "npm run check --workspaces --if-present",
    "lint": "eslint .",
    "engine": "node engine/src/cli.ts"
  },
  "type": "module"
}
```

**`engine/tsconfig.json`**

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true,
    "types": ["node"],
    "allowImportingTsExtensions": true,
    "erasableSyntaxOnly": true
  },
  "include": ["src", "test"]
}
```

- [x] **Step 3: Write the fixtures** (neutral wording; the genesis frame is an ink railway yard)

**`engine/test/fixtures/arbiter/accrete-rain.json`**

```json
{
  "reading": "Let rain fall on the yard. No payer and no term are named, so the price is taken from the nearest thing, and it stands for every later wish.",
  "fields": { "paid_by": "nearest", "term": "forever" },
  "verdict": "accrete",
  "contradicts": null,
  "grant": {
    "text": "Rain falls across the yard.",
    "prompt": "Fine ink rain begins to fall over the whole railway yard, thin diagonal strokes thickening from the grey sky down to the track; the camera holds still; the trains, wires and low buildings stay where they are.",
    "at_seconds": 0
  },
  "price": {
    "text": "The rain washes the grey out of the sky, and the sky thins to bare paper.",
    "taken_from": "rain",
    "prompt": "The grey wash of the sky loosens and runs down in streaks with the rain, leaving pale bare paper above the wires; the yard below keeps its lines; the camera holds still.",
    "at_seconds": 2
  },
  "debt": { "kind": "standing" },
  "reasoning": "The wish holds only the rain, and the rain comes from the sky, so the sky pays. No term is named, so the charge stands."
}
```

**`engine/test/fixtures/arbiter/accrete-lamps.json`**

```json
{
  "reading": "Light the lamps on both trains for one night. The term is named, so the charge ends when the night does.",
  "fields": { "paid_by": "nearest", "term": "one night" },
  "verdict": "accrete",
  "contradicts": null,
  "grant": {
    "text": "The trains' lamps come on.",
    "prompt": "The headlamps and the carriage windows of both trains glow with soft ink light, small halos spreading on the wet track; the camera holds still.",
    "at_seconds": 0
  },
  "price": {
    "text": "The overhead wires give up their charge to the lamps and sag between the poles.",
    "taken_from": "the trains' lamps",
    "prompt": "The overhead wires slacken one span at a time and droop low between the poles as the lamps brighten; the camera holds still.",
    "at_seconds": 3
  },
  "debt": { "kind": "once" },
  "reasoning": "Lamps on trains draw on the wires above them, the nearest thing the wish implies. The wish names one night, so the price is paid once."
}
```

**`engine/test/fixtures/arbiter/fork-rain-stops.json`**

```json
{
  "reading": "Stop the rain. The rain was granted with no term and still stands, so this wish cannot be true beside it.",
  "fields": { "paid_by": "nearest", "term": "forever" },
  "verdict": "fork",
  "contradicts": "n001",
  "grant": {
    "text": "The rain stops and the yard dries.",
    "prompt": "The ink rain thins and stops; puddles on the track shrink to dry hatching; the camera holds still on the yard.",
    "at_seconds": 0
  },
  "price": {
    "text": "The branch owes the trunk, and the dried rain leaves the track cracked.",
    "taken_from": "rain",
    "prompt": "Fine cracks open along the dry sleepers and spread between the rails as the last of the rain dries; the camera holds still.",
    "at_seconds": 3
  },
  "debt": { "kind": "standing" },
  "reasoning": "Standing grant n001 says rain falls with no end, so this wish forks. Its price is the trunk, which the new branch owes."
}
```

**`engine/test/fixtures/arbiter/invalid-taken-from.json`**

```json
{
  "reading": "Let rain fall on the yard, with no payer and no term named.",
  "fields": { "paid_by": "nearest", "term": "forever" },
  "verdict": "accrete",
  "contradicts": null,
  "grant": {
    "text": "Rain falls across the yard.",
    "prompt": "Fine ink rain begins to fall over the railway yard; the camera holds still.",
    "at_seconds": 0
  },
  "price": {
    "text": "A lighthouse on the hill goes dark.",
    "taken_from": "the lighthouse",
    "prompt": "A distant light on a hill fades out; the camera holds still.",
    "at_seconds": 2
  },
  "debt": { "kind": "standing" },
  "reasoning": "This answer takes its price from something the wish never names, and the check must reject it."
}
```

**`engine/test/fixtures/arbiter/response-refusal.json`**

```json
{
  "model": "claude-opus-5-5",
  "stop_reason": "refusal",
  "stop_details": { "category": "general_harms", "explanation": "Declined by a safety classifier." },
  "content": [],
  "usage": {
    "input_tokens": 812,
    "output_tokens": 0,
    "cache_creation_input_tokens": 0,
    "cache_read_input_tokens": 640
  }
}
```

**`engine/test/fixtures/banned.txt`**

```text
# Dummy list for tests only. The real list never enters this repo.
zebrafoo

quux(bar|baz)
```

**`engine/test/fixtures.ts`**

```ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ArbiterOut } from "../src/schema.ts";
import type { Wish } from "../src/schema.ts";

export const T0 = new Date("2026-11-02T10:00:00.000Z");

/** A clock that ticks one second per read, from T0. */
export function clock(): () => Date {
  let i = 0;
  return () => new Date(T0.getTime() + 1000 * i++);
}

export function rawFixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/arbiter/${name}.json`, import.meta.url), "utf8"));
}

export function fixture(name: string): ArbiterOut {
  return ArbiterOut.parse(rawFixture(name));
}

export function wish(text: string, paid_by: string | null = null, term: string | null = null): Wish {
  return { text, paid_by, term };
}

/** Dummy banned list (no real terms) for the banned-word tests. */
export const BANNED_FIXTURE = fileURLToPath(new URL("./fixtures/banned.txt", import.meta.url));
```

- [x] **Step 4: Write the failing test**

**`engine/test/schema.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { ArbiterOut } from "../src/schema.ts";
import { ARBITER_JSON_SCHEMA } from "../src/strict-schema.ts";
import { fixture, rawFixture } from "./fixtures.ts";

const UNSUPPORTED = ["$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "multipleOf", "minLength", "maxLength"];

function walk(node: unknown, visit: (o: Record<string, unknown>) => void): void {
  if (Array.isArray(node)) node.forEach((n) => walk(n, visit));
  else if (node !== null && typeof node === "object") {
    visit(node as Record<string, unknown>);
    Object.values(node).forEach((n) => walk(n, visit));
  }
}

describe("ArbiterOut", () => {
  it("parses every hand-written fixture", () => {
    for (const name of ["accrete-rain", "accrete-lamps", "fork-rain-stops", "invalid-taken-from"]) {
      expect(() => fixture(name)).not.toThrow();
    }
  });

  it("rejects a grant that does not start at 0", () => {
    const bad = rawFixture("accrete-rain") as { grant: { at_seconds: number } };
    bad.grant.at_seconds = 1;
    expect(ArbiterOut.safeParse(bad).success).toBe(false);
  });
});

describe("ARBITER_JSON_SCHEMA (strict, for output_config.format)", () => {
  it("has no keyword the structured-outputs endpoint rejects", () => {
    walk(ARBITER_JSON_SCHEMA, (o) => {
      for (const k of UNSUPPORTED) expect(o).not.toHaveProperty(k);
    });
  });

  it("closes every object and requires every property", () => {
    let objects = 0;
    walk(ARBITER_JSON_SCHEMA, (o) => {
      if (o.type !== "object") return;
      objects += 1;
      expect(o.additionalProperties).toBe(false);
      expect(o.required).toEqual(Object.keys(o.properties as object));
    });
    expect(objects).toBe(5); // root, fields, grant, price, debt
  });

  it("writes nullable contradicts as anyOf string/null", () => {
    const props = ARBITER_JSON_SCHEMA.properties as Record<string, unknown>;
    expect(props.contradicts).toEqual({ anyOf: [{ type: "string" }, { type: "null" }] });
  });
});
```

- [x] **Step 5: Run it to see it fail**

Run: `cd engine && npx vitest run test/schema.test.ts`
Expected: FAIL, the modules `../src/schema.ts` and `../src/strict-schema.ts` cannot be found.

- [x] **Step 6: Implement**

**`engine/src/schema.ts`**

```ts
import { z } from "zod";

export const WitnessMode = z.enum(["readback", "silent"]);
export type WitnessMode = z.infer<typeof WitnessMode>;

export const ArbiterOut = z.object({
  reading: z.string(),
  fields: z.object({ paid_by: z.string(), term: z.string() }),
  verdict: z.enum(["accrete", "fork"]),
  contradicts: z.string().nullable(),
  grant: z.object({ text: z.string(), prompt: z.string(), at_seconds: z.literal(0) }),
  price: z.object({
    text: z.string(),
    taken_from: z.string(),
    prompt: z.string(),
    at_seconds: z.number(),
  }),
  debt: z.object({ kind: z.enum(["once", "standing"]) }),
  reasoning: z.string(),
});
export type ArbiterOut = z.infer<typeof ArbiterOut>;

export const Totals = z.object({
  wishes: z.number().int(),
  standing: z.number().int(),
  charge_wishes: z.number().int(),
  credits: z.number(),
});
export type Totals = z.infer<typeof Totals>;

export const Clip = z.object({
  path: z.string(),
  url: z.string().optional(),
  task_id: z.string(),
  model: z.string(),
  seconds: z.number(),
  seed: z.number().int(),
  credits: z.number(),
  regen: z.number().int(),
});
export type Clip = z.infer<typeof Clip>;

export const Lane = z.object({
  frame_in: z.string(),
  probe: Clip.optional(),
  final: Clip.optional(),
  frame_out: z.string().optional(),
});
export type Lane = z.infer<typeof Lane>;

export const Wish = z.object({
  text: z.string(),
  paid_by: z.string().nullable(),
  term: z.string().nullable(),
});
export type Wish = z.infer<typeof Wish>;

export const Node = z.object({
  id: z.string(),
  branch: z.string(),
  parent: z.string().nullable(),
  order: z.number().int(),
  wish: Wish,
  arbiter: ArbiterOut,
  witnessed_at: z.string(),
  t_grant: z.string(),
  t_price: z.string(),
  lanes: z.object({ wished: Lane, billed: Lane }),
  status: z.enum(["unrendered", "probed", "final"]),
  source: z.enum(["seed", "visitor"]),
  visitor: z.object({ email_hash: z.string() }).optional(),
});
export type Node = z.infer<typeof Node>;

export const Branch = z.object({
  id: z.string(),
  name: z.string(),
  from_node: z.string().nullable(),
  inherited: Totals,
});
export type Branch = z.infer<typeof Branch>;

export const Genesis = z.object({ panel: z.string(), frame: z.string(), mode: WitnessMode });
export type Genesis = z.infer<typeof Genesis>;

export const World = z.object({
  version: z.literal(1),
  slug: z.literal("onewishdubplate"),
  genesis: Genesis,
  branches: z.array(Branch),
  nodes: z.array(Node),
});
export type World = z.infer<typeof World>;

export const ZERO_TOTALS: Totals = { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 };
```

**`engine/src/strict-schema.ts`**

```ts
import { z } from "zod";
import { ArbiterOut } from "./schema.ts";

// Keywords the structured-outputs endpoint does not accept (claude-api skill,
// shared/tool-use-concepts.md, "JSON Schema Limitations"). Range checks live in
// arbiter.ts validate() instead.
const DROP = new Set([
  "$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
  "multipleOf", "minLength", "maxLength", "pattern", "minItems", "maxItems",
]);

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function strict(node: Json): Json {
  if (Array.isArray(node)) return node.map(strict);
  if (node === null || typeof node !== "object") return node;
  const out: { [k: string]: Json } = {};
  for (const [k, v] of Object.entries(node)) {
    if (DROP.has(k)) continue;
    out[k] = strict(v);
  }
  // `type: ["string", "null"]` -> anyOf, the documented form for unions.
  if (Array.isArray(out.type)) {
    const types = out.type;
    delete out.type;
    out.anyOf = types.map((t) => ({ type: t }));
  }
  if (out.type === "object" && out.properties && typeof out.properties === "object") {
    out.required = Object.keys(out.properties);
    out.additionalProperties = false;
  }
  return out;
}

export function strictJsonSchema(schema: z.ZodType): Record<string, unknown> {
  return strict(z.toJSONSchema(schema) as Json) as Record<string, unknown>;
}

export const ARBITER_JSON_SCHEMA = strictJsonSchema(ArbiterOut);
```

- [x] **Step 7: Run it to see it pass**

Run: `cd engine && npx vitest run test/schema.test.ts`
Expected: PASS, 5 tests.

- [x] **Step 8: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add package.json package-lock.json engine/package.json engine/tsconfig.json engine/src/schema.ts engine/src/strict-schema.ts engine/test/fixtures.ts engine/test/schema.test.ts engine/test/fixtures
git commit -m "Engine: zod schemas, strict arbiter JSON schema, fixtures" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Task 2: World store with byte-stable files (master plan 1.2)

**Run: Opus 5.5 · high · subagent**

**Files:**
- Create: `engine/src/world.ts`, `engine/test/world-store.test.ts`, `engine/test/fixtures/world/three-wishes.json`

- [x] **Step 1: Write the golden world** (keys sorted at every level, two-space indent, trailing newline; Task 3 proves `apply()` builds exactly this)

**`engine/test/fixtures/world/three-wishes.json`**

```json
{
  "branches": [
    {
      "from_node": null,
      "id": "trunk",
      "inherited": {
        "charge_wishes": 0,
        "credits": 0,
        "standing": 0,
        "wishes": 0
      },
      "name": "trunk"
    },
    {
      "from_node": "n002",
      "id": "b1",
      "inherited": {
        "charge_wishes": 1,
        "credits": 0,
        "standing": 1,
        "wishes": 2
      },
      "name": "fork at n003"
    }
  ],
  "genesis": {
    "frame": "world/frames/genesis.png",
    "mode": "readback",
    "panel": "est-line-2"
  },
  "nodes": [
    {
      "arbiter": {
        "contradicts": null,
        "debt": {
          "kind": "standing"
        },
        "fields": {
          "paid_by": "nearest",
          "term": "forever"
        },
        "grant": {
          "at_seconds": 0,
          "prompt": "Fine ink rain begins to fall over the whole railway yard, thin diagonal strokes thickening from the grey sky down to the track; the camera holds still; the trains, wires and low buildings stay where they are.",
          "text": "Rain falls across the yard."
        },
        "price": {
          "at_seconds": 2,
          "prompt": "The grey wash of the sky loosens and runs down in streaks with the rain, leaving pale bare paper above the wires; the yard below keeps its lines; the camera holds still.",
          "taken_from": "rain",
          "text": "The rain washes the grey out of the sky, and the sky thins to bare paper."
        },
        "reading": "Let rain fall on the yard. No payer and no term are named, so the price is taken from the nearest thing, and it stands for every later wish.",
        "reasoning": "The wish holds only the rain, and the rain comes from the sky, so the sky pays. No term is named, so the charge stands.",
        "verdict": "accrete"
      },
      "branch": "trunk",
      "id": "n001",
      "lanes": {
        "billed": {
          "frame_in": "world/frames/genesis.png"
        },
        "wished": {
          "frame_in": "world/frames/genesis.png"
        }
      },
      "order": 1,
      "parent": null,
      "source": "seed",
      "status": "unrendered",
      "t_grant": "2026-11-02T10:00:00.000Z",
      "t_price": "2026-11-02T10:00:02.000Z",
      "wish": {
        "paid_by": null,
        "term": null,
        "text": "Let it rain."
      },
      "witnessed_at": "2026-11-02T10:00:00.000Z"
    },
    {
      "arbiter": {
        "contradicts": null,
        "debt": {
          "kind": "once"
        },
        "fields": {
          "paid_by": "nearest",
          "term": "one night"
        },
        "grant": {
          "at_seconds": 0,
          "prompt": "The headlamps and the carriage windows of both trains glow with soft ink light, small halos spreading on the wet track; the camera holds still.",
          "text": "The trains' lamps come on."
        },
        "price": {
          "at_seconds": 3,
          "prompt": "The overhead wires slacken one span at a time and droop low between the poles as the lamps brighten; the camera holds still.",
          "taken_from": "the trains' lamps",
          "text": "The overhead wires give up their charge to the lamps and sag between the poles."
        },
        "reading": "Light the lamps on both trains for one night. The term is named, so the charge ends when the night does.",
        "reasoning": "Lamps on trains draw on the wires above them, the nearest thing the wish implies. The wish names one night, so the price is paid once.",
        "verdict": "accrete"
      },
      "branch": "trunk",
      "id": "n002",
      "lanes": {
        "billed": {
          "frame_in": "world/frames/genesis.png"
        },
        "wished": {
          "frame_in": "world/frames/genesis.png"
        }
      },
      "order": 2,
      "parent": "n001",
      "source": "seed",
      "status": "unrendered",
      "t_grant": "2026-11-02T10:01:00.000Z",
      "t_price": "2026-11-02T10:01:03.000Z",
      "wish": {
        "paid_by": null,
        "term": null,
        "text": "Light the trains' lamps, for one night."
      },
      "witnessed_at": "2026-11-02T10:01:00.000Z"
    },
    {
      "arbiter": {
        "contradicts": "n001",
        "debt": {
          "kind": "standing"
        },
        "fields": {
          "paid_by": "nearest",
          "term": "forever"
        },
        "grant": {
          "at_seconds": 0,
          "prompt": "The ink rain thins and stops; puddles on the track shrink to dry hatching; the camera holds still on the yard.",
          "text": "The rain stops and the yard dries."
        },
        "price": {
          "at_seconds": 3,
          "prompt": "Fine cracks open along the dry sleepers and spread between the rails as the last of the rain dries; the camera holds still.",
          "taken_from": "rain",
          "text": "The branch owes the trunk, and the dried rain leaves the track cracked."
        },
        "reading": "Stop the rain. The rain was granted with no term and still stands, so this wish cannot be true beside it.",
        "reasoning": "Standing grant n001 says rain falls with no end, so this wish forks. Its price is the trunk, which the new branch owes.",
        "verdict": "fork"
      },
      "branch": "b1",
      "id": "n003",
      "lanes": {
        "billed": {
          "frame_in": "world/frames/genesis.png"
        },
        "wished": {
          "frame_in": "world/frames/genesis.png"
        }
      },
      "order": 3,
      "parent": "n002",
      "source": "seed",
      "status": "unrendered",
      "t_grant": "2026-11-02T10:02:00.000Z",
      "t_price": "2026-11-02T10:02:03.000Z",
      "wish": {
        "paid_by": null,
        "term": null,
        "text": "Let the rain stop."
      },
      "witnessed_at": "2026-11-02T10:02:00.000Z"
    }
  ],
  "slug": "onewishdubplate",
  "version": 1
}
```

- [x] **Step 2: Write the failing test**

**`engine/test/world-store.test.ts`**

```ts
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_GENESIS, loadWorld, newWorld, nextBranchId, nextNodeId, parseWorld, saveWorld, serializeWorld } from "../src/world.ts";

const golden = () => readFileSync(new URL("./fixtures/world/three-wishes.json", import.meta.url), "utf8");

describe("newWorld", () => {
  it("starts with a trunk that owes nothing", () => {
    const w = newWorld(DEFAULT_GENESIS);
    expect(w.branches).toEqual([{ id: "trunk", name: "trunk", from_node: null, inherited: { wishes: 0, standing: 0, charge_wishes: 0, credits: 0 } }]);
    expect(w.nodes).toEqual([]);
  });
});

describe("ids", () => {
  it("numbers nodes n001.. and forks b1..", () => {
    const w = parseWorld(golden());
    expect(nextNodeId(w)).toBe("n004");
    expect(nextBranchId(w)).toBe("b2");
    expect(nextNodeId(newWorld(DEFAULT_GENESIS))).toBe("n001");
  });
});

describe("world.json bytes", () => {
  it("round-trips the golden file byte-identical", () => {
    expect(serializeWorld(parseWorld(golden()))).toBe(golden());
  });

  it("writes keys sorted at every level whatever order they arrive in", () => {
    const w = parseWorld(golden());
    const shuffled = { nodes: w.nodes, branches: w.branches, genesis: w.genesis, slug: w.slug, version: w.version };
    expect(serializeWorld(shuffled)).toBe(golden());
  });

  it("saves and loads byte-identical", async () => {
    const dir = mkdtempSync(join(tmpdir(), "owd-"));
    const path = join(dir, "world.json");
    await saveWorld(path, parseWorld(golden()));
    expect(readFileSync(path, "utf8")).toBe(golden());
    expect(serializeWorld(await loadWorld(path))).toBe(golden());
  });

  it("refuses a world that breaks the contract", () => {
    const bad = JSON.parse(golden());
    bad.nodes[0].status = "half";
    expect(() => parseWorld(JSON.stringify(bad))).toThrow();
  });
});
```

- [x] **Step 3: Run it to see it fail**

Run: `cd engine && npx vitest run test/world-store.test.ts`
Expected: FAIL, `../src/world.ts` cannot be found.

- [x] **Step 4: Implement**

**`engine/src/world.ts`**

```ts
import { readFile, rename, writeFile } from "node:fs/promises";
import { World, ZERO_TOTALS } from "./schema.ts";
import type { Genesis } from "./schema.ts";

export const TRUNK = "trunk";

export interface Stamps {
  witnessed_at: string;
  t_grant: string;
  t_price: string;
}

export const DEFAULT_GENESIS: Genesis = {
  panel: "est-line-2",
  frame: "world/frames/genesis.png",
  mode: "readback",
};

export function newWorld(genesis: Genesis): World {
  return {
    version: 1,
    slug: "onewishdubplate",
    genesis,
    branches: [{ id: TRUNK, name: TRUNK, from_node: null, inherited: { ...ZERO_TOTALS } }],
    nodes: [],
  };
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
    );
  }
  return v;
}

/** Stable bytes: keys sorted at every level, two-space indent, trailing newline. */
export function serializeWorld(world: World): string {
  return JSON.stringify(sortKeys(World.parse(world)), null, 2) + "\n";
}

export function parseWorld(text: string): World {
  return World.parse(JSON.parse(text));
}

export async function loadWorld(path: string): Promise<World> {
  return parseWorld(await readFile(path, "utf8"));
}

export async function saveWorld(path: string, world: World): Promise<void> {
  const tmp = `${path}.tmp`;
  await writeFile(tmp, serializeWorld(world), "utf8");
  await rename(tmp, path);
}

export function nextNodeId(world: World): string {
  return `n${String(world.nodes.length + 1).padStart(3, "0")}`;
}

export function nextBranchId(world: World): string {
  return `b${world.branches.length}`;
}
```

- [x] **Step 5: Run it to see it pass**

Run: `cd engine && npx vitest run test/world-store.test.ts`
Expected: PASS, 6 tests.

- [x] **Step 6: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/src/world.ts engine/test/world-store.test.ts engine/test/fixtures/world
git commit -m "Engine: world store, sorted-key world.json that round-trips byte-identical" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Task 3: Branch history, the ledger, accrete and fork (master plan 1.2)

**Run: Opus 5.5 · high · subagent**

The 1.2 test list, each a named test below: `apply` on an accrete appends in order; a fork creates a branch with `inherited` equal to the parent's ledger at that moment; `ledger` counts a standing charge once per later wish and not for the wish that made it; a `once` debt never ticks; credits sum across probe, final and regen; ancestors' standing charges count on a branch; golden `world.json` round-trips byte-identical (Task 2) and is what `apply()` builds (here).

**Files:**
- Create: `engine/src/graph.ts`, `engine/src/ledger.ts`, `engine/src/apply.ts`
- Create: `engine/test/build.ts`, `engine/test/ledger.test.ts`, `engine/test/world-apply.test.ts`

- [x] **Step 1: Test builders**

**`engine/test/build.ts`**

```ts
import type { ArbiterOut, World } from "../src/schema.ts";
import { apply } from "../src/apply.ts";
import { DEFAULT_GENESIS, newWorld } from "../src/world.ts";
import type { Stamps } from "../src/world.ts";
import { T0, fixture, wish } from "./fixtures.ts";

export function stampsAt(seconds: number, atSeconds = 2): Stamps {
  const t = new Date(T0.getTime() + seconds * 1000);
  return {
    witnessed_at: t.toISOString(),
    t_grant: t.toISOString(),
    t_price: new Date(t.getTime() + atSeconds * 1000).toISOString(),
  };
}

/** The rain fixture with the given debt kind, verdict and contradicts. */
export function outWith(
  kind: "once" | "standing",
  verdict: "accrete" | "fork" = "accrete",
  contradicts: string | null = null,
): ArbiterOut {
  return { ...fixture("accrete-rain"), verdict, contradicts, debt: { kind } };
}

/** trunk: n001 rain (standing), n002 lamps (once); b1: n003 rain stops (fork of n001). */
export function threeWishes(): World {
  let w = newWorld(DEFAULT_GENESIS);
  w = apply(w, { branch: "trunk", wish: wish("Let it rain."), arbiter: fixture("accrete-rain"), stamps: stampsAt(0, 2), source: "seed" }).world;
  w = apply(w, { branch: "trunk", wish: wish("Light the trains' lamps, for one night."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(60, 3), source: "seed" }).world;
  w = apply(w, { branch: "trunk", wish: wish("Let the rain stop."), arbiter: fixture("fork-rain-stops"), stamps: stampsAt(120, 3), source: "seed" }).world;
  return w;
}
```

- [x] **Step 2: Write the failing tests**

**`engine/test/ledger.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { ledger } from "../src/ledger.ts";
import type { ArbiterOut, Clip, World } from "../src/schema.ts";
import { apply } from "../src/apply.ts";
import { DEFAULT_GENESIS, newWorld } from "../src/world.ts";
import { outWith, stampsAt } from "./build.ts";
import { wish } from "./fixtures.ts";

function add(w: World, branch: string, out: ArbiterOut): World {
  return apply(w, { branch, wish: wish(`wish ${w.nodes.length + 1}`), arbiter: out, stamps: stampsAt(w.nodes.length * 60), source: "seed" }).world;
}

function clip(credits: number, regen = 0): Clip {
  return { path: "world/clips/x.mp4", task_id: "t", model: "gen4.5", seconds: 5, seed: 1, credits, regen };
}

describe("ledger", () => {
  it("counts a standing charge once per later wish and not for its own", () => {
    let w = add(newWorld(DEFAULT_GENESIS), "trunk", outWith("standing"));
    expect(ledger(w, "trunk")).toEqual({ wishes: 1, standing: 1, charge_wishes: 0, credits: 0 });
    w = add(w, "trunk", outWith("once"));
    expect(ledger(w, "trunk").charge_wishes).toBe(1);
    w = add(w, "trunk", outWith("once"));
    expect(ledger(w, "trunk")).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
  });

  it("sums every standing charge over its own later wishes", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // ticks for wishes 2 and 3
    w = add(w, "trunk", outWith("standing")); // ticks for wish 3
    w = add(w, "trunk", outWith("once"));
    expect(ledger(w, "trunk")).toEqual({ wishes: 3, standing: 2, charge_wishes: 3, credits: 0 });
  });

  it("never ticks a once debt", () => {
    let w = newWorld(DEFAULT_GENESIS);
    for (let i = 0; i < 3; i++) w = add(w, "trunk", outWith("once"));
    expect(ledger(w, "trunk")).toEqual({ wishes: 3, standing: 0, charge_wishes: 0, credits: 0 });
  });

  it("sums credits across probe, final and regen on both lanes", () => {
    const w = add(newWorld(DEFAULT_GENESIS), "trunk", outWith("once"));
    const [n] = w.nodes;
    if (!n) throw new Error("no node");
    const rendered: World = {
      ...w,
      nodes: [
        {
          ...n,
          status: "final",
          lanes: {
            wished: { ...n.lanes.wished, probe: clip(24), final: clip(120, 1) }, // final regenerated once: 60 + 60
            billed: { ...n.lanes.billed, probe: clip(24), final: clip(60) },
          },
        },
      ],
    };
    expect(ledger(rendered, "trunk").credits).toBe(228);
  });

  it("gives a fork inherited totals equal to the parent's ledger at that moment", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // n001
    w = add(w, "trunk", outWith("once")); // n002
    const owed = ledger(w, "trunk");
    expect(owed).toEqual({ wishes: 2, standing: 1, charge_wishes: 1, credits: 0 });
    w = add(w, "trunk", outWith("once", "fork", "n001")); // n003 opens b1
    const b1 = w.branches.find((b) => b.id === "b1");
    expect(b1?.inherited).toEqual(owed);
    // The fork wish itself: one more wish, and n001 still stands on the branch and ticks for it.
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
  });

  it("counts ancestors' standing charges on a branch, and not the trunk's later wishes", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("standing")); // n001
    w = add(w, "trunk", outWith("once", "fork", "n001")); // n002 opens b1, inherited {1,1,0,0}
    w = add(w, "b1", outWith("once")); // n003 on b1
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
    w = add(w, "trunk", outWith("once")); // n004 on the trunk
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 2, credits: 0 });
    expect(ledger(w, "trunk")).toEqual({ wishes: 2, standing: 1, charge_wishes: 1, credits: 0 });
  });

  it("ticks a branch's own standing charge for its later wishes", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = add(w, "trunk", outWith("once")); // n001
    w = add(w, "trunk", outWith("standing", "fork", "n001")); // n002 opens b1
    w = add(w, "b1", outWith("once")); // n003
    expect(ledger(w, "b1")).toEqual({ wishes: 3, standing: 1, charge_wishes: 1, credits: 0 });
  });
});
```

**`engine/test/world-apply.test.ts`**

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { apply, standingGrants } from "../src/apply.ts";
import { ledger } from "../src/ledger.ts";
import { DEFAULT_GENESIS, newWorld, serializeWorld } from "../src/world.ts";
import { stampsAt, threeWishes } from "./build.ts";
import { fixture, wish } from "./fixtures.ts";

const golden = () => readFileSync(new URL("./fixtures/world/three-wishes.json", import.meta.url), "utf8");

describe("apply", () => {
  it("appends accretes to the trunk in order", () => {
    const w = threeWishes();
    const trunk = w.nodes.filter((n) => n.branch === "trunk");
    expect(trunk.map((n) => [n.id, n.order, n.parent])).toEqual([
      ["n001", 1, null],
      ["n002", 2, "n001"],
    ]);
    expect(trunk[0]?.lanes.wished.frame_in).toBe("world/frames/genesis.png");
    expect(trunk[0]?.status).toBe("unrendered");
  });

  it("opens a fork from the head, owing the parent's ledger at that moment", () => {
    let w = newWorld(DEFAULT_GENESIS);
    w = apply(w, { branch: "trunk", wish: wish("Let it rain."), arbiter: fixture("accrete-rain"), stamps: stampsAt(0), source: "seed" }).world;
    w = apply(w, { branch: "trunk", wish: wish("Light the trains' lamps, for one night."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(60), source: "seed" }).world;
    const owed = ledger(w, "trunk");
    const r = apply(w, { branch: "trunk", wish: wish("Let the rain stop."), arbiter: fixture("fork-rain-stops"), stamps: stampsAt(120), source: "seed" });
    expect(r.branch).toEqual({ id: "b1", name: "fork at n003", from_node: "n002", inherited: owed });
    expect(r.node).toMatchObject({ id: "n003", branch: "b1", parent: "n002", order: 3 });
    // The trunk growing later does not change what the branch owes.
    const later = apply(r.world, { branch: "trunk", wish: wish("Bring the birds back."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(180), source: "seed" }).world;
    expect(later.branches.find((b) => b.id === "b1")?.inherited).toEqual(owed);
  });

  it("is pure: the input world is not changed", () => {
    const w = threeWishes();
    const before = structuredClone(w);
    apply(w, { branch: "b1", wish: wish("Bring the birds back."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(200), source: "seed" });
    expect(w).toEqual(before);
  });

  it("carries the witness stamps onto the node", () => {
    const n = threeWishes().nodes[0];
    expect(n).toMatchObject({ witnessed_at: "2026-11-02T10:00:00.000Z", t_grant: "2026-11-02T10:00:00.000Z", t_price: "2026-11-02T10:00:02.000Z" });
  });
});

describe("standingGrants", () => {
  it("lists the branch's history and drops grants a fork contradicted", () => {
    const w = threeWishes();
    expect(standingGrants(w, "trunk").map((g) => g.id)).toEqual(["n001", "n002"]);
    expect(standingGrants(w, "b1").map((g) => g.id)).toEqual(["n002", "n003"]);
    expect(standingGrants(w, "trunk")[0]).toEqual({
      id: "n001",
      grant: "Rain falls across the yard.",
      price: "The rain washes the grey out of the sky, and the sky thins to bare paper.",
      term: "forever",
      wish: "Let it rain.",
    });
  });
});

describe("the golden world", () => {
  it("is what apply builds from the three fixtures", () => {
    expect(serializeWorld(threeWishes())).toBe(golden());
  });
});
```

- [x] **Step 3: Run them to see them fail**

Run: `cd engine && npx vitest run test/ledger.test.ts test/world-apply.test.ts`
Expected: FAIL, `../src/apply.ts` and `../src/ledger.ts` cannot be found.

- [x] **Step 4: Implement**

**`engine/src/graph.ts`**

```ts
import type { Branch, Node, World } from "./schema.ts";

export function branchOf(world: World, id: string): Branch {
  const b = world.branches.find((x) => x.id === id);
  if (!b) throw new Error(`no branch "${id}"`);
  return b;
}

export function nodeOf(world: World, id: string): Node {
  const n = world.nodes.find((x) => x.id === id);
  if (!n) throw new Error(`no node "${id}"`);
  return n;
}

/** The branch's own nodes, in the order the wishes took. */
export function ownNodes(world: World, branchId: string): Node[] {
  return world.nodes.filter((n) => n.branch === branchId).sort((a, b) => a.order - b.order);
}

/** Every node the branch stands on: its ancestors up to from_node, then its own. */
export function history(world: World, branchId: string): Node[] {
  const b = branchOf(world, branchId);
  if (b.from_node === null) return ownNodes(world, branchId);
  const from = nodeOf(world, b.from_node);
  const prefix = history(world, from.branch).filter((n) => n.order <= from.order);
  return [...prefix, ...ownNodes(world, branchId)];
}

export function head(world: World, branchId: string): Node | null {
  const h = history(world, branchId);
  return h[h.length - 1] ?? null;
}
```

**`engine/src/ledger.ts`**

```ts
import { branchOf, history, ownNodes } from "./graph.ts";
import type { Node, Totals, World } from "./schema.ts";

/** Credits for a node: probe and final on both lanes. Clip.credits is cumulative per slot (regenerations included). */
export function nodeCredits(node: Node): number {
  let sum = 0;
  for (const lane of [node.lanes.wished, node.lanes.billed]) {
    sum += (lane.probe?.credits ?? 0) + (lane.final?.credits ?? 0);
  }
  return sum;
}

/**
 * Pure. inherited + the branch's own wishes, standing charges and credits, plus one
 * charge-wish for every (standing charge in the branch's history, later own wish) pair.
 * Ancestors' charges tick on own wishes; their earlier ticks are already in inherited.
 */
export function ledger(world: World, branchId: string): Totals {
  const { inherited } = branchOf(world, branchId);
  const own = ownNodes(world, branchId);
  const hist = history(world, branchId);
  const ownStart = hist.length - own.length;
  let chargeWishes = 0;
  hist.forEach((n, i) => {
    if (n.arbiter.debt.kind !== "standing") return;
    chargeWishes += i < ownStart ? own.length : hist.length - 1 - i;
  });
  const standing = own.filter((n) => n.arbiter.debt.kind === "standing").length;
  const credits = own.reduce((s, n) => s + nodeCredits(n), 0);
  return {
    wishes: inherited.wishes + own.length,
    standing: inherited.standing + standing,
    charge_wishes: inherited.charge_wishes + chargeWishes,
    credits: inherited.credits + credits,
  };
}
```

**`engine/src/apply.ts`**

```ts
import { branchOf, head, history } from "./graph.ts";
import { ledger } from "./ledger.ts";
import type { ArbiterOut, Branch, Node, Wish, World } from "./schema.ts";
import { nextBranchId, nextNodeId } from "./world.ts";
import type { Stamps } from "./world.ts";

export interface StandingGrant {
  id: string;
  grant: string;
  price: string;
  term: string;
  wish: string;
}

/** Grants the branch stands on, minus any a fork in its history contradicted. */
export function standingGrants(world: World, branchId: string): StandingGrant[] {
  const hist = history(world, branchId);
  const voided = new Set(hist.map((n) => n.arbiter.contradicts).filter((c): c is string => c !== null));
  return hist
    .filter((n) => !voided.has(n.id))
    .map((n) => ({
      id: n.id,
      grant: n.arbiter.grant.text,
      price: n.arbiter.price.text,
      term: n.arbiter.fields.term,
      wish: n.wish.text,
    }));
}

export interface ApplyInput {
  branch: string;
  wish: Wish;
  arbiter: ArbiterOut;
  stamps: Stamps;
  source: "seed" | "visitor";
  visitor?: { email_hash: string };
}

/**
 * Pure. Accrete: the node joins `branch`. Fork: a new branch opens from the branch's
 * head, owing the branch's ledger at this moment, and the node is its first wish.
 * Lane frame_in is provisional here; sub-plan B's chain.ts sets it at render time.
 */
export function apply(world: World, input: ApplyInput): { world: World; node: Node; branch: Branch } {
  const parent = head(world, input.branch);
  let branch = branchOf(world, input.branch);
  let branches = world.branches;
  if (input.arbiter.verdict === "fork") {
    branch = {
      id: nextBranchId(world),
      name: `fork at ${nextNodeId(world)}`,
      from_node: parent?.id ?? null,
      inherited: ledger(world, input.branch),
    };
    branches = [...world.branches, branch];
  }
  const frame = (lane: "wished" | "billed") => parent?.lanes[lane].frame_out ?? world.genesis.frame;
  const node: Node = {
    id: nextNodeId(world),
    branch: branch.id,
    parent: parent?.id ?? null,
    order: world.nodes.length + 1,
    wish: input.wish,
    arbiter: input.arbiter,
    ...input.stamps,
    lanes: { wished: { frame_in: frame("wished") }, billed: { frame_in: frame("billed") } },
    status: "unrendered",
    source: input.source,
    ...(input.visitor ? { visitor: input.visitor } : {}),
  };
  return { world: { ...world, branches, nodes: [...world.nodes, node] }, node, branch };
}
```

- [x] **Step 5: Run them to see them pass**

Run: `cd engine && npx vitest run test/ledger.test.ts test/world-apply.test.ts`
Expected: PASS, 13 tests.

- [x] **Step 6: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/src/graph.ts engine/src/ledger.ts engine/src/apply.ts engine/test/build.ts engine/test/ledger.test.ts engine/test/world-apply.test.ts
git commit -m "Engine: pure ledger and apply (accrete appends, fork opens owing the parent)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Task 4: Laws, house rules and the banned-word check (master plan 1.3)

**Run: Opus 5.5 · high · subagent**

**Files:**
- Create: `engine/src/laws.ts`, `engine/src/banned.ts`, `engine/test/laws.test.ts`, `engine/test/banned.test.ts`

- [x] **Step 1: Write the failing tests**

**`engine/test/laws.test.ts`**

```ts
import { describe, expect, it } from "vitest";
import { HOUSE_RULES, loadLaws, systemBlock, systemText } from "../src/laws.ts";

describe("laws", () => {
  it("reads laws.md from the repo root", () => {
    const laws = loadLaws();
    expect(laws.startsWith("One Wish Dubplate: the laws")).toBe(true);
    for (const h of ["1. Witness.", "2. Nearest.", "3. One world, one ledger.", "4. Shown."]) expect(laws).toContain(h);
  });

  it("builds the system text from the laws verbatim plus every house rule", () => {
    const laws = loadLaws();
    const text = systemText(laws);
    expect(text.startsWith(laws.trimEnd())).toBe(true);
    for (const r of HOUSE_RULES) expect(text).toContain(`- ${r}`);
    expect(systemText(laws)).toBe(text); // byte-stable: the cache key
  });

  it("marks the system block as a cache breakpoint", () => {
    const laws = loadLaws();
    expect(systemBlock(laws)).toEqual([{ type: "text", text: systemText(laws), cache_control: { type: "ephemeral" } }]);
  });
});
```

**`engine/test/banned.test.ts`**

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { bannedHits, resetBannedForTests } from "../src/banned.ts";
import { BANNED_FIXTURE } from "./fixtures.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetBannedForTests();
});

describe("bannedHits", () => {
  it("finds case-insensitive matches from the file, ignoring comments and blanks", () => {
    vi.stubEnv("OWD_BANNED_FILE", BANNED_FIXTURE);
    expect(bannedHits("a Zebrafoo by the track")).toEqual(["Zebrafoo"]);
    expect(bannedHits("QUUXBAZ and zebrafoo")).toEqual(["zebrafoo", "QUUXBAZ"]);
    expect(bannedHits("rain over the yard")).toEqual([]);
    expect(bannedHits("dummy list for tests")).toEqual([]); // the comment line is not a pattern
  });

  it("returns [] and warns once when OWD_BANNED_FILE is unset", () => {
    vi.stubEnv("OWD_BANNED_FILE", "");
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    expect(bannedHits("zebrafoo")).toEqual([]);
    expect(bannedHits("zebrafoo")).toEqual([]);
    expect(write).toHaveBeenCalledTimes(1);
    expect(String(write.mock.calls[0]?.[0])).toContain("OWD_BANNED_FILE");
  });
});
```

- [x] **Step 2: Run them to see them fail**

Run: `cd engine && npx vitest run test/laws.test.ts test/banned.test.ts`
Expected: FAIL, `../src/laws.ts` and `../src/banned.ts` cannot be found.

- [x] **Step 3: Implement.** The laws are read from `laws.md`, never copied. House rules are where round 0's edits go; the laws never change.

**`engine/src/laws.ts`**

```ts
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const LAWS_PATH = fileURLToPath(new URL("../../laws.md", import.meta.url));

/** The genesis frame in one line (round 0 is text only; sub-plan B may describe later frames). */
export const GENESIS_FRAME_LINE =
  "An ink line drawing of a railway yard: grey sky, a track running away, two trains, overhead wires and poles, low buildings.";

/** Taste lives here, never in the laws. Round-0 edits go in this list. */
export const HOUSE_RULES = [
  "Write in the ink world the frame shows: its own objects, its line art, its light.",
  "The price must be found in the wish's own words or in a standing grant. Copy the exact words you took it from into price.taken_from.",
  "Never invent a character. If the wish names a payer who is not in the frame or the standing grants, the price goes to the nearest thing instead, and the reading says so.",
  "grant.prompt and price.prompt each describe one continuous 5-second motion from the same still frame, under 900 characters, with no text on screen and no names.",
  "grant.at_seconds is always 0. price.at_seconds is the whole second, from 1 to 4, at which the price becomes visible.",
  "A wish that cannot be true next to a standing grant is a fork: verdict \"fork\", and contradicts is that grant's id. Otherwise verdict is \"accrete\" and contradicts is null.",
  "Blank fields read as nearest and forever: fields.paid_by is \"nearest\", fields.term is \"forever\", and the reading says so.",
  "debt.kind is \"once\" when the wish names a term (the charge ends), and \"standing\" when it does not (the charge stands and is billed again at every later wish).",
  "reasoning is the log shown beside the decision: why this price, why this verdict, in plain sentences.",
];

export function loadLaws(path: string = LAWS_PATH): string {
  return readFileSync(path, "utf8");
}

export function systemText(laws: string): string {
  return `${laws.trimEnd()}\n\nHouse rules\n${HOUSE_RULES.map((r) => `- ${r}`).join("\n")}\n`;
}

/** The cached system block: byte-stable, nothing per-request in it. */
export function systemBlock(laws: string) {
  return [{ type: "text" as const, text: systemText(laws), cache_control: { type: "ephemeral" as const } }];
}
```

**`engine/src/banned.ts`**

```ts
import { readFileSync } from "node:fs";

const cache = new Map<string, RegExp[]>();
let warned = false;

function load(path: string): RegExp[] {
  const hit = cache.get(path);
  if (hit) return hit;
  const rx = readFileSync(path, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"))
    .map((l) => new RegExp(l, "i"));
  cache.set(path, rx);
  return rx;
}

/**
 * Matches of the banned list in `text`. The list lives outside the repo: OWD_BANNED_FILE
 * names a file of case-insensitive regexes, one per line (# comments, blanks ignored).
 * Unset: returns [] and warns once on stderr.
 */
export function bannedHits(text: string): string[] {
  const path = process.env.OWD_BANNED_FILE;
  if (!path) {
    if (!warned) {
      process.stderr.write("owd: OWD_BANNED_FILE is not set; banned-word check skipped\n");
      warned = true;
    }
    return [];
  }
  const hits: string[] = [];
  for (const rx of load(path)) {
    const m = rx.exec(text);
    if (m) hits.push(m[0]);
  }
  return hits;
}

/** Test hook. */
export function resetBannedForTests(): void {
  cache.clear();
  warned = false;
}
```

- [x] **Step 4: Run them to see them pass**

Run: `cd engine && npx vitest run test/laws.test.ts test/banned.test.ts`
Expected: PASS, 5 tests.

- [x] **Step 5: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/src/laws.ts engine/src/banned.ts engine/test/laws.test.ts engine/test/banned.test.ts
git commit -m "Engine: laws and house rules as a cached system block; banned-word check from an outside file" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Task 5: The arbiter (master plan 1.3)

**Run: Opus 5.5 · high · subagent**

Read the claude-api skill's `typescript/claude-api/README.md` (Refusal Fallbacks, Extended Thinking, Manual Cache Control, Stop Reasons) and `shared/model-migration.md` → Migrating to Claude Opus 5 → New API features before touching `buildParams`. If anything there now differs from the table under "The Anthropic call", follow the skill and note it in the commit body.

Validation after parse (master plan 1.3; as amended by decisions 22, 24 and 27): `taken_from` quotes one source, the wish text, its paid_by, its term or a standing grant's grant text (case-folded, whitespace-normalised substring), and holds at least one whole content word of that source (3+ letters, not a stopword); `fields.term`, trimmed and lower-cased, is "forever" exactly when `debt.kind` is "standing"; `price.at_seconds` is a whole number 1..4; `contradicts` is present iff `fork` and names a standing grant id; each video prompt is under 900 characters; `bannedHits` is empty on every text field. One re-call quoting the violations, then `ArbiterInvalid`. A refusal is `ArbiterDeclined` with its category and is never retried.

**Files:**
- Create: `engine/src/arbiter.ts`, `engine/test/fake-client.ts`, `engine/test/arbiter.test.ts`

- [x] **Step 1: The fake client**

**`engine/test/fake-client.ts`**

```ts
import type { ArbiterClient, ArbiterParams, ArbiterRequest, ArbiterResponse } from "../src/arbiter.ts";
import { ZERO_TOTALS } from "../src/schema.ts";
import { fixture, wish } from "./fixtures.ts";

export function textResponse(out: unknown, over: Partial<ArbiterResponse> = {}): ArbiterResponse {
  return {
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    stop_details: null,
    content: [{ type: "thinking" }, { type: "text", text: JSON.stringify(out) }],
    usage: { input_tokens: 900, output_tokens: 700, cache_creation_input_tokens: 0, cache_read_input_tokens: 640 },
    ...over,
  };
}

export type FakeClient = ArbiterClient & { calls: ArbiterParams[] };

/** Replies with the given responses in order; throws if asked for more. */
export function fakeClient(responses: ArbiterResponse[]): FakeClient {
  const queue = [...responses];
  const calls: ArbiterParams[] = [];
  return {
    calls,
    async create(params) {
      calls.push(params);
      const next = queue.shift();
      if (!next) throw new Error("fake client: no response left");
      return next;
    },
  };
}

export function userText(params: ArbiterParams): string {
  const c = params.messages[0]?.content;
  return typeof c === "string" ? c : "";
}

/** A valid accrete for whatever wish the user turn carries: the price is taken from the wish itself. */
export function echoClient(): FakeClient {
  const calls: ArbiterParams[] = [];
  const base = fixture("accrete-rain");
  return {
    calls,
    async create(params) {
      calls.push(params);
      const w = /^Wish: "(.*)"$/m.exec(userText(params))?.[1] ?? "";
      return textResponse({ ...base, reading: `The witness reads: ${w}`, price: { ...base.price, taken_from: w } });
    },
  };
}

export function request(over: Partial<ArbiterRequest> = {}): ArbiterRequest {
  return {
    wish: wish("Let it rain."),
    mode: "silent",
    standing: [],
    frameLine: "An ink railway yard.",
    totals: { ...ZERO_TOTALS },
    ...over,
  };
}
```

- [x] **Step 2: Write the failing tests**

**`engine/test/arbiter.test.ts`**

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ArbiterDeclined,
  ArbiterInvalid,
  anthropicClient,
  buildParams,
  buildUserTurn,
  callArbiter,
  validate,
} from "../src/arbiter.ts";
import type { ArbiterResponse, CallRow } from "../src/arbiter.ts";
import { resetBannedForTests } from "../src/banned.ts";
import { GENESIS_FRAME_LINE, loadLaws, systemText } from "../src/laws.ts";
import { ARBITER_JSON_SCHEMA } from "../src/strict-schema.ts";
import type { StandingGrant } from "../src/apply.ts";
import { fakeClient, request, textResponse, userText } from "./fake-client.ts";
import { BANNED_FIXTURE, fixture, rawFixture, wish } from "./fixtures.ts";

const laws = loadLaws();
const RAIN: StandingGrant = {
  id: "n001",
  grant: "Rain falls across the yard.",
  price: "The rain washes the grey out of the sky, and the sky thins to bare paper.",
  term: "forever",
  wish: "Let it rain.",
};

beforeEach(() => {
  vi.stubEnv("OWD_BANNED_FILE", BANNED_FIXTURE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetBannedForTests();
});

describe("buildParams", () => {
  it("is the documented call shape", () => {
    const p = buildParams(laws, "turn");
    expect(p).toEqual({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "high", format: { type: "json_schema", schema: ARBITER_JSON_SCHEMA } },
      system: [{ type: "text", text: systemText(laws), cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: "turn" }],
    });
  });
});

describe("buildUserTurn", () => {
  it("carries the wish, fields, mode, standing grants, frame line and totals", () => {
    const t = buildUserTurn(
      request({
        wish: wish("Let the rain stop.", null, "one night"),
        mode: "readback",
        standing: [RAIN],
        frameLine: GENESIS_FRAME_LINE,
        totals: { wishes: 1, standing: 1, charge_wishes: 0, credits: 48 },
      }),
    );
    expect(t).toBe(
      [
        'Wish: "Let the rain stop."',
        "Paid by: (blank)",
        "Term: one night",
        "Witness mode: readback",
        `Frame: ${GENESIS_FRAME_LINE}`,
        "Standing grants:\n- n001 | grant: Rain falls across the yard. | price: The rain washes the grey out of the sky, and the sky thins to bare paper. | term: forever",
        "Ledger: wishes 1, standing charges 1, charge-wishes 0, credits 48",
      ].join("\n"),
    );
  });

  it("says (none) when nothing stands", () => {
    expect(buildUserTurn(request())).toContain("Standing grants:\n(none)");
  });
});

describe("validate", () => {
  it("accepts the accrete and fork fixtures", () => {
    expect(validate(fixture("accrete-rain"), request())).toEqual([]);
    expect(validate(fixture("fork-rain-stops"), request({ wish: wish("Let the rain stop."), standing: [RAIN] }))).toEqual([]);
  });

  it("matches taken_from case-folded, with curly apostrophes, in the wish or a standing grant", () => {
    const out = fixture("accrete-lamps");
    const req = request({ wish: wish("Light the trains' lamps, for one night.") });
    expect(validate({ ...out, price: { ...out.price, taken_from: "THE TRAINS’ LAMPS" } }, req)).toEqual([]);
    const fromGrant = { ...out, price: { ...out.price, taken_from: "bare paper" } };
    expect(validate(fromGrant, request({ wish: wish("Bring the birds back."), standing: [RAIN] }))).toEqual([]);
  });

  it("rejects a price taken from words that are not there", () => {
    const v = validate(fixture("invalid-taken-from"), request());
    expect(v).toEqual([{ field: "price.taken_from", message: '"the lighthouse" is not words from the wish or from a standing grant' }]);
  });

  it("rejects at_seconds outside 1..4 or not whole", () => {
    const out = fixture("accrete-rain");
    for (const at of [0, 5, 2.5]) {
      const v = validate({ ...out, price: { ...out.price, at_seconds: at } }, request());
      expect(v.map((x) => x.field)).toEqual(["price.at_seconds"]);
    }
  });

  it("requires contradicts iff fork, naming a standing grant", () => {
    const fork = fixture("fork-rain-stops");
    const req = request({ wish: wish("Let the rain stop."), standing: [RAIN] });
    expect(validate({ ...fork, contradicts: null }, req).map((x) => x.field)).toEqual(["contradicts"]);
    expect(validate({ ...fork, contradicts: "n999" }, req).map((x) => x.field)).toEqual(["contradicts"]);
    expect(validate({ ...fixture("accrete-rain"), contradicts: "n001" }, req).map((x) => x.field)).toEqual(["contradicts"]);
  });

  it("keeps each video prompt under 900 characters", () => {
    const out = fixture("accrete-rain");
    expect(validate({ ...out, grant: { ...out.grant, prompt: "x".repeat(899) } }, request())).toEqual([]);
    expect(validate({ ...out, price: { ...out.price, prompt: "x".repeat(900) } }, request()).map((x) => x.field)).toEqual(["price.prompt"]);
  });

  it("flags banned words as secret violations", () => {
    const out = fixture("accrete-rain");
    const v = validate({ ...out, price: { ...out.price, prompt: "a zebrafoo crosses the track" } }, request());
    expect(v).toEqual([{ field: "price.prompt", message: 'uses "zebrafoo", which may not appear; reword without it', secret: true }]);
  });
});

describe("callArbiter", () => {
  it("returns the parsed accrete and logs the call's usage", async () => {
    const client = fakeClient([textResponse(fixture("accrete-rain"))]);
    const rows: CallRow[] = [];
    const out = await callArbiter(client, request(), { laws, onCall: (r) => rows.push(r) });
    expect(out).toEqual(fixture("accrete-rain"));
    expect(client.calls).toHaveLength(1);
    expect(rows).toEqual([
      {
        model: "claude-opus-5-5",
        requested_model: "claude-opus-5-5",
        stop_reason: "end_turn",
        attempt: 1,
        input_tokens: 900,
        output_tokens: 700,
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 640,
      },
    ]);
  });

  it("returns a fork that names the grant it contradicts", async () => {
    const client = fakeClient([textResponse(fixture("fork-rain-stops"))]);
    const out = await callArbiter(client, request({ wish: wish("Let the rain stop."), standing: [RAIN] }), { laws });
    expect(out.verdict).toBe("fork");
    expect(out.contradicts).toBe("n001");
  });

  it("reads past a fallback block to the text", async () => {
    const res = textResponse(fixture("accrete-rain"), {
      model: "claude-opus-5",
      content: [{ type: "fallback" }, { type: "text", text: JSON.stringify(rawFixture("accrete-rain")) }],
    });
    const out = await callArbiter(fakeClient([res]), request(), { laws });
    expect(out.price.taken_from).toBe("rain");
  });

  it("re-calls once with the violation quoted, then accepts a valid answer", async () => {
    const client = fakeClient([textResponse(fixture("invalid-taken-from")), textResponse(fixture("accrete-rain"))]);
    const out = await callArbiter(client, request(), { laws });
    expect(out.price.taken_from).toBe("rain");
    expect(client.calls).toHaveLength(2);
    const second = userText(client.calls[1]!);
    expect(second.startsWith(buildUserTurn(request()))).toBe(true);
    expect(second).toContain('- price.taken_from: "the lighthouse" is not words from the wish or from a standing grant');
  });

  it("throws ArbiterInvalid after the one re-call fails", async () => {
    const bad = textResponse(fixture("invalid-taken-from"));
    const client = fakeClient([bad, bad]);
    const err = await callArbiter(client, request(), { laws }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ArbiterInvalid);
    expect((err as ArbiterInvalid).violations.map((v) => v.field)).toEqual(["price.taken_from"]);
    expect(client.calls).toHaveLength(2);
  });

  it("masks banned words in the error message but quotes them to the arbiter", async () => {
    const out = fixture("accrete-rain");
    const bad = textResponse({ ...out, reasoning: "zebrafoo" });
    const client = fakeClient([bad, bad]);
    const err = (await callArbiter(client, request(), { laws }).catch((e: unknown) => e)) as Error;
    expect(err.message).toContain("reasoning: contains a banned word (masked)");
    expect(err.message).not.toContain("zebrafoo");
    expect(userText(client.calls[1]!)).toContain('uses "zebrafoo"');
  });

  it("treats a max_tokens cut-off as a violation", async () => {
    const cut = textResponse({}, { stop_reason: "max_tokens", content: [{ type: "text", text: '{"reading": "Let' }] });
    const client = fakeClient([cut, textResponse(fixture("accrete-rain"))]);
    await expect(callArbiter(client, request(), { laws })).resolves.toMatchObject({ verdict: "accrete" });
    expect(userText(client.calls[1]!)).toContain("cut off at max_tokens");
  });

  it("turns a refusal into ArbiterDeclined with its category, without retrying", async () => {
    const client = fakeClient([rawFixture("response-refusal") as ArbiterResponse]);
    const err = await callArbiter(client, request(), { laws }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ArbiterDeclined);
    expect((err as ArbiterDeclined).category).toBe("general_harms");
    expect(client.calls).toHaveLength(1);
  });
});

const live = process.env.OWD_LIVE === "1" && Boolean(process.env.ANTHROPIC_API_KEY);

describe.skipIf(!live)("live smoke (OWD_LIVE=1, paid: one call)", () => {
  it("grants a blank-fields wish against the real API", async () => {
    const out = await callArbiter(anthropicClient(), request({ frameLine: GENESIS_FRAME_LINE }), { laws });
    expect(out.verdict).toBe("accrete");
    expect(out.price.at_seconds).toBeGreaterThanOrEqual(1);
  }, 180_000);
});
```

- [x] **Step 3: Run them to see them fail**

Run: `cd engine && npx vitest run test/arbiter.test.ts`
Expected: FAIL, `../src/arbiter.ts` cannot be found.

- [x] **Step 4: Implement**

**`engine/src/arbiter.ts`**

```ts
import Anthropic from "@anthropic-ai/sdk";
import { bannedHits } from "./banned.ts";
import { systemBlock } from "./laws.ts";
import { ArbiterOut } from "./schema.ts";
import type { Totals, Wish, WitnessMode } from "./schema.ts";
import { ARBITER_JSON_SCHEMA } from "./strict-schema.ts";
import type { StandingGrant } from "./apply.ts";

export const ARBITER_MODEL = "claude-opus-5-5";
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";
export const MAX_PROMPT_CHARS = 900;

export type ArbiterParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

/** The slice of a Messages response the arbiter reads. The SDK's BetaMessage satisfies it. */
export interface ArbiterResponse {
  model: string;
  stop_reason: string | null;
  stop_details: { category: string | null; explanation?: string | null } | null;
  content: ReadonlyArray<{ type: string; text?: string }>;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_creation_input_tokens: number | null;
    cache_read_input_tokens: number | null;
  };
}

export interface ArbiterClient {
  create(params: ArbiterParams): Promise<ArbiterResponse>;
}

export function anthropicClient(sdk: Anthropic = new Anthropic()): ArbiterClient {
  return { create: (params) => sdk.beta.messages.create(params) };
}

export interface ArbiterRequest {
  wish: Wish;
  mode: WitnessMode;
  standing: StandingGrant[];
  frameLine: string;
  totals: Totals;
}

export class ArbiterDeclined extends Error {
  readonly category: string | null;
  constructor(category: string | null, explanation: string | null) {
    super(`arbiter declined (category: ${category ?? "none"})${explanation ? `: ${explanation}` : ""}`);
    this.name = "ArbiterDeclined";
    this.category = category;
  }
}

export interface Violation {
  field: string;
  message: string;
  /** Banned-word hits are never printed to logs or transcripts. */
  secret?: boolean;
}

export class ArbiterInvalid extends Error {
  readonly violations: Violation[];
  constructor(violations: Violation[]) {
    super(`arbiter output invalid after one re-call: ${violations.map(publicText).join("; ")}`);
    this.name = "ArbiterInvalid";
    this.violations = violations;
  }
}

export function publicText(v: Violation): string {
  return v.secret ? `${v.field}: contains a banned word (masked)` : `${v.field}: ${v.message}`;
}

export interface CallRow {
  model: string;
  requested_model: string;
  stop_reason: string | null;
  attempt: number;
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens: number | null;
  cache_read_input_tokens: number | null;
}

function blank(v: string | null): string {
  return v === null || v.trim() === "" ? "(blank)" : v;
}

export function buildUserTurn(req: ArbiterRequest): string {
  const grants = req.standing.length
    ? req.standing.map((g) => `- ${g.id} | grant: ${g.grant} | price: ${g.price} | term: ${g.term}`).join("\n")
    : "(none)";
  const t = req.totals;
  return [
    `Wish: "${req.wish.text}"`,
    `Paid by: ${blank(req.wish.paid_by)}`,
    `Term: ${blank(req.wish.term)}`,
    `Witness mode: ${req.mode}`,
    `Frame: ${req.frameLine}`,
    `Standing grants:\n${grants}`,
    `Ledger: wishes ${t.wishes}, standing charges ${t.standing}, charge-wishes ${t.charge_wishes}, credits ${t.credits}`,
  ].join("\n");
}

export function buildParams(laws: string, userTurn: string): ArbiterParams {
  return {
    model: ARBITER_MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "high", format: { type: "json_schema", schema: ARBITER_JSON_SCHEMA } },
    system: systemBlock(laws),
    messages: [{ role: "user", content: userTurn }],
  };
}

function fold(s: string): string {
  return s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
}

/** Post-parse checks from the arbiter contract (master plan 1.3). */
export function validate(out: ArbiterOut, req: ArbiterRequest): Violation[] {
  const v: Violation[] = [];
  const taken = fold(out.price.taken_from);
  const sources = [
    req.wish.text,
    req.wish.paid_by ?? "",
    req.wish.term ?? "",
    ...req.standing.flatMap((g) => [g.wish, g.grant, g.price]),
  ].map(fold);
  if (taken === "" || !sources.some((s) => s.includes(taken))) {
    v.push({
      field: "price.taken_from",
      message: `"${out.price.taken_from}" is not words from the wish or from a standing grant`,
    });
  }
  const at = out.price.at_seconds;
  if (!Number.isInteger(at) || at < 1 || at > 4) {
    v.push({ field: "price.at_seconds", message: `${at} is not a whole number from 1 to 4` });
  }
  const ids = new Set(req.standing.map((g) => g.id));
  if (out.verdict === "fork") {
    if (out.contradicts === null || !ids.has(out.contradicts)) {
      v.push({ field: "contradicts", message: `a fork must name a standing grant id (got ${out.contradicts ?? "null"})` });
    }
  } else if (out.contradicts !== null) {
    v.push({ field: "contradicts", message: `an accrete must have contradicts null (got ${out.contradicts})` });
  }
  for (const [field, text] of [["grant.prompt", out.grant.prompt], ["price.prompt", out.price.prompt]] as const) {
    if (text.length >= MAX_PROMPT_CHARS) {
      v.push({ field, message: `${text.length} characters; must be under ${MAX_PROMPT_CHARS}` });
    }
  }
  const strings: Array<[string, string]> = [
    ["reading", out.reading],
    ["grant.text", out.grant.text],
    ["grant.prompt", out.grant.prompt],
    ["price.text", out.price.text],
    ["price.prompt", out.price.prompt],
    ["reasoning", out.reasoning],
  ];
  for (const [field, text] of strings) {
    for (const hit of bannedHits(text)) {
      v.push({ field, message: `uses "${hit}", which may not appear; reword without it`, secret: true });
    }
  }
  return v;
}

function parseResponse(res: ArbiterResponse, req: ArbiterRequest): { out?: ArbiterOut; violations: Violation[] } {
  if (res.stop_reason === "refusal") {
    throw new ArbiterDeclined(res.stop_details?.category ?? null, res.stop_details?.explanation ?? null);
  }
  if (res.stop_reason === "max_tokens") {
    return { violations: [{ field: "response", message: "output was cut off at max_tokens; answer more briefly" }] };
  }
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { violations: [{ field: "response", message: "not valid JSON" }] };
  }
  const parsed = ArbiterOut.safeParse(json);
  if (!parsed.success) {
    return {
      violations: parsed.error.issues.map((i) => ({ field: i.path.join(".") || "response", message: i.message })),
    };
  }
  return { out: parsed.data, violations: validate(parsed.data, req) };
}

function retryTurn(userTurn: string, violations: Violation[]): string {
  return `${userTurn}\n\nYour previous answer broke these rules:\n${violations
    .map((x) => `- ${x.field}: ${x.message}`)
    .join("\n")}\nAnswer again, fixing every one.`;
}

export interface CallOptions {
  laws: string;
  onCall?: (row: CallRow) => void;
}

/**
 * One wish -> one ArbiterOut. A refusal throws ArbiterDeclined (no retry). A failed
 * validation re-calls once with the violations quoted, then throws ArbiterInvalid.
 */
export async function callArbiter(client: ArbiterClient, req: ArbiterRequest, opts: CallOptions): Promise<ArbiterOut> {
  const userTurn = buildUserTurn(req);
  let turn = userTurn;
  let last: Violation[] = [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const params = buildParams(opts.laws, turn);
    const res = await client.create(params);
    opts.onCall?.({
      model: res.model,
      requested_model: ARBITER_MODEL,
      stop_reason: res.stop_reason,
      attempt,
      input_tokens: res.usage.input_tokens,
      output_tokens: res.usage.output_tokens,
      cache_creation_input_tokens: res.usage.cache_creation_input_tokens,
      cache_read_input_tokens: res.usage.cache_read_input_tokens,
    });
    const { out, violations } = parseResponse(res, req);
    if (out && violations.length === 0) return out;
    last = violations;
    turn = retryTurn(userTurn, violations);
  }
  throw new ArbiterInvalid(last);
}
```

- [x] **Step 5: Run them to see them pass**

Run: `cd engine && npx vitest run test/arbiter.test.ts`
Expected: PASS, 18 tests, 1 skipped (the live smoke test). Do not run the live test here; it is paid and runs on the controller's word: `OWD_LIVE=1 npx vitest run test/arbiter.test.ts` with the key from the hub's env file.

- [x] **Step 6: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/src/arbiter.ts engine/test/fake-client.ts engine/test/arbiter.test.ts
git commit -m "Engine: arbiter call (strict schema, adaptive thinking, fallbacks), validation and one re-call" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Task 6: Witness modes (master plan 1.4)

**Run: Sonnet 5.5 · high · subagent**

D4 and D10: `readback` shows the reading and fields first, "take" stamps `witnessed_at`, "reword" discards and re-calls; `silent` stamps at the call's completion and the reading goes to the log. `t_grant = witnessed_at`; `t_price = witnessed_at + at_seconds`.

**Files:**
- Create: `engine/src/witness.ts`, `engine/test/witness.test.ts`

- [x] **Step 1: Write the failing test**

**`engine/test/witness.test.ts`**

```ts
import { describe, expect, it, vi } from "vitest";
import { readbackText, stamp, witness } from "../src/witness.ts";
import { T0, clock, fixture, wish } from "./fixtures.ts";

describe("stamp", () => {
  it("sets t_grant to witnessed_at and t_price to witnessed_at + at_seconds", () => {
    expect(stamp(fixture("accrete-lamps"), T0)).toEqual({
      witnessed_at: "2026-11-02T10:00:00.000Z",
      t_grant: "2026-11-02T10:00:00.000Z",
      t_price: "2026-11-02T10:00:03.000Z",
    });
  });
});

describe("witness", () => {
  it("silent: one call, no confirmation, stamped at the call's completion", async () => {
    const now = clock();
    const confirm = vi.fn();
    const call = vi.fn(async () => {
      now(); // the call takes a second
      return fixture("accrete-rain");
    });
    const w = await witness("silent", call, { now, confirm });
    expect(call).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    expect(w.stamps.witnessed_at).toBe("2026-11-02T10:00:01.000Z");
    expect(w.rewords).toBe(0);
  });

  it("readback: reword discards and re-calls; take stamps", async () => {
    const outs = [fixture("accrete-lamps"), fixture("accrete-rain")];
    const call = vi.fn(async () => outs.shift() ?? fixture("accrete-rain"));
    const confirm = vi.fn().mockResolvedValueOnce("reword").mockResolvedValueOnce("take");
    const w = await witness("readback", call, { now: () => T0, confirm });
    expect(call).toHaveBeenCalledTimes(2);
    expect(confirm.mock.calls[0]?.[0].price.taken_from).toBe("the trains' lamps");
    expect(w.out.price.taken_from).toBe("rain");
    expect(w.rewords).toBe(1);
    expect(w.stamps.t_price).toBe("2026-11-02T10:00:02.000Z");
  });

  it("readback: stops after maxRewords", async () => {
    const call = vi.fn(async () => fixture("accrete-rain"));
    await expect(witness("readback", call, { now: () => T0, confirm: async () => "reword", maxRewords: 2 })).rejects.toThrow(
      "reworded 2 times",
    );
    expect(call).toHaveBeenCalledTimes(3);
  });
});

describe("readbackText", () => {
  it("shows the wish, the reading and both fields", () => {
    const t = readbackText(wish("Let it rain."), fixture("accrete-rain"));
    expect(t).toContain("Wish:    Let it rain.");
    expect(t).toContain("Reading: Let rain fall on the yard.");
    expect(t).toContain("Paid by: nearest");
    expect(t).toContain("Term:    forever");
  });
});
```

- [x] **Step 2: Run it to see it fail**

Run: `cd engine && npx vitest run test/witness.test.ts`
Expected: FAIL, `../src/witness.ts` cannot be found.

- [x] **Step 3: Implement**

**`engine/src/witness.ts`**

```ts
import type { ArbiterOut, Wish, WitnessMode } from "./schema.ts";
import type { Stamps } from "./world.ts";

/** t_grant = witnessed_at; t_price = witnessed_at + price.at_seconds. */
export function stamp(out: ArbiterOut, at: Date): Stamps {
  const iso = at.toISOString();
  return {
    witnessed_at: iso,
    t_grant: iso,
    t_price: new Date(at.getTime() + out.price.at_seconds * 1000).toISOString(),
  };
}

export type Decision = "take" | "reword";

export interface WitnessDeps {
  now: () => Date;
  /** Readback only: shown the reading and fields, answers take or reword. */
  confirm: (out: ArbiterOut) => Promise<Decision>;
  maxRewords?: number;
}

export interface Witnessed {
  out: ArbiterOut;
  stamps: Stamps;
  rewords: number;
}

/**
 * readback: the reading is shown first; "take" stamps witnessed_at, "reword" discards and re-calls.
 * silent: witnessed_at is the call's completion time; the reading goes to the log only.
 */
export async function witness(
  mode: WitnessMode,
  call: () => Promise<ArbiterOut>,
  deps: WitnessDeps,
): Promise<Witnessed> {
  const maxRewords = deps.maxRewords ?? 3;
  let rewords = 0;
  for (;;) {
    const out = await call();
    if (mode === "silent") return { out, stamps: stamp(out, deps.now()), rewords };
    const decision = await deps.confirm(out);
    if (decision === "take") return { out, stamps: stamp(out, deps.now()), rewords };
    rewords += 1;
    if (rewords > maxRewords) throw new Error(`reworded ${maxRewords} times; stopping`);
  }
}

export function readbackText(wish: Wish, out: ArbiterOut): string {
  return [
    `Wish:    ${wish.text}`,
    `Reading: ${out.reading}`,
    `Paid by: ${out.fields.paid_by}`,
    `Term:    ${out.fields.term}`,
  ].join("\n");
}
```

- [x] **Step 4: Run it to see it pass**

Run: `cd engine && npx vitest run test/witness.test.ts`
Expected: PASS, 5 tests.

- [x] **Step 5: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/src/witness.ts engine/test/witness.test.ts
git commit -m "Engine: readback and silent witness modes, grant and price timestamps" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Task 7: Seeds, transcripts and the CLI (master plan 1.4)

**Run: Sonnet 5.5 · high · subagent**

Commands (from the repo root; `npm run engine --` runs `node engine/src/cli.ts`):

```
npm run engine -- wish "<text>" [--paid-by X] [--term Y] [--witness readback|silent] [--branch ID] [--world PATH] --yes
npm run engine -- seeds run seeds.yaml --witness readback|silent|both --dry [--out DIR] --yes
npm run engine -- ledger [--branch ID] [--world PATH]
```

Exit codes: 0 ok, 1 failed (declined, invalid, missing world), 2 usage, 3 refused (no `--yes`), matching the studio Runway client.

**Files:**
- Create: `engine/src/seeds.ts`, `engine/src/transcript.ts`, `engine/src/log.ts`, `engine/src/cli.ts`
- Create: `engine/test/seeds.test.ts`, `engine/test/cli.test.ts`

- [x] **Step 1: Write the failing tests**

**`engine/test/seeds.test.ts`**

```ts
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadSeeds, seedWish } from "../src/seeds.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));

describe("seeds", () => {
  it("loads the ten seeds from the repo's seeds.yaml", () => {
    const seeds = loadSeeds(SEEDS);
    expect(seeds.map((s) => s.id)).toEqual(["s01", "s02", "s03", "s04", "s05", "s06", "s07", "s08", "s09", "s10"]);
    expect(seeds.filter((s) => s.expect === "fork").map((s) => s.id)).toEqual(["s06", "s08", "s09"]);
  });

  it("keeps role and expect out of the wish", () => {
    const [first] = loadSeeds(SEEDS);
    if (!first) throw new Error("no seeds");
    expect(seedWish(first)).toEqual({ text: "Let it rain.", paid_by: null, term: null });
  });
});
```

**`engine/test/cli.test.ts`**

```ts
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArbiterClient, ArbiterResponse } from "../src/arbiter.ts";
import { resetBannedForTests } from "../src/banned.ts";
import { main } from "../src/cli.ts";
import type { CliDeps } from "../src/cli.ts";
import { parseWorld } from "../src/world.ts";
import type { Decision } from "../src/witness.ts";
import { echoClient, fakeClient, userText } from "./fake-client.ts";
import { BANNED_FIXTURE, clock, rawFixture } from "./fixtures.ts";

const SEEDS = fileURLToPath(new URL("../../seeds.yaml", import.meta.url));

function setup(client: ArbiterClient, confirm: () => Promise<Decision> = async () => "take") {
  const cwd = mkdtempSync(join(tmpdir(), "owd-cli-"));
  copyFileSync(SEEDS, join(cwd, "seeds.yaml"));
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    cwd,
    client: () => client,
    now: clock(),
    out: (l) => out.push(l),
    err: (l) => err.push(l),
    confirm,
  };
  return { cwd, out, err, deps };
}

beforeEach(() => {
  vi.stubEnv("OWD_BANNED_FILE", BANNED_FIXTURE);
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetBannedForTests();
});

describe("engine seeds run --dry", () => {
  it("prints the call count and refuses without --yes (exit 3)", async () => {
    const client = echoClient();
    const { deps, out, err } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--dry"], deps)).toBe(3);
    expect(out.join("\n")).toContain("20 arbiter calls");
    expect(err.join("\n")).toContain("Refusing without --yes.");
    expect(client.calls).toHaveLength(0);
  });

  it("refuses a non-dry run in this sub-plan (exit 2)", async () => {
    const { deps } = setup(echoClient());
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--yes"], deps)).toBe(2);
  });

  it("writes both transcripts, logs 20 calls, and leaves world.json alone", async () => {
    const client = echoClient();
    const { deps, cwd } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "both", "--dry", "--yes"], deps)).toBe(0);

    const readback = readFileSync(join(cwd, "runs/round0-readback.md"), "utf8");
    const silent = readFileSync(join(cwd, "runs/round0-silent.md"), "utf8");
    for (const t of [readback, silent]) {
      expect(t.match(/^## s\d\d · /gm)).toHaveLength(10);
      expect(t).toContain("| trunk | - | 10 | 10 | 45 | 0 |");
    }
    expect(readback).toContain("Shown before the stamp:");
    expect(readback).toContain("Taken automatically (no one at the terminal)");
    expect(readback.indexOf("> Reading:")).toBeLessThan(readback.indexOf("- Verdict:"));
    expect(silent).toContain("- Log, reading:");
    expect(silent).not.toContain("Shown before the stamp:");

    expect(existsSync(join(cwd, "world/world.json"))).toBe(false);

    const rows = readFileSync(join(cwd, "runs/arbiter-calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(rows).toHaveLength(20);
    expect(Object.keys(rows[0])).toEqual([
      "time", "label", "model", "requested_model", "stop_reason", "attempt",
      "input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens",
    ]);
    expect(rows[0].label).toBe("round0:readback:s01");
    expect(rows[0].time).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
  });

  it("never sends a seed's role or expect to the arbiter", async () => {
    const client = echoClient();
    const { deps } = setup(client);
    await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps);
    const allowed = /^(Wish: |Paid by: |Term: |Witness mode: |Frame: |Standing grants:$|Ledger: |- n\d{3} \| |\(none\)$)/;
    for (const call of client.calls) {
      for (const line of userText(call).split("\n")) expect(line).toMatch(allowed);
    }
  });

  it("records a declined seed in the transcript and carries on", async () => {
    const refusal = rawFixture("response-refusal") as ArbiterResponse;
    const echo = echoClient();
    let n = 0;
    const client: ArbiterClient = { create: async (p) => (n++ === 0 ? refusal : echo.create(p)) };
    const { deps, cwd } = setup(client);
    expect(await main(["seeds", "run", "seeds.yaml", "--witness", "silent", "--dry", "--yes"], deps)).toBe(0);
    const t = readFileSync(join(cwd, "runs/round0-silent.md"), "utf8");
    expect(t).toContain("**No grant.** arbiter declined (category: general_harms)");
    expect(t).toContain("| trunk | - | 9 |");
  });
});

describe("engine wish", () => {
  it("refuses without --yes (exit 3)", async () => {
    const { deps } = setup(echoClient());
    expect(await main(["wish", "Let it rain."], deps)).toBe(3);
  });

  it("silent: witnesses, applies and saves world.json; ledger reads it back", async () => {
    const { deps, cwd, out } = setup(echoClient());
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], deps)).toBe(0);
    const world = parseWorld(readFileSync(join(cwd, "world/world.json"), "utf8"));
    expect(world.genesis.mode).toBe("silent");
    expect(world.nodes.map((n) => [n.id, n.branch, n.wish.text])).toEqual([["n001", "trunk", "Let it rain."]]);
    expect(out.join("\n")).toContain("Verdict: accrete -> node n001 on trunk");
    out.length = 0;
    expect(await main(["ledger"], deps)).toBe(0);
    expect(out).toEqual(["trunk: wishes 1 · standing 1 · charge-wishes 0 · credits 0"]);
  });

  it("readback: reword re-calls, take stamps", async () => {
    const client = echoClient();
    const confirm = vi.fn<() => Promise<Decision>>().mockResolvedValueOnce("reword").mockResolvedValueOnce("take");
    const { deps } = setup(client, confirm);
    expect(await main(["wish", "Let it rain.", "--witness", "readback", "--yes"], deps)).toBe(0);
    expect(client.calls).toHaveLength(2);
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("exits 1 on a refusal and writes nothing", async () => {
    const { deps, cwd, err } = setup(fakeClient([rawFixture("response-refusal") as ArbiterResponse]));
    expect(await main(["wish", "Let it rain.", "--witness", "silent", "--yes"], deps)).toBe(1);
    expect(err.join("\n")).toContain("arbiter declined");
    expect(existsSync(join(cwd, "world/world.json"))).toBe(false);
  });
});

describe("engine ledger", () => {
  it("exits 1 when there is no world", async () => {
    const { deps } = setup(echoClient());
    expect(await main(["ledger"], deps)).toBe(1);
  });
});
```

- [x] **Step 2: Run them to see them fail**

Run: `cd engine && npx vitest run test/seeds.test.ts test/cli.test.ts`
Expected: FAIL, `../src/seeds.ts` and `../src/cli.ts` cannot be found.

- [x] **Step 3: Implement**

**`engine/src/seeds.ts`**

```ts
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";
import type { Wish } from "./schema.ts";

export const Seed = z.object({
  id: z.string(),
  text: z.string(),
  paid_by: z.string().nullable(),
  term: z.string().nullable(),
  role: z.string(),
  expect: z.enum(["accrete", "fork"]),
});
export type Seed = z.infer<typeof Seed>;

export const SeedsFile = z.object({ version: z.literal(1), seeds: z.array(Seed).min(1) });

export function loadSeeds(path: string): Seed[] {
  return SeedsFile.parse(parse(readFileSync(path, "utf8"))).seeds;
}

/** Only the wish form's fields reach the arbiter; role and expect never do. */
export function seedWish(s: Seed): Wish {
  return { text: s.text, paid_by: s.paid_by, term: s.term };
}
```

**`engine/src/log.ts`**

```ts
import { mkdirSync, openSync, writeSync, fsyncSync, closeSync } from "node:fs";
import { dirname } from "node:path";

/** Append one JSON line with a UTC `time` first, then fsync. */
export function appendJsonl(path: string, row: Record<string, unknown>): void {
  mkdirSync(dirname(path), { recursive: true });
  const fd = openSync(path, "a");
  try {
    writeSync(fd, JSON.stringify({ time: new Date().toISOString(), ...row }) + "\n");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}
```

**`engine/src/transcript.ts`**

```ts
import { ARBITER_MODEL } from "./arbiter.ts";
import { ledger } from "./ledger.ts";
import type { Node, World, WitnessMode } from "./schema.ts";
import type { Seed } from "./seeds.ts";

export type Entry = { seed: Seed; rewords: number } & ({ node: Node } | { error: string });

function q(s: string): string {
  return s.replace(/\n/g, " ");
}

function section(mode: WitnessMode, e: Entry): string {
  const head = [`## ${e.seed.id} · "${q(e.seed.text)}"`, "", `Role: ${e.seed.role} · expected: ${e.seed.expect}`, ""];
  if ("error" in e) return [...head, `**No grant.** ${e.error}`, ""].join("\n");
  const a = e.node.arbiter;
  const witnessLines =
    mode === "readback"
      ? [
          "Shown before the stamp:",
          "",
          `> Reading: ${q(a.reading)}`,
          `> Paid by: ${q(a.fields.paid_by)} · Term: ${q(a.fields.term)}`,
          "",
          `Taken automatically (no one at the terminal) at ${e.node.witnessed_at}.`,
        ]
      : [`Witnessed at ${e.node.witnessed_at} (call completion). The reading went to the log.`];
  const body = [
    `- Verdict: ${a.verdict} (expected ${e.seed.expect})${a.contradicts ? `, contradicts ${a.contradicts}` : ""}; node ${e.node.id} on ${e.node.branch}`,
    `- Grant: ${q(a.grant.text)} (t_grant ${e.node.t_grant})`,
    `- Price: ${q(a.price.text)} (at ${a.price.at_seconds} s, t_price ${e.node.t_price})`,
    `- Taken from: "${q(a.price.taken_from)}"`,
    `- Debt: ${a.debt.kind}`,
    `- Grant prompt: ${q(a.grant.prompt)}`,
    `- Price prompt: ${q(a.price.prompt)}`,
    ...(mode === "silent" ? [`- Log, reading: ${q(a.reading)} (paid by ${q(a.fields.paid_by)}, term ${q(a.fields.term)})`] : []),
    `- Reasoning: ${q(a.reasoning)}`,
  ];
  return [...head, ...witnessLines, "", ...body, ""].join("\n");
}

export function renderTranscript(mode: WitnessMode, entries: Entry[], world: World, calls: number, at: Date): string {
  const rows = world.branches.map((b) => {
    const t = ledger(world, b.id);
    return `| ${b.id} | ${b.from_node ?? "-"} | ${t.wishes} | ${t.standing} | ${t.charge_wishes} | ${t.credits} |`;
  });
  return [
    `# Round 0 · ${mode}`,
    "",
    `Text only: no Runway call, and world/world.json is not touched. ${entries.length} seeds, ${calls} arbiter calls (${ARBITER_MODEL}). Written ${at.toISOString()}.`,
    "",
    ...entries.map((e) => section(mode, e)),
    "## Ledger",
    "",
    "| Branch | From | Wishes | Standing | Charge-wishes | Credits |",
    "|---|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
}
```

**`engine/src/cli.ts`**

```ts
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { ARBITER_MODEL, ArbiterDeclined, ArbiterInvalid, anthropicClient, callArbiter } from "./arbiter.ts";
import type { ArbiterClient, ArbiterRequest } from "./arbiter.ts";
import { ownNodes } from "./graph.ts";
import { GENESIS_FRAME_LINE, loadLaws } from "./laws.ts";
import { ledger } from "./ledger.ts";
import { appendJsonl } from "./log.ts";
import { WitnessMode } from "./schema.ts";
import type { ArbiterOut, Wish, World } from "./schema.ts";
import { loadSeeds, seedWish } from "./seeds.ts";
import { renderTranscript } from "./transcript.ts";
import type { Entry } from "./transcript.ts";
import { readbackText, witness } from "./witness.ts";
import type { Decision } from "./witness.ts";
import { apply, standingGrants } from "./apply.ts";
import { DEFAULT_GENESIS, TRUNK, loadWorld, newWorld, saveWorld } from "./world.ts";

export const EXIT = { ok: 0, failed: 1, usage: 2, refused: 3 } as const;
const COST_PER_CALL_USD = 0.05; // D11: about 5 cents a wish

export interface CliDeps {
  cwd: string;
  client: () => ArbiterClient;
  now: () => Date;
  out: (line: string) => void;
  err: (line: string) => void;
  /** Readback at a terminal: show the reading, answer take or reword. */
  confirm: (wish: Wish, out: ArbiterOut) => Promise<Decision>;
}

const USAGE = `usage:
  engine wish "<text>" [--paid-by X] [--term Y] [--witness readback|silent] [--branch ID] [--world PATH] --yes
  engine seeds run <seeds.yaml> --witness readback|silent|both --dry [--out DIR] --yes
  engine ledger [--branch ID] [--world PATH]`;

function request(world: World, branch: string, wish: Wish, mode: WitnessMode): ArbiterRequest {
  return { wish, mode, standing: standingGrants(world, branch), frameLine: GENESIS_FRAME_LINE, totals: ledger(world, branch) };
}

function totalsLine(world: World, branchId: string): string {
  const t = ledger(world, branchId);
  return `${branchId}: wishes ${t.wishes} · standing ${t.standing} · charge-wishes ${t.charge_wishes} · credits ${t.credits}`;
}

async function cmdWish(args: string[], deps: CliDeps): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      "paid-by": { type: "string" },
      term: { type: "string" },
      witness: { type: "string" },
      branch: { type: "string", default: TRUNK },
      world: { type: "string", default: "world/world.json" },
      yes: { type: "boolean", default: false },
    },
  });
  const text = positionals.join(" ").trim();
  if (!text) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const modeArg = values.witness === undefined ? undefined : WitnessMode.safeParse(values.witness);
  if (modeArg && !modeArg.success) {
    deps.err("--witness must be readback or silent");
    return EXIT.usage;
  }
  deps.out(`engine wish: one paid arbiter call (${ARBITER_MODEL}) per take or reword, about $${COST_PER_CALL_USD.toFixed(2)} each.`);
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  const worldPath = resolve(deps.cwd, values.world);
  let world = existsSync(worldPath)
    ? await loadWorld(worldPath)
    : newWorld({ ...DEFAULT_GENESIS, mode: modeArg?.data ?? DEFAULT_GENESIS.mode });
  const mode = modeArg?.data ?? world.genesis.mode;
  const wish: Wish = { text, paid_by: values["paid-by"] ?? null, term: values.term ?? null };
  const laws = loadLaws();
  const client = deps.client();
  const callsPath = resolve(deps.cwd, "runs/arbiter-calls.jsonl");
  try {
    const w = await witness(
      mode,
      () =>
        callArbiter(client, request(world, values.branch, wish, mode), {
          laws,
          onCall: (row) => appendJsonl(callsPath, { label: "wish", ...row }),
        }),
      { now: deps.now, confirm: (out) => deps.confirm(wish, out) },
    );
    const applied = apply(world, { branch: values.branch, wish, arbiter: w.out, stamps: w.stamps, source: "seed" });
    world = applied.world;
    mkdirSync(resolve(worldPath, ".."), { recursive: true });
    await saveWorld(worldPath, world);
    const a = w.out;
    if (mode === "silent") deps.out(readbackText(wish, a));
    deps.out(`Verdict: ${a.verdict}${a.contradicts ? ` (contradicts ${a.contradicts})` : ""} -> node ${applied.node.id} on ${applied.branch.id}`);
    deps.out(`Grant at ${w.stamps.t_grant}: ${a.grant.text}`);
    deps.out(`Price at ${w.stamps.t_price}: ${a.price.text} (taken from "${a.price.taken_from}", ${a.debt.kind})`);
    deps.out(`Reasoning: ${a.reasoning}`);
    deps.out(totalsLine(world, applied.branch.id));
    return EXIT.ok;
  } catch (e) {
    if (e instanceof ArbiterDeclined || e instanceof ArbiterInvalid) {
      deps.err(e.message);
      return EXIT.failed;
    }
    throw e;
  }
}

async function cmdSeedsRun(args: string[], deps: CliDeps): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      witness: { type: "string", default: "both" },
      dry: { type: "boolean", default: false },
      out: { type: "string", default: "runs" },
      world: { type: "string", default: "world/world.json" },
      yes: { type: "boolean", default: false },
    },
  });
  const file = positionals[0];
  if (!file) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  if (!values.dry) {
    deps.err("Only --dry seed runs exist until sub-plan B (render) lands.");
    return EXIT.usage;
  }
  const modes: WitnessMode[] =
    values.witness === "both" ? ["readback", "silent"] : values.witness === "readback" || values.witness === "silent" ? [values.witness] : [];
  if (modes.length === 0) {
    deps.err("--witness must be readback, silent or both");
    return EXIT.usage;
  }
  const seeds = loadSeeds(resolve(deps.cwd, file));
  const calls = seeds.length * modes.length;
  deps.out(
    `seeds run --dry: ${calls} arbiter calls (${ARBITER_MODEL}; up to ${calls * 2} with re-calls), about $${(calls * COST_PER_CALL_USD).toFixed(2)}. No Runway call; world/world.json is not touched.`,
  );
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  const worldPath = resolve(deps.cwd, values.world);
  const genesis = existsSync(worldPath) ? (await loadWorld(worldPath)).genesis : DEFAULT_GENESIS;
  const laws = loadLaws();
  const client = deps.client();
  const callsPath = resolve(deps.cwd, "runs/arbiter-calls.jsonl");
  const outDir = resolve(deps.cwd, values.out);
  mkdirSync(outDir, { recursive: true });
  for (const mode of modes) {
    let world = newWorld({ ...genesis, mode });
    const entries: Entry[] = [];
    let made = 0;
    for (const seed of seeds) {
      const wish = seedWish(seed);
      try {
        const w = await witness(
          mode,
          () =>
            callArbiter(client, request(world, TRUNK, wish, mode), {
              laws,
              onCall: (row) => {
                made += 1;
                appendJsonl(callsPath, { label: `round0:${mode}:${seed.id}`, ...row });
              },
            }),
          { now: deps.now, confirm: async () => "take" },
        );
        const applied = apply(world, { branch: TRUNK, wish, arbiter: w.out, stamps: w.stamps, source: "seed" });
        world = applied.world;
        entries.push({ seed, rewords: w.rewords, node: applied.node });
      } catch (e) {
        if (!(e instanceof ArbiterDeclined || e instanceof ArbiterInvalid)) throw e;
        entries.push({ seed, rewords: 0, error: e.message });
      }
    }
    const path = resolve(outDir, `round0-${mode}.md`);
    writeFileSync(path, renderTranscript(mode, entries, world, made, deps.now()), "utf8");
    deps.out(`wrote ${path} (${ownNodes(world, TRUNK).length} on the trunk, ${world.branches.length - 1} forks)`);
  }
  return EXIT.ok;
}

async function cmdLedger(args: string[], deps: CliDeps): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { branch: { type: "string" }, world: { type: "string", default: "world/world.json" } },
  });
  const worldPath = resolve(deps.cwd, values.world);
  if (!existsSync(worldPath)) {
    deps.err(`no world at ${values.world}`);
    return EXIT.failed;
  }
  const world = await loadWorld(worldPath);
  const ids = values.branch ? [values.branch] : world.branches.map((b) => b.id);
  for (const id of ids) {
    const b = world.branches.find((x) => x.id === id);
    if (!b) {
      deps.err(`no branch "${id}"`);
      return EXIT.failed;
    }
    deps.out(totalsLine(world, id));
    if (b.from_node) {
      const i = b.inherited;
      deps.out(`  opened at ${b.from_node} owing: wishes ${i.wishes} · standing ${i.standing} · charge-wishes ${i.charge_wishes} · credits ${i.credits}`);
    }
  }
  return EXIT.ok;
}

export async function main(argv: string[], deps: CliDeps): Promise<number> {
  const [cmd, ...rest] = argv;
  if (cmd === "wish") return cmdWish(rest, deps);
  if (cmd === "seeds" && rest[0] === "run") return cmdSeedsRun(rest.slice(1), deps);
  if (cmd === "ledger") return cmdLedger(rest, deps);
  deps.err(USAGE);
  return EXIT.usage;
}

async function askTake(wish: Wish, out: ArbiterOut): Promise<Decision> {
  process.stdout.write(`${readbackText(wish, out)}\n`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      const a = (await rl.question("take or reword? [t/r] ")).trim().toLowerCase();
      if (a === "t" || a === "take") return "take";
      if (a === "r" || a === "reword") return "reword";
    }
  } finally {
    rl.close();
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main(process.argv.slice(2), {
    cwd: process.cwd(),
    client: () => anthropicClient(),
    now: () => new Date(),
    out: (l) => process.stdout.write(`${l}\n`),
    err: (l) => process.stderr.write(`${l}\n`),
    confirm: askTake,
  }).then(
    (code) => {
      process.exitCode = code;
    },
    (e: unknown) => {
      process.stderr.write(`${e instanceof Error ? e.stack ?? e.message : String(e)}\n`);
      process.exitCode = EXIT.failed;
    },
  );
}
```

- [x] **Step 4: Run them to see them pass**

Run: `cd engine && npx vitest run test/seeds.test.ts test/cli.test.ts`
Expected: PASS, 12 tests.

- [x] **Step 5: Smoke the real entry point (free; no call is made)**

```bash
npm run --silent engine -- seeds run seeds.yaml --witness both --dry; echo "exit=$?"
```

Expected:

```
seeds run --dry: 20 arbiter calls (claude-opus-5-5; up to 40 with re-calls), about $1.00. No Runway call; world/world.json is not touched.
Refusing without --yes.
exit=3
```

Do not add `--yes`: the paid round 0 is master plan task 2.1.

- [x] **Step 6: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add engine/src/seeds.ts engine/src/transcript.ts engine/src/log.ts engine/src/cli.ts engine/test/seeds.test.ts engine/test/cli.test.ts
git commit -m "Engine: CLI wish, seeds run --dry (round-0 transcripts) and ledger" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Task 8: README and STATUS (master plan 1.4)

**Run: Sonnet 5.5 · high · subagent**

**Files:**
- Modify: `README.md` (the "Run it with your own keys" section), `STATUS.md` (Next)

- [x] **Step 1: Replace the README's run section** (from `## Run it with your own keys` up to `## Status`) with:

````markdown
## Run it with your own keys

You need Node 24, `ANTHROPIC_API_KEY` for the arbiter and, from the render phase on, `RUNWAYML_API_SECRET`.

```
npm install
npm test
npm run engine -- wish "Let it rain." --witness readback --yes
npm run engine -- ledger
```

Every paid command prints what it will spend and refuses without `--yes`. `OWD_BANNED_FILE` may name a file of words the arbiter's prompts must never contain, one regex per line.
````

- [x] **Step 2: STATUS.md "Next"** becomes: `Phase 2: round 0 (text only, about 20 arbiter calls), then Gates W and S.`

- [x] **Step 3: The gate**, then commit

```bash
npm test && npm run check && npm run lint && "$P02_SCAN" .
git add README.md STATUS.md
git commit -m "README: how to run the engine CLI; STATUS: next is round 0" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## For the 1.5 reviewer

Read this sub-plan and the code against the laws and the two contracts, then check:

1. **Law 1, witness:** every node carries `witnessed_at`, `t_grant`, `t_price`; `t_grant = witnessed_at`, `t_price = witnessed_at + at_seconds`; readback stamps at "take", silent at call completion.
2. **Law 2, nearest:** `taken_from` is checked against the wish and the standing grants only; a payer who is not there is redirected by a house rule, and the reading must say so.
3. **Law 3, one world:** an accrete appends; a fork opens a branch owing the parent's ledger at that moment; the branch's later ledger adds only its own wishes and its history's standing ticks (decision 14).
4. **Law 4, shown:** `reasoning` appears in the CLI output and in both transcripts.
5. **Arbiter contract:** `ArbiterOut` fields match the master plan exactly; the user turn carries wish, fields, mode, standing grants, frame line and totals; the system block is `laws.md` + house rules with `cache_control`; the call shape matches the table and the claude-api skill.
6. **World contract:** `World`, `Node`, `Lane`, `Clip`, `Totals` match the master plan field for field.
7. **Money:** no code path calls the API without `--yes`; `seeds run` never writes `world/world.json`; every call writes one `runs/arbiter-calls.jsonl` row.
8. **Clearance:** no real banned term anywhere (only the dummy fixture), no absolute paths, no secret-store references; the scan prints `p02-scan: clean`.
9. **Decisions 9–18** are either accepted or changed in this file before Phase 2.

## Verification (master plan items 1–2)

1. `npm test` green (engine; web is a stub until Phase 5) and `npm run check` silent.
2. `seeds run --dry` on the ten seeds produces both `runs/round0-*.md` shapes with the injected client: `engine/test/cli.test.ts` "writes both transcripts, logs 20 calls, and leaves world.json alone".

## Out of scope (later sub-plans)

- Runway client, spend-log rows, credit caps, downloads, `engine render`, `engine eval` (sub-plan B).
- `frames.ts` (crop, last frame) and `chain.ts` (probe/final, regen, `frame_in`) (sub-plan B).
- `engine export` and everything in `web/` (sub-plan C).
- The room: Access, D1, `/api/*`, R2, `engine witness` (sub-plan D).
- The film (sub-plan E).
- Running round 0 itself (master plan 2.1).
