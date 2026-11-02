import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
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
import { BannedListError, bannedHits, maskBanned, maskDeep } from "./banned.ts";
import { loadBannedFromEnv } from "./banned-node.ts";
import { LANES, PlanError, RENDER_MODEL, SECONDS, planRender, recordRender } from "./chain.ts";
import type { Kind, LaneName, RenderPlan } from "./chain.ts";
import { FrameError, firstFrame, lastFrame } from "./frames.ts";
import { nodeOf, ownNodes } from "./graph.ts";
import { GENESIS_FRAME_LINE } from "./laws.ts";
import { loadLaws } from "./laws-node.ts";
import { ledger } from "./ledger.ts";
import { appendJsonl } from "./log.ts";
import {
  DEFAULT_MAX_CREDITS,
  HARD_STOP_CREDITS,
  RequestError,
  SpendLogError,
  SpendRefused,
  imageToVideoBody,
  requireYes,
  spentCredits,
  videoCredits,
} from "./runway.ts";
import type { ImageToVideoBody, RunwayClient } from "./runway.ts";
import {
  CallStopped,
  SPEND_LOG,
  downloadTo,
  fileSha256,
  paidImageToVideo,
  pngDataUri,
  readSpendLog,
  runwaySdk,
  spentSoFar,
} from "./runway-node.ts";
import { WISH_MAX_CHARS, Wish as WishSchema, World as WorldSchema, WitnessMode, stripControls } from "./schema.ts";
import type { ArbiterOut, Wish, World } from "./schema.ts";
import { loadSeeds, seedWish } from "./seeds.ts";
import { renderTranscript } from "./transcript.ts";
import type { Entry } from "./transcript.ts";
import { readbackText, witness } from "./witness.ts";
import { apply, standingGrants } from "./apply.ts";
import { DEFAULT_GENESIS, TRUNK, newWorld, serializeWorld } from "./world-core.ts";
import { loadWorld, saveWorld } from "./world-store.ts";

export const EXIT = { ok: 0, failed: 1, usage: 2, refused: 3, pending: 4 } as const;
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
  /** The Runway client; built only after a paid command's --yes. */
  runway: () => RunwayClient;
  /** Fetch an output URL to a file (outputs expire in 24-48 h, so at once). */
  download: (url: string, dest: string) => Promise<void>;
}

const USAGE = `usage:
  engine wish "<text>" [--paid-by X] [--term Y] [--witness readback|silent] [--branch ID] [--world PATH] --yes
  engine seeds run <seeds.yaml> --witness readback|silent|both --dry [--out DIR] --yes
  engine seeds run <seeds.yaml> --witness readback|silent [--world PATH] [--force] --yes
  engine ledger [--branch ID] [--world PATH]
  engine render <node> --probe|--final [--lane wished|billed|both] [--regen] [--reason "..."] [--world PATH] [--max-credits N] --yes
  engine eval [--world PATH] [--max-credits N] --yes
  engine export [--world PATH] [--out DIR]

  --witness  readback is the project's mode and the default: you read the reading, then type take to stamp it
             (one wish: it can't be changed once read). silent stamps at call completion and is kept for comparison.
  --dry  text only: no Runway call, but it makes paid Claude calls
  --yes  required for any command that makes paid calls; without it the cost is printed and nothing runs
  seeds run without --dry writes the canonical world/world.json, one seed after another on the trunk;
         it refuses a world that already has nodes (--force moves it aside first, unless it has clips)
  render  Gen-4.5 from each lane's current frame: --probe 2 s, --final 5 s, 12 credits a second; both lanes
          by default. --regen needs --reason, and so does repeating a call the spend log already has.
  eval    one 2 s Gen-4.5 probe on the genesis frame (24 credits); world.json is not touched
  --max-credits  refuse any paid Runway command whose estimate is above N (default ${DEFAULT_MAX_CREDITS})
  Hard stop: no Runway call runs once the credits in ${SPEND_LOG} plus its estimate would pass ${HARD_STOP_CREDITS}.
  OWD_BANNED_FILE: a file of regexes to keep out of prompts and outputs; an empty file is fine.
    The paid commands (and export) refuse to run without it (env var naming the file, kept outside the repo).`;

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

/** True once any lane of any node holds a clip: rendered (paid) work that a flag must not move aside. */
function hasClips(world: World): boolean {
  return world.nodes.some((n) => LANES.some((l) => n.lanes[l].probe !== undefined || n.lanes[l].final !== undefined));
}

