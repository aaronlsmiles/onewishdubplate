import { closeSync, existsSync, mkdirSync, openSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import type { ParseArgsConfig } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import {
  ARBITER_MODEL,
  ArbiterDeclined,
  ArbiterInvalid,
  WishBanned,
  anthropicClient,
  callArbiter,
  wishIsBanned,
} from "./arbiter.ts";
import type { ArbiterClient, ArbiterRequest } from "./arbiter.ts";
import { BannedListError, maskBanned, maskDeep } from "./banned.ts";
import { loadBannedFromEnv } from "./banned-node.ts";
import { ownNodes } from "./graph.ts";
import { GENESIS_FRAME_LINE } from "./laws.ts";
import { loadLaws } from "./laws-node.ts";
import { ledger } from "./ledger.ts";
import { appendJsonl } from "./log.ts";
import { WISH_MAX_CHARS, Wish as WishSchema, WitnessMode, stripControls } from "./schema.ts";
import type { ArbiterOut, Wish, World } from "./schema.ts";
import { loadSeeds, seedWish } from "./seeds.ts";
import { renderTranscript } from "./transcript.ts";
import type { Entry } from "./transcript.ts";
import { readbackText, witness } from "./witness.ts";
import { apply, standingGrants } from "./apply.ts";
import { DEFAULT_GENESIS, TRUNK, newWorld } from "./world-core.ts";
import { loadWorld, saveWorld } from "./world-store.ts";

export const EXIT = { ok: 0, failed: 1, usage: 2, refused: 3 } as const;
const COST_PER_CALL_USD = 0.05; // D11: about 5 cents a wish
/** The answer may be re-called once when it breaks a rule; nothing else makes a second call. */
const CALLS_PER_ANSWER_WORST = 2;

export interface CliDeps {
  cwd: string;
  client: () => ArbiterClient;
  now: () => Date;
  out: (line: string) => void;
  err: (line: string) => void;
  /** Readback at a terminal: show the reading; resolves on take, rejects if the input closes first. */
  confirm: (wish: Wish, out: ArbiterOut) => Promise<void>;
  /** The compiled banned list; throws BannedListError when it cannot be had. */
  loadBanned: () => RegExp[];
  /** stdin is a terminal (readback needs one). */
  interactive: boolean;
}

const USAGE = `usage:
  engine wish "<text>" [--paid-by X] [--term Y] [--witness readback|silent] [--branch ID] [--world PATH] --yes
  engine seeds run <seeds.yaml> --witness readback|silent|both --dry [--out DIR] --yes
  engine ledger [--branch ID] [--world PATH]

  --witness  readback is the project's mode and the default: you read the reading, then type take to stamp it
             (one wish: it can't be changed once read). silent stamps at call completion and is kept for comparison.
  --dry  text only: no Runway call, but it makes paid Claude calls
  --yes  required for any command that makes paid calls; without it the cost is printed and nothing runs
  OWD_BANNED_FILE: a file of regexes to keep out of prompts and outputs; an empty file is fine.
    The paid commands refuse to run without it (env var naming the file, kept outside the repo).`;

/** The wish form closed before an answer: nothing is stamped. */
export class WitnessClosed extends Error {
  constructor() {
    super("input closed before take; nothing was stamped");
    this.name = "WitnessClosed";
  }
}

/** A usage error: one line to stderr, exit 2. */
class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

/** parseArgs, with its errors turned into one-line usage errors. */
function parse<const T extends ParseArgsConfig>(config: T): ReturnType<typeof parseArgs<T>> {
  try {
    return parseArgs(config);
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && code.startsWith("ERR_PARSE_ARGS")) {
      throw new UsageError((e as Error).message.split("\n")[0] ?? "bad arguments");
    }
    throw e;
  }
}

function usd(n: number): string {
  return `$${(n * COST_PER_CALL_USD).toFixed(2)}`;
}

function request(world: World, branch: string, wish: Wish, mode: WitnessMode): ArbiterRequest {
  return { wish, mode, standing: standingGrants(world, branch), frameLine: GENESIS_FRAME_LINE, totals: ledger(world, branch) };
}

function totalsLine(world: World, branchId: string): string {
  const t = ledger(world, branchId);
  return `${branchId}: wishes ${t.wishes} · standing ${t.standing} · charge-wishes ${t.charge_wishes} · credits ${t.credits}`;
}

/** Make the directory and open each log for append once, so an unwritable path fails while it costs nothing. */
function openForAppend(dir: string, files: string[]): void {
  mkdirSync(dir, { recursive: true });
  for (const f of files) closeSync(openSync(f, "a"));
}

function errnoCode(e: unknown): string {
  return String((e as NodeJS.ErrnoException).code ?? (e instanceof Error ? e.name : "error"));
}

/**
 * Errors that cost one seed and let the round go on: the arbiter's own declines and invalid
 * answers, a banned wish, and transient API trouble (408, 409, 429, 5xx, connection). Anything
 * else (400/401/403/404, a failed log write, a bug) stops the round at once.
 */