async function cmdSeedsRun(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: {
      witness: { type: "string" },
      dry: { type: "boolean", default: false },
      out: { type: "string", default: "runs" },
      world: { type: "string", default: "world/world.json" },
      force: { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
    },
  });
  const file = positionals[0];
  if (!file) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const real = !values.dry;
  const witnessArg = values.witness ?? (real ? undefined : "both");
  if (real && (witnessArg === undefined || witnessArg === "both")) {
    deps.err("a real seeds run writes one world in one mode: --witness readback (or silent)");
    return EXIT.usage;
  }
  if (!real && values.force) {
    deps.err("--force applies only to a real run (--dry never touches world.json)");
    return EXIT.usage;
  }
  const modes: WitnessMode[] =
    witnessArg === "both" ? ["readback", "silent"] : witnessArg === "readback" || witnessArg === "silent" ? [witnessArg] : [];
  if (modes.length === 0) {
    deps.err("--witness must be readback, silent or both");
    return EXIT.usage;
  }
  const seeds = loadSeeds(resolve(deps.cwd, file));
  const worldPath = resolve(deps.cwd, values.world);
  const existing = existsSync(worldPath) ? await loadWorld(worldPath) : null;
  if (real && existing && existing.nodes.length > 0) {
    if (!values.force) {
      deps.err(
        `${values.world} already has ${existing.nodes.length} nodes; a real seeds run writes the canonical world from empty. --force moves the old file aside first.`,
      );
      return EXIT.refused;
    }
    if (hasClips(existing)) {
      deps.err(`${values.world} has rendered clips; --force will not move paid work aside. Move it by hand if you mean to.`);
      return EXIT.refused;
    }
  }
  const calls = seeds.length * modes.length;
  const worst = calls * CALLS_PER_ANSWER_WORST;
  deps.out(
    real
      ? `seeds run: ${calls} arbiter calls (${ARBITER_MODEL}), about ${usd(calls)}; worst case ${worst} calls (one re-call each), about ${usd(worst)}. No Runway call; each seed is applied to ${values.world} in order (${modes[0]}${modes[0] === "readback" ? ", taken automatically" : ""}).`
      : `seeds run --dry: ${calls} arbiter calls (${ARBITER_MODEL}), about ${usd(calls)}; worst case ${worst} calls (one re-call each), about ${usd(worst)}. Text only: no Runway call, but it makes paid Claude calls; world/world.json is not touched.`,
  );
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  const genesis = existing ? existing.genesis : DEFAULT_GENESIS;
  const laws = loadLaws();
  const outDir = resolve(deps.cwd, values.out);
  const prefix = real ? "seeds" : "round0";
  const callsPath = resolve(outDir, "arbiter-calls.jsonl");
  const answersPath = resolve(outDir, `${prefix}-answers.jsonl`);
  try {
    openForAppend(outDir, [callsPath, answersPath]);
    if (real) mkdirSync(resolve(worldPath, ".."), { recursive: true });
  } catch (e) {
    deps.err(`cannot write the run logs in ${values.out} (${errnoCode(e)})`);
    return EXIT.failed;
  }
  if (real && existing && existing.nodes.length > 0) {
    // --force, no clips: never delete; the old world stays beside the new one.
    const aside = resolve(worldPath, "..", `world-before-seeds-${fileStamp(deps.now())}.json`);
    renameSync(worldPath, aside);
    deps.out(`moved the old world aside to ${aside}`);
  }
  const client = deps.client();
  for (const mode of modes) {
    let world = newWorld({ ...genesis, mode });
    const entries: Entry[] = [];
    let made = 0;
    const path = resolve(outDir, `${prefix}-${mode}.md`);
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
                  appendJsonl(callsPath, maskDeep({ label: `${prefix}:${mode}:${seed.id}`, ...row }, banned));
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
          // A real run saves after every seed, so a stop part-way keeps every answer already paid for.
          if (real) await saveWorld(worldPath, world);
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
      writeFileSync(path, maskBanned(renderTranscript(mode, entries, world, made, deps.now(), real), banned), "utf8");
      deps.out(`wrote ${path} (${ownNodes(world, TRUNK).length} on the trunk, ${world.branches.length - 1} forks)`);
    } catch (e) {
      writeError = e;
    }
    if (stop) deps.err(maskBanned(`round stopped at ${stop.seed} (${mode}): ${errorLine(stop.error)}`, banned));
    if (writeError) deps.err(`transcript not written (${errnoCode(writeError)}): ${path}`);
    if (stop || writeError) return EXIT.failed;
    if (real) deps.out(`${values.world}: ${world.nodes.length} nodes, ${world.branches.length} branches`);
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