function seedCanFail(e: unknown): boolean {
  if (e instanceof ArbiterDeclined || e instanceof ArbiterInvalid || e instanceof WishBanned) return true;
  if (e instanceof Anthropic.APIConnectionError) return true;
  if (e instanceof Anthropic.APIError) {
    const s = e.status;
    return s === 408 || s === 409 || s === 429 || (typeof s === "number" && s >= 500);
  }
  return false;
}

/** One line for a seed's error entry. Declines and invalid answers carry their own (masked) text. */
function errorLine(e: unknown): string {
  if (e instanceof ArbiterDeclined || e instanceof ArbiterInvalid || e instanceof WishBanned) return e.message;
  if (e instanceof Anthropic.APIError) return `Claude API error: ${e.message}`;
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  return String(e);
}

async function cmdWish(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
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
  const parsed = WishSchema.safeParse({ text, paid_by: values["paid-by"] ?? null, term: values.term ?? null });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    const name = field === "paid_by" ? "--paid-by" : field === "term" ? "--term" : "the wish";
    const raw = field === "paid_by" ? values["paid-by"] : field === "term" ? values.term : text;
    const n = stripControls(raw ?? "").length;
    deps.err(`${name} is ${n} characters; the limit is ${WISH_MAX_CHARS}`);
    return EXIT.usage;
  }
  const wish: Wish = parsed.data;
  if (!wish.text.trim()) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  if (wishIsBanned(wish, banned)) {
    deps.err(new WishBanned().message);
    return EXIT.usage;
  }
  const worst = CALLS_PER_ANSWER_WORST;
  deps.out(
    `engine wish: one paid arbiter call (${ARBITER_MODEL}), about ${usd(1)}; worst case ${worst} calls, about ${usd(worst)} (the second only if the first answer breaks a rule).`,
  );
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  const worldPath = resolve(deps.cwd, values.world);
  let world = existsSync(worldPath)
    ? await loadWorld(worldPath)
    : newWorld({ ...DEFAULT_GENESIS, mode: modeArg?.data ?? DEFAULT_GENESIS.mode });
  const mode = modeArg?.data ?? world.genesis.mode;
  if (!world.branches.some((b) => b.id === values.branch)) {
    deps.err(`no branch "${values.branch}"`);
    return EXIT.usage;
  }
  if (mode === "readback" && !deps.interactive) {
    deps.err("readback needs a terminal; use --witness silent");
    return EXIT.usage;
  }
  const laws = loadLaws();
  const client = deps.client();
  const callsPath = resolve(deps.cwd, "runs/arbiter-calls.jsonl");
  try {
    openForAppend(resolve(deps.cwd, "runs"), [callsPath]);
  } catch (e) {
    deps.err(`cannot write the run log in runs (${errnoCode(e)})`);
    return EXIT.failed;
  }
  try {
    const w = await witness(
      mode,
      () =>
        callArbiter(client, request(world, values.branch, wish, mode), {
          laws,
          banned,
          onCall: (row) => appendJsonl(callsPath, maskDeep({ label: "wish", ...row }, banned)),
        }),
      { now: deps.now, confirm: (out) => deps.confirm(wish, out) },
    );
    const applied = apply(world, { branch: values.branch, wish, arbiter: w.out, stamps: w.stamps, source: "seed" });
    world = applied.world;
    mkdirSync(resolve(worldPath, ".."), { recursive: true });
    await saveWorld(worldPath, world);
    const a = w.out;
    if (mode === "silent") {
      // Silent: the reading and fields are not shown; they go to the log (world.json).
      deps.out(`Witnessed at ${w.stamps.witnessed_at}`);
      deps.out(`Grant at ${w.stamps.t_grant}: ${a.grant.text}`);
      deps.out(`Price at ${w.stamps.t_price}: ${a.price.text}`);
      return EXIT.ok;
    }
    deps.out(`Verdict: ${a.verdict}${a.contradicts ? ` (contradicts ${a.contradicts})` : ""} -> node ${applied.node.id} on ${applied.branch.id}`);
    deps.out(`Grant at ${w.stamps.t_grant}: ${a.grant.text}`);
    deps.out(`Price at ${w.stamps.t_price}: ${a.price.text} (taken from "${a.price.taken_from}", ${a.debt.kind})`);
    deps.out(`Reasoning: ${a.reasoning}`);
    deps.out(totalsLine(world, applied.branch.id));
    return EXIT.ok;
  } catch (e) {
    if (e instanceof ArbiterDeclined || e instanceof ArbiterInvalid || e instanceof WitnessClosed) {
      deps.err(e.message);
      return EXIT.failed;
    }
    if (e instanceof WishBanned) {
      deps.err(e.message);
      return EXIT.usage;
    }
    throw e;
  }
}

async function cmdSeedsRun(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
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
  const worst = calls * CALLS_PER_ANSWER_WORST;
  deps.out(
    `seeds run --dry: ${calls} arbiter calls (${ARBITER_MODEL}), about ${usd(calls)}; worst case ${worst} calls (one re-call each), about ${usd(worst)}. Text only: no Runway call, but it makes paid Claude calls; world/world.json is not touched.`,
  );
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  const worldPath = resolve(deps.cwd, values.world);
  const genesis = existsSync(worldPath) ? (await loadWorld(worldPath)).genesis : DEFAULT_GENESIS;
  const laws = loadLaws();
  const outDir = resolve(deps.cwd, values.out);
  const callsPath = resolve(outDir, "arbiter-calls.jsonl");
  const answersPath = resolve(outDir, "round0-answers.jsonl");
  try {
    openForAppend(outDir, [callsPath, answersPath]);
  } catch (e) {
    deps.err(`cannot write the run logs in ${values.out} (${errnoCode(e)})`);
    return EXIT.failed;
  }
  const client = deps.client();
  for (const mode of modes) {
    let world = newWorld({ ...genesis, mode });
    const entries: Entry[] = [];
    let made = 0;
    const path = resolve(outDir, `round0-${mode}.md`);
    let stop: { seed: string; error: unknown } | null = null;
    try {
      for (const seed of seeds) {
        const wish = seedWish(seed);
        try {
          const w = await witness(
            mode,
            () =>
              callArbiter(client, request(world, TRUNK, wish, mode), {
                laws,
                banned,
                onCall: (row) => {
                  made += 1;
                  appendJsonl(callsPath, maskDeep({ label: `round0:${mode}:${seed.id}`, ...row }, banned));
                },
                // Masked before it is written: a rejected answer never stores a banned word.
                onAnswer: (answer, attempt, violations) =>
                  appendJsonl(
                    answersPath,
                    maskDeep({ seed: seed.id, mode, attempt, violations: violations.map((v) => v.field), answer }, banned),
                  ),
              }),
            { now: deps.now, confirm: async () => {} },
          );
          const applied = apply(world, { branch: TRUNK, wish, arbiter: w.out, stamps: w.stamps, source: "seed" });
          world = applied.world;
          entries.push({ seed, node: applied.node });
        } catch (e) {
          entries.push({ seed, error: errorLine(e) });
          if (!seedCanFail(e)) {
            stop = { seed: seed.id, error: e };
            break;
          }
        }
      }
    } catch (e) {
      stop = { seed: "?", error: e };
    }
    // Written even if the round stops part-way, so what was paid for is kept. A failed write
    // never hides the error that stopped the round: both are reported.
    let writeError: unknown = null;
    try {
      writeFileSync(path, maskBanned(renderTranscript(mode, entries, world, made, deps.now()), banned), "utf8");
      deps.out(`wrote ${path} (${ownNodes(world, TRUNK).length} on the trunk, ${world.branches.length - 1} forks)`);
    } catch (e) {
      writeError = e;
    }
    if (stop) deps.err(maskBanned(`round stopped at ${stop.seed} (${mode}): ${errorLine(stop.error)}`, banned));
    if (writeError) deps.err(`transcript not written (${errnoCode(writeError)}): ${path}`);
    if (stop || writeError) return EXIT.failed;
  }
  return EXIT.ok;
}

async function cmdLedger(args: string[], deps: CliDeps): Promise<number> {
  const { values } = parse({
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
      return EXIT.usage;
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
  const paid = cmd === "wish" || (cmd === "seeds" && rest[0] === "run");
  let banned: RegExp[] = [];
  if (paid) {
    // Loaded once, before the --yes check: no paid command runs without the list.
    try {
      banned = deps.loadBanned();
    } catch (e) {
      if (!(e instanceof BannedListError)) throw e;
      deps.err(e.message);
      return EXIT.refused;
    }
  }
  try {
    if (cmd === "wish") return await cmdWish(rest, deps, banned);
    if (cmd === "seeds" && rest[0] === "run") return await cmdSeedsRun(rest.slice(1), deps, banned);
    if (cmd === "ledger") return await cmdLedger(rest, deps);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    deps.err(e.message);
    return EXIT.usage;
  }
  deps.err(USAGE);
  return EXIT.usage;
}

export interface TakeIO {
  input: NodeJS.ReadableStream;
  output: NodeJS.WritableStream;
}

/** Readback at the terminal: only typing "take" stamps. Rejects with WitnessClosed if the input closes first. */
export async function askTake(wish: Wish, out: ArbiterOut, io: TakeIO = { input: process.stdin, output: process.stdout }): Promise<void> {
  io.output.write(`${readbackText(wish, out)}\n`);
  const rl = createInterface({ input: io.input, output: io.output });
  const closed = new Promise<never>((_, reject) => rl.once("close", () => reject(new WitnessClosed())));
  closed.catch(() => {}); // handled by the race below; also fires when we close it ourselves
  try {
    let prompt = "type take to stamp it: ";
    for (;;) {
      const a = (await Promise.race([rl.question(prompt), closed])).trim().toLowerCase();
      if (a === "take") return;
      prompt = "type take to stamp it (one wish: it can't be reworded): ";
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
    confirm: (wish, out) => askTake(wish, out),
    loadBanned: () => loadBannedFromEnv(),
    interactive: process.stdin.isTTY === true,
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