/** 2026-11-02T10:00:00.000Z -> 20261102T100000Z, for file names. */
function fileStamp(at: Date): string {
  return at.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/** --max-credits N: a positive number; DEFAULT_MAX_CREDITS when absent. Null when it is not a number. */
function maxCreditsArg(v: string | undefined): number | null {
  if (v === undefined) return DEFAULT_MAX_CREDITS;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The credits already logged, or null after printing why the log cannot be counted. */
function spentOrNull(deps: CliDeps): number | null {
  try {
    return spentSoFar(resolve(deps.cwd, SPEND_LOG)).credits;
  } catch (e) {
    if (!(e instanceof SpendLogError)) throw e;
    deps.err(`${e.message} The hard stop cannot be checked, so nothing runs.`);
    return null;
  }
}

/** The neutral eval prompt: no wish, no names, the house rules' ending. */
export const EVAL_PROMPT = "The ink drawing holds still while a light breeze moves the overhead wires a little; the camera holds still. No text on screen.";
export const EVAL_SEED = 1;

interface Prepared {
  plan: RenderPlan;
  body: ImageToVideoBody;
  est: number;
  inputSha: string;
}

async function cmdRender(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: {
      probe: { type: "boolean", default: false },
      final: { type: "boolean", default: false },
      lane: { type: "string", default: "both" },
      regen: { type: "boolean", default: false },
      reason: { type: "string" },
      world: { type: "string", default: "world/world.json" },
      "max-credits": { type: "string" },
      yes: { type: "boolean", default: false },
    },
  });
  const nodeId = positionals[0];
  if (nodeId === undefined || positionals.length > 1) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  if (values.probe === values.final) {
    deps.err("render needs one of --probe or --final");
    return EXIT.usage;
  }
  const kind: Kind = values.probe ? "probe" : "final";
  const lanes: LaneName[] | null =
    values.lane === "both" ? [...LANES] : values.lane === "wished" || values.lane === "billed" ? [values.lane] : null;
  if (lanes === null) {
    deps.err("--lane must be wished, billed or both");
    return EXIT.usage;
  }
  const reason = stripControls(values.reason ?? "").trim();
  if (values.regen && reason === "") {
    deps.err('--regen needs --reason "..." (the reason goes into the spend log)');
    return EXIT.usage;
  }
  const maxCredits = maxCreditsArg(values["max-credits"]);
  if (maxCredits === null) {
    deps.err("--max-credits must be a positive number");
    return EXIT.usage;
  }
  const worldPath = resolve(deps.cwd, values.world);
  if (!existsSync(worldPath)) {
    deps.err(`no world at ${values.world}`);
    return EXIT.failed;
  }
  let world = await loadWorld(worldPath);
  if (!world.nodes.some((n) => n.id === nodeId)) {
    deps.err(`no node "${nodeId}"`);
    return EXIT.usage;
  }
  let plans: RenderPlan[];
  try {
    plans = lanes.map((l) => planRender(world, nodeId, l, kind, values.regen));
  } catch (e) {
    if (!(e instanceof PlanError)) throw e;
    deps.err(e.message);
    return EXIT.usage;
  }
  // The banned list on the render path: every prompt is scanned before any call; the word is never printed.
  for (const p of plans) {
    if (bannedHits(p.promptText, banned).length > 0) {
      deps.err(`the ${p.lane} prompt for ${nodeId} uses a word the project keeps out; no call was made`);
      return EXIT.refused;
    }
  }
  for (const p of plans) {
    if (!existsSync(resolve(deps.cwd, p.frameIn))) {
      deps.err(`the ${p.lane} lane's first frame is missing: ${p.frameIn}`);
      return EXIT.failed;
    }
  }
  let rows: Record<string, unknown>[];
  let spent: number;
  try {
    rows = readSpendLog(resolve(deps.cwd, SPEND_LOG));
    spent = spentCredits(rows).credits;
  } catch (e) {
    if (!(e instanceof SpendLogError)) throw e;
    deps.err(`${e.message} The hard stop cannot be checked, so nothing runs.`);
    return EXIT.refused;
  }
  // A slot already sent once (failed, timed out or lost on download) is a new paid call: it needs a reason.
  for (const p of plans) {
    const earlier = rows.find((r) => {
      const m = r.meta as Record<string, unknown> | undefined;
      return r.event === "pre" && m?.node === p.node && m.lane === p.lane && m.kind === p.kind && m.regen === p.regen;
    });
    if (earlier && reason === "") {
      deps.err(
        `${p.node} ${p.lane} ${p.kind} ${p.regen} was already sent once (call ${String(earlier.call_id)}); sending it again is a new paid call and needs --reason "..."`,
      );
      return EXIT.usage;
    }
  }
  let prepared: Prepared[];
  try {
    prepared = plans.map((plan) => {
      const input = resolve(deps.cwd, plan.frameIn);
      return {
        plan,
        body: imageToVideoBody({
          model: plan.model,
          promptImage: pngDataUri(input),
          promptText: plan.promptText,
          duration: plan.seconds,
          seed: plan.seed,
        }),
        est: videoCredits(plan.model, plan.seconds),
        inputSha: fileSha256(input),
      };
    });
  } catch (e) {
    if (!(e instanceof RequestError)) throw e;
    deps.err(e.message);
    return EXIT.usage;
  }
  const total = prepared.reduce((s, p) => s + p.est, 0);
  try {
    requireYes(
      { yes: values.yes, maxCredits, spent, hardStop: HARD_STOP_CREDITS },
      total,
      `render ${nodeId} ${kind} (${lanes.join(" + ")}: ${lanes.length} × ${SECONDS[kind]} s ${RENDER_MODEL})`,
      deps.err,
    );
  } catch (e) {
    if (e instanceof SpendRefused) return EXIT.refused;
    throw e;
  }
  const runway = deps.runway();
  const callDeps = { runway, log: resolve(deps.cwd, SPEND_LOG), cwd: deps.cwd, err: deps.err, download: deps.download };
  for (const { plan, body, est, inputSha } of prepared) {
    const meta: Record<string, unknown> = {
      node: plan.node,
      lane: plan.lane,
      kind: plan.kind,
      regen: plan.regen,
      frame_in: plan.frameIn,
      ...(reason === "" ? {} : { reason }),
    };
    let result;
    try {
      result = await paidImageToVideo(callDeps, {
        label: `render:${plan.node}:${plan.lane}:${plan.kind}:${plan.regen}`,
        body,
        est,
        inputSha,
        out: plan.clip,
        meta,
      });
    } catch (e) {
      if (e instanceof CallStopped) {
        deps.err(`${plan.node} ${plan.lane} ${plan.kind}: ${e.message}; the slot stays as it was in world.json.`);
        return e.code;
      }
      throw e;
    }
    try {
      await lastFrame(resolve(deps.cwd, plan.clip), resolve(deps.cwd, plan.frameOut));
    } catch (e) {
      if (!(e instanceof FrameError)) throw e;
      deps.err(`${e.message}. The clip is saved at ${plan.clip} (task ${result.task_id}) but world.json is unchanged.`);
      return EXIT.failed;
    }
    world = recordRender(world, plan, { task_id: result.task_id, credits: result.cost_credits ?? est });
    await saveWorld(worldPath, world);
    deps.out(
      `${plan.node} ${plan.lane} ${plan.kind} ${plan.regen}: ${plan.clip} (${result.cost_credits ?? `~${est}`} credits); last frame ${plan.frameOut}`,
    );
  }
  const node = nodeOf(world, nodeId);
  deps.out(`${nodeId}: ${node.status}`);
  deps.out(totalsLine(world, node.branch));
  return EXIT.ok;
}

async function cmdEval(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values } = parse({
    args,
    options: {
      world: { type: "string", default: "world/world.json" },
      "max-credits": { type: "string" },
      yes: { type: "boolean", default: false },
    },
  });
  const maxCredits = maxCreditsArg(values["max-credits"]);
  if (maxCredits === null) {
    deps.err("--max-credits must be a positive number");
    return EXIT.usage;
  }
  const worldPath = resolve(deps.cwd, values.world);
  // Read only: eval never writes world.json.
  const frame = existsSync(worldPath) ? (await loadWorld(worldPath)).genesis.frame : DEFAULT_GENESIS.frame;
  const input = resolve(deps.cwd, frame);
  if (!existsSync(input)) {
    deps.err(`the genesis frame is missing: ${frame}`);
    return EXIT.failed;
  }
  if (bannedHits(EVAL_PROMPT, banned).length > 0) {
    deps.err("the eval prompt uses a word the project keeps out; no call was made");
    return EXIT.refused;
  }
  const body = imageToVideoBody({ model: RENDER_MODEL, promptImage: pngDataUri(input), promptText: EVAL_PROMPT, duration: SECONDS.probe, seed: EVAL_SEED });
  const est = videoCredits(RENDER_MODEL, SECONDS.probe);
  const spent = spentOrNull(deps);
  if (spent === null) return EXIT.refused;
  try {
    requireYes({ yes: values.yes, maxCredits, spent, hardStop: HARD_STOP_CREDITS }, est, `eval (one ${SECONDS.probe} s ${RENDER_MODEL} probe on the genesis frame)`, deps.err);
  } catch (e) {
    if (e instanceof SpendRefused) return EXIT.refused;
    throw e;
  }
  const stamp = fileStamp(deps.now());
  const out = `world/clips/eval-${stamp}.mp4`;
  const last = `world/clips/eval-${stamp}-last.png`;
  let result;
  try {
    result = await paidImageToVideo(
      { runway: deps.runway(), log: resolve(deps.cwd, SPEND_LOG), cwd: deps.cwd, err: deps.err, download: deps.download },
      { label: "eval", body, est, inputSha: fileSha256(input), out, meta: { kind: "eval", frame_in: frame }, },
    );
  } catch (e) {
    if (e instanceof CallStopped) return e.code;
    throw e;
  }
  try {
    await lastFrame(resolve(deps.cwd, out), resolve(deps.cwd, last));
  } catch (e) {
    if (!(e instanceof FrameError)) throw e;
    deps.err(`${e.message}. The clip is saved at ${out}.`);
    return EXIT.failed;
  }
  deps.out(`eval: task ${result.task_id}, ${result.cost_credits ?? `~${est}`} credits; clip ${out}, last frame ${last}. world.json not touched.`);
  deps.out("The key, the tier, the download and ffmpeg work. Log the cost in STATUS.md.");
  return EXIT.ok;
}

async function cmdExport(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values } = parse({
    args,
    options: {
      world: { type: "string", default: "world/world.json" },
      out: { type: "string", default: "web/public/world" },
    },
  });
  const worldPath = resolve(deps.cwd, values.world);
  if (!existsSync(worldPath)) {
    deps.err(`no world at ${values.world}`);
    return EXIT.failed;
  }
  const world = await loadWorld(worldPath); // parses against World
  const text = serializeWorld(world);
  if (bannedHits(text, banned).length > 0) {
    deps.err(`${values.world} uses a word the project keeps out; nothing was exported`);
    return EXIT.refused;
  }
  const clips: string[] = [];
  const frames = new Set<string>([world.genesis.frame]);
  for (const n of world.nodes) {
    for (const l of LANES) {
      const lane = n.lanes[l];
      for (const c of [lane.probe, lane.final]) if (c) clips.push(c.path);
      // A lane's frame_in is provisional until it renders (apply.ts); only rendered lanes' frames ship.
      if (lane.probe || lane.final) frames.add(lane.frame_in);
      if (lane.frame_out !== undefined) frames.add(lane.frame_out);
    }
  }
  const missing = [...clips, ...frames].filter((p) => !existsSync(resolve(deps.cwd, p)));
  if (missing.length > 0) {
    deps.err(`missing (clips are gitignored: fetch them from the media host first): ${missing.join(", ")}`);
    return EXIT.failed;
  }
  const outDir = resolve(deps.cwd, values.out);
  mkdirSync(resolve(outDir, "frames"), { recursive: true });
  mkdirSync(resolve(outDir, "posters"), { recursive: true });
  for (const f of frames) copyFileSync(resolve(deps.cwd, f), resolve(outDir, "frames", basename(f)));
  try {
    for (const c of clips) await firstFrame(resolve(deps.cwd, c), resolve(outDir, "posters", `${basename(c, ".mp4")}.png`));
  } catch (e) {
    if (!(e instanceof FrameError)) throw e;
    deps.err(e.message);
    return EXIT.failed;
  }
  const target = resolve(outDir, "world.json");
  writeFileSync(target, text, "utf8");
  WorldSchema.parse(JSON.parse(readFileSync(target, "utf8"))); // what was written validates against World
  deps.out(`exported ${values.out}/world.json (${world.nodes.length} nodes, ${world.branches.length} branches), ${clips.length} posters, ${frames.size} frames`);
  return EXIT.ok;
}

export async function main(argv: string[], deps: CliDeps): Promise<number> {
  const [cmd, ...rest] = argv;
  // The paid commands, and export (the public copy of the world), need the banned list.
  const needsList =
    cmd === "wish" || (cmd === "seeds" && rest[0] === "run") || cmd === "render" || cmd === "eval" || cmd === "export";
  let banned: RegExp[] = [];
  if (needsList) {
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
    if (cmd === "render") return await cmdRender(rest, deps, banned);
    if (cmd === "eval") return await cmdEval(rest, deps, banned);
    if (cmd === "export") return await cmdExport(rest, deps, banned);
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
    runway: () => runwaySdk(),
    download: (url, dest) => downloadTo(url, dest),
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
