import { createHash } from "node:crypto";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";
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
  wishMixesScripts,
  WishMixedScript,
} from "./arbiter.ts";
import type { ArbiterClient, ArbiterRequest } from "./arbiter.ts";
import { BannedListError, bannedHits, maskBanned, maskDeep } from "./banned.ts";
import { loadBannedFromEnv } from "./banned-node.ts";
import { FrameNotCurrent, LANES, PlanError, RENDER_MODEL, RegenCapError, SlotFilledError, planRender, recordRender, secondsFor, wishFrame } from "./chain.ts";
import type { Kind, LaneName, RenderPlan, Rendered } from "./chain.ts";
import { FrameError, arbiterFrame, firstFrame, lastFrame } from "./frames.ts";
import type { LoadedFrame } from "./frames.ts";
import { nodeOf, ownNodes } from "./graph.ts";
import { loadLaws } from "./laws-node.ts";
import type { HouseRuleOverrides } from "./laws.ts";
import { ledger } from "./ledger.ts";
import { appendJsonl } from "./log.ts";
import {
  DEFAULT_MAX_CREDITS,
  HARD_STOP_CREDITS,
  RequestError,
  SpendLogError,
  SpendRefused,
  estimate,
  imageToVideoBody,
  requireYes,
  submitRefused,
  videoCredits,
} from "./runway.ts";
import type { ImageToVideoBody, RunwayClient, SpendRow, VideoModel } from "./runway.ts";
import {
  CallStopped,
  SPEND_LOG,
  downloadTo,
  fetchCommand,
  fetchTask,
  fileSha256,
  paidImageToVideo,
  pngDataUri,
  readSpend,
  runwaySdk,
} from "./runway-node.ts";
import { WISH_MAX_CHARS, Wish as WishSchema, World as WorldSchema, WitnessMode, stripControls } from "./schema.ts";
import type { ArbiterOut, Clip, Node, Wish, World } from "./schema.ts";
import { loadSeeds, seedWish } from "./seeds.ts";
import type { Seed } from "./seeds.ts";
import {
  P62_HARD_STOP_CREDITS,
  P62_SPEND_LOG,
  SWAP_FRAME,
  SWAP_KIND,
  SWAP_LANE,
  SWAP_MAX_RETRIES,
  SwapStrings,
  checkStrings,
  clipHistory,
  overridesOf,
  pngSize,
  registerHits,
  swapClipPath,
  swapLastFramePath,
} from "./swap.ts";
import { renderTranscript } from "./transcript.ts";
import type { Entry } from "./transcript.ts";
import { readbackText, witness } from "./witness.ts";
import { arbiterRequest } from "./request.ts";
import type { Witnessed } from "./witness.ts";
import { addBranch, apply } from "./apply.ts";
import { DEFAULT_GENESIS, TRUNK, VISITOR_ID, newWorld, parseWorld, serializeWorld } from "./world-core.ts";
import { loadWorld, saveWorld } from "./world-store.ts";
import { HIDE_FROM, MarkRefused, ROOM_BRANCH, ROOM_FROM, WITNESS_LOG, d1IdFor, fetchRow, hideRow, markPromoted, pendingFor, refusalFor, standingOf, wishOf } from "./promote.ts";
import type { HiddenRow, HideStanding, PromotableRow } from "./promote.ts";
import { D1_NAMES, STAGES, cfFromEnv } from "./cf-api.ts";
import type { Cf } from "./cf-api.ts";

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
  /** The Runway client; built only after a paid command's --yes (fetch is free and builds it without). */
  runway: () => RunwayClient;
  /** Fetch an output URL to a file (outputs expire in 24-48 h, so at once). */
  download: (url: string, dest: string) => Promise<void>;
  /** The Cloudflare API client for the room's D1 (engine witness); built only after its --yes. Tests give fake-cf's. */
  cf?: () => Cf;
}

const USAGE = `usage:
  engine wish "<text>" [--paid-by X] [--term Y] [--witness readback|silent] [--branch ID] [--world PATH] --yes
  engine seeds run <seeds.yaml> --witness readback|silent|both --dry [--out DIR] --yes
  engine seeds run <seeds.yaml> --witness readback|silent [--world PATH] [--force] --yes
  engine rewish --from <node> --witness readback|silent [--dry] [--world PATH] [--out DIR] --yes
  engine rewish --only <node> --witness readback|silent [--dry] [--world PATH] [--out DIR] --yes
  engine ledger [--branch ID] [--world PATH]
  engine render <node> --probe|--final [--lane wished|billed|both] [--regen] [--reason "..."] [--world PATH] [--max-credits N] --yes
  engine render <node> --probe|--final [--lane wished|billed|both] --adopt [--task-id ID] [--world PATH]
  engine fetch --task <id> --out <path> [--log <path>]
  engine eval [--world PATH] [--max-credits N] --yes
  engine swap ask <seeds.yaml> --strings <strings.json> [--only s01,s06] [--out DIR] --yes
  engine swap render --answers <swap-answers.json> --wish <id> --arm <id> --frame <png> --seed <n> [--max-credits N] --yes
  engine export [--world PATH] [--out DIR]
  engine branch new --name <name> --from <node> [--world PATH]
  engine witness <visitor-node> --stage staging|production [--world PATH] [--max-credits N] --yes
  engine room hide <visitor-node> --stage staging|production --yes

  --witness  readback is the project's mode and the default: you read the reading, then type take to stamp it
             (one wish: it can't be changed once read). silent stamps at call completion and is kept for comparison.
  --dry  text only: no Runway call, but it makes paid Claude calls
  --yes  required for any command that makes paid calls; without it the cost is printed and nothing runs
  seeds run without --dry writes the canonical world/world.json, one seed after another on the trunk;
         it refuses a world that already has nodes (--force moves it aside first, unless it has clips)
  frames  wish and rewish show the arbiter the frame the wish starts from (the branch head's billed last frame,
          or the genesis frame), and refuse while that clip predates its node's answer: probe the head first.
          seeds run is text only: it is the round-0 tool and runs before any frame exists.
  rewish  re-asks the arbiter for <node> and every node after it, in order and in place, with the current laws
          and house rules (readback taken automatically). Clips, lanes and status are kept. It stops (exit 3,
          nothing saved for that node or after it) if an answer would change a node's verdict, contradicts or
          debt kind: that is Aaron's call. A real run asks in the world's own witness mode, refuses once a final
          exists from <node> on, and stops if world.json changes under it. --dry makes the same paid Claude calls
          and writes nothing to world.json. Each node shows the arbiter its parent's billed last frame, so --from
          stops (exit 2) at the first node whose parent's clip predates its answer: in practice the node after
          one it re-asked. --only <node> re-asks that node alone (the same replay and guards; nodes after it
          untouched): run it once per node, in order, each followed by its probe. --only and --from exclude each other.
  render  Gen-4.5, 12 credits a second; both lanes by default, and both start from the parent's billed frame
          (one chain: only the billed lane chains on). --probe: wished 2 s + billed 3 s (60 credits);
          --final: 5 s each (120). --regen needs --reason, and so does repeating a call the spend log already has.
          A final may be regenerated once (D12); probes as often as Gate P needs. It never overwrites a clip on disk.
  --adopt  free, no call: record a clip already paid for and on disk, from the spend log (a lost last
           frame, a clip fetched with engine fetch). Only a clip whose own final or fetch row is the
           newest write to its path, from the slot's current input, is adopted. --task-id ID picks one task.
  fetch   free: looks a task up on Runway and downloads its outputs (they live 24-48 h) to --out, logging a fetch row
          that render --adopt reads (--log defaults to ${SPEND_LOG}). A second output goes beside --out as name-1.ext, and
          so on. Needs RUNWAYML_API_SECRET, no --yes. Exit 4 while the task is still running (it is not cancelled), 1 if it
          failed or its outputs cannot be downloaded. Run it as: npm run engine -- fetch --task ID --out PATH
  eval    one 2 s Gen-4.5 probe on the genesis frame (24 credits); world.json is not touched
  swap ask  asks each seed wish once, text only, on its own empty world, with the genesis caption and house rules 1, 4
          and 6 taken from --strings; writes swap-answers.json (default p62/runs/swap) and never overwrites one.
  swap render  one clip: the answer's price prompt (3 s, seed given) from a 1280x720 frame, logged to ${P62_SPEND_LOG}
          with its own ${P62_HARD_STOP_CREDITS}-credit stop. world.json and runs/ are not touched.
  branch new  opens a named branch at <node> with no wish and no contradiction: the next b id, owing what a fork
          at that node would owe. A name that exists is refused.
  witness  promotes a visitor's wish from the room into the canonical world, on Aaron's go: reads the row from that
          stage's D1 (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID; run it under op run), which must be done, with both
          drafts finished, and not promoted; finds the branch named "${ROOM_BRANCH}" (made at ${ROOM_FROM} the first time);
          re-asks the arbiter with the visitor's words at that branch's head, against its real billed last frame
          (readback at the terminal, take only); renders both lanes' finals (5 s each, 120 credits); marks the row
          promoted; exports to web/.world-export. The node's source is visitor and it holds no email hash. A run
          that stops after the arbiter's answer is carried on by running the same command again: it asks and spends
          nothing twice (runs/witness.jsonl). Then Aaron mirrors the finals, rebuilds web/src/data/world.json and deploys.
  room hide  takes a visitor's wish down, on Aaron's go: moves the row (done, promoted or rendering) to hidden in that
          stage's D1 (CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID), so it leaves the visitors' lane, /api/room and the
          page, and prints its drafts' R2 keys for tools/media.py room-delete. No paid call; it writes to D1, so --yes.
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

/**
 * The frame a wish on `branch` starts from, loaded for the arbiter to look at (sub-plan B3).
 * `world` must hold the lanes (the saved world), so the head's billed clip can be checked.
 * Throws FrameNotCurrent or PlanError (exit 2), or FrameError.
 */
async function startFrame(deps: CliDeps, world: World, branch: string): Promise<LoadedFrame> {
  const path = wishFrame(world, branch);
  const abs = resolve(deps.cwd, path);
  if (!existsSync(abs)) throw new PlanError(`${path} is not on disk: the arbiter looks at the frame the wish starts from`);
  return arbiterFrame(abs, path);
}

/** What the logs keep of a frame: its repo path and sha256, never the data. */
function frameRecord(f: LoadedFrame): { frame: { path: string; sha256: string } } {
  return { frame: { path: f.frame.path, sha256: f.sha256 } };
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
  if (wishMixesScripts(wish)) {
    deps.err(new WishMixedScript().message);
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
  let frame: LoadedFrame;
  try {
    frame = await startFrame(deps, world, values.branch);
  } catch (e) {
    if (!(e instanceof PlanError || e instanceof FrameError)) throw e;
    deps.err(e.message);
    return e instanceof PlanError ? EXIT.usage : EXIT.failed;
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
        callArbiter(client, arbiterRequest(world, values.branch, wish, mode, frame.frame), {
          laws,
          banned,
          onCall: (row) => appendJsonl(callsPath, maskDeep({ label: "wish", ...frameRecord(frame), ...row }, banned)),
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

/** Where one batch run (seeds run, rewish) logs its arbiter calls and answers. */
interface AskLog {
  laws: string;
  banned: RegExp[];
  mode: WitnessMode;
  callsPath: string;
  answersPath: string;
  /** The label on each row of the call log. */
  label: string;
  /** What identifies the wish in the answers log, first in each row ({ seed } or { node }). */
  tag: Record<string, string>;
  /** The frame the request shows (rewish): its path and sha256 go into both logs. Seeds run has none. */
  frame?: LoadedFrame;
  /** Replacements for house rules 1, 4 and 6 (swap ask); seeds run and rewish leave it out. */
  houseRules?: HouseRuleOverrides;
  onCall: () => void;
  now: () => Date;
}

/**
 * One wish asked in a batch: the arbiter call with every call and every parsed answer logged
 * (masked before it is written, so a rejected answer never stores a banned word). Readback is
 * taken automatically: no one is at the terminal.
 */
function askLogged(client: ArbiterClient, req: ArbiterRequest, log: AskLog): Promise<Witnessed> {
  const frame = log.frame === undefined ? {} : frameRecord(log.frame);
  return witness(
    log.mode,
    () =>
      callArbiter(client, req, {
        laws: log.laws,
        banned: log.banned,
        ...(log.houseRules === undefined ? {} : { houseRules: log.houseRules }),
        onCall: (row) => {
          log.onCall();
          appendJsonl(log.callsPath, maskDeep({ label: log.label, ...frame, ...row }, log.banned));
        },
        onAnswer: (answer, attempt, violations) =>
          appendJsonl(
            log.answersPath,
            maskDeep({ ...log.tag, mode: log.mode, ...frame, attempt, violations: violations.map((v) => v.field), answer }, log.banned),
          ),
      }),
    { now: log.now, confirm: async () => {} },
  );
}

/**
 * A batch run's tail: write its transcript (masked) even if the run stopped part-way, so what was
 * paid for is kept, then print the stop lines. A failed write never hides the stop: both are
 * reported. Returns false when the transcript could not be written.
 */
function closeRun(deps: CliDeps, banned: RegExp[], path: string, text: () => string, wrote: string, stopLines: readonly string[]): boolean {
  let writeError: unknown = null;
  try {
    writeFileSync(path, maskBanned(text(), banned), "utf8");
    deps.out(wrote);
  } catch (e) {
    writeError = e;
  }
  for (const line of stopLines) deps.err(maskBanned(line, banned));
  if (writeError) deps.err(`transcript not written (${errnoCode(writeError)}): ${path}`);
  return writeError === null;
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
    // --force, no clips: never delete; the old world stays beside the new one, and an earlier aside is never replaced.
    const aside = resolve(worldPath, "..", `world-before-seeds-${fileStampMs(deps.now())}.json`);
    if (existsSync(aside)) {
      deps.err(`${aside} already exists; --force will not overwrite it. Move it, or wait a moment and run again.`);
      return EXIT.refused;
    }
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
          // Text only, no frame: seeds run is the round-0 tool and runs before any frame exists (sub-plan B3).
          const w = await askLogged(client, arbiterRequest(world, TRUNK, wish, mode), {
            laws,
            banned,
            mode,
            callsPath,
            answersPath,
            label: `${prefix}:${mode}:${seed.id}`,
            tag: { seed: seed.id },
            onCall: () => {
              made += 1;
            },
            now: deps.now,
          });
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
    const written = closeRun(
      deps,
      banned,
      path,
      () => renderTranscript(mode, entries, world, made, deps.now(), { real }),
      `wrote ${path} (${ownNodes(world, TRUNK).length} on the trunk, ${world.branches.length - 1} forks)`,
      stop ? [`round stopped at ${stop.seed} (${mode}): ${errorLine(stop.error)}`] : [],
    );
    if (stop || !written) return EXIT.failed;
    if (real) deps.out(`${values.world}: ${world.nodes.length} nodes, ${world.branches.length} branches`);
  }
  return EXIT.ok;
}

/** Where a node's wish was made: its parent's branch for a fork (the fork opened its own), else its own. */
function madeOn(world: World, node: Node): string {
  if (node.arbiter.verdict !== "fork") return node.branch;
  return node.parent === null ? TRUNK : nodeOf(world, node.parent).branch;
}

/** The structure rewish must not change, in one line. */
function structureLine(n: Node): string {
  const a = n.arbiter;
  return `verdict ${a.verdict}, contradicts ${a.contradicts ?? "none"}, debt ${a.debt.kind} (node ${n.id} on ${n.branch}, parent ${n.parent ?? "none"})`;
}

function sameStructure(a: Node, b: Node): boolean {
  return (
    a.id === b.id &&
    a.branch === b.branch &&
    a.parent === b.parent &&
    a.arbiter.verdict === b.arbiter.verdict &&
    a.arbiter.contradicts === b.arbiter.contradicts &&
    a.arbiter.debt.kind === b.arbiter.debt.kind
  );
}

/**
 * The scratch world after an apply: a branch the apply opened is swapped for the old record of that
 * branch, so its name and the snapshot it opened owing stay as they were. Its nodes keep no lanes
 * (no clip credits), so every request is the one seeds run sent.
 */
function keepBranches(applied: World, old: World): World {
  return { ...applied, branches: applied.branches.map((b) => old.branches.find((o) => o.id === b.id) ?? b) };
}

/** A scratch node with the old node's lanes and status carried over: paid clips are never dropped. */
function withPaid(n: Node, old: World): Node {
  const was = nodeOf(old, n.id);
  return { ...n, lanes: was.lanes, status: was.status };
}

/** A rewish entry for the transcript: the node's wish in the seed's place. */
function rewishSeed(n: Node): Seed {
  return {
    id: n.id,
    text: n.wish.text,
    paid_by: n.wish.paid_by,
    term: n.wish.term,
    role: `rewish (the old answer had the price at ${n.arbiter.price.at_seconds} s)`,
    expect: n.arbiter.verdict,
  };
}

/** The next step when a node's start frame is a clip older than its parent's answer (sub-plan B3). */
function probeFirst(e: FrameNotCurrent, id: string): string {
  return `probe ${e.node} first, then rewish --only ${id}: the arbiter looks at ${e.node}'s billed last frame`;
}

/**
 * `engine rewish` (sub-plan B2): replay the world from genesis. Nodes before --from are re-applied
 * with their answers and stamps unchanged; from --from on, each wish is asked again exactly as
 * `seeds run` asked it, on the branch it was made on, and applied. The new node must keep the old
 * one's id, branch, parent, verdict, contradicts and debt kind, or the run stops there (exit 3).
 * A real run saves after every node, so a stop part-way keeps what was paid for.
 * Sub-plan B3: each request shows the frame its wish starts from, its parent's billed last frame,
 * which must be a clip of the parent's current answer; --from stops (exit 2) at the first node whose
 * isn't (in practice the node after one it re-asked). --only asks exactly one node, with the same
 * replay and guards, and leaves the nodes after it untouched.
 */
async function cmdRewish(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: {
      from: { type: "string" },
      only: { type: "string" },
      witness: { type: "string" },
      dry: { type: "boolean", default: false },
      out: { type: "string", default: "runs" },
      world: { type: "string", default: "world/world.json" },
      yes: { type: "boolean", default: false },
    },
  });
  if (values.from !== undefined && values.only !== undefined) {
    deps.err("--only and --from cannot be used together: --only asks one node, --from asks it and the nodes after it");
    return EXIT.usage;
  }
  const from = values.only ?? values.from;
  if (from === undefined || positionals.length > 0) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const only = values.only !== undefined;
  const flag = only ? "--only" : "--from";
  const modeArg = WitnessMode.safeParse(values.witness);
  if (!modeArg.success) {
    deps.err("--witness must be readback or silent");
    return EXIT.usage;
  }
  const mode = modeArg.data;
  const real = !values.dry;
  const worldPath = resolve(deps.cwd, values.world);
  if (!existsSync(worldPath)) {
    deps.err(`no world at ${values.world}`);
    return EXIT.failed;
  }
  // R7: what is on disk now; each save first checks the file is still what rewish last wrote.
  let onDisk = readFileSync(worldPath, "utf8");
  const old = parseWorld(onDisk);
  const nodes = [...old.nodes].sort((a, b) => a.order - b.order);
  const start = nodes.findIndex((n) => n.id === from);
  if (start < 0) {
    deps.err(`no node "${from}"`);
    return EXIT.usage;
  }
  /** One past the last node asked: --only asks one. */
  const end = only ? start + 1 : nodes.length;
  if (real && mode !== old.genesis.mode) {
    deps.err(
      `--witness ${mode} is not this world's witness mode (${old.genesis.mode}); a real rewish asks in the world's own mode. --dry may use either.`,
    );
    return EXIT.usage;
  }
  // A final shows the answer it was rendered from; asking again under it would leave it wrong.
  const finalNode = nodes.slice(start, end).find((n) => LANES.some((l) => n.lanes[l].final !== undefined));
  if (finalNode) {
    deps.err(
      `${finalNode.id} has a final; rewish refuses once a final exists ${only ? "on" : "from"} ${from}${only ? "" : " on"} (its clip would no longer match its answer).`,
    );
    return EXIT.refused;
  }
  // Sub-plan B3: the arbiter looks at the frame each wish starts from. The first is loaded before the
  // cost line (free): the nodes before --from are as on disk, and so is its parent's billed clip.
  let opening: LoadedFrame;
  try {
    opening = await startFrame(deps, { ...old, nodes: nodes.slice(0, start) }, madeOn(old, nodes[start]!));
  } catch (e) {
    if (!(e instanceof PlanError || e instanceof FrameError)) throw e;
    deps.err(e instanceof FrameNotCurrent ? probeFirst(e, from) : e.message);
    return e instanceof PlanError ? EXIT.usage : EXIT.failed;
  }
  const calls = end - start;
  const worst = calls * CALLS_PER_ANSWER_WORST;
  const taken = mode === "readback" ? ", taken automatically" : "";
  deps.out(
    real
      ? `rewish: ${only ? "" : "up to "}${calls} arbiter calls (${ARBITER_MODEL}), about ${usd(calls)}; worst case ${worst} calls (one re-call each), about ${usd(worst)}. No Runway call; ${only ? `${from} alone is asked again; the nodes after it are untouched` : `${from} and every node after it are asked again in order, stopping at the first whose parent's billed frame predates its answer`}, in place in ${values.world} (${mode}${taken}); clips are kept.`
      : `rewish --dry: ${only ? "" : "up to "}${calls} arbiter calls (${ARBITER_MODEL}), about ${usd(calls)}; worst case ${worst} calls (one re-call each), about ${usd(worst)}. Text only: no Runway call, but it makes paid Claude calls; ${values.world} is not touched.`,
  );
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  const laws = loadLaws();
  const outDir = resolve(deps.cwd, values.out);
  const prefix = real ? "rewish" : "rewish-dry";
  const callsPath = resolve(outDir, "arbiter-calls.jsonl");
  const answersPath = resolve(outDir, `${prefix}-answers.jsonl`);
  const path = resolve(outDir, `${prefix}-${mode}-${fileStamp(deps.now())}.md`);
  try {
    openForAppend(outDir, [callsPath, answersPath]);
  } catch (e) {
    deps.err(`cannot write the run logs in ${values.out} (${errnoCode(e)})`);
    return EXIT.failed;
  }
  const client = deps.client();
  let scratch = newWorld(old.genesis);
  /** The world as it would be saved after the nodes replayed so far (their lanes carried over): the rest as they were. */
  const view = (): World => ({ ...old, nodes: [...scratch.nodes.map((n) => withPaid(n, old)), ...nodes.slice(scratch.nodes.length)] });
  /** The nodes replayed so far with their lanes: what the next wish's start frame is looked up in. */
  const replayed = (): World => ({ ...old, nodes: scratch.nodes.map((n) => withPaid(n, old)) });
  /** Where a stopped run stands, and how to go on. */
  const stopTail = (id: string, i: number): string =>
    `Nothing was saved for ${id} or after it${real && i > start ? "; the nodes before it are saved" : ""}. Resume with: engine rewish ${flag} ${id} --witness ${mode}${values.dry ? " --dry" : ""} --yes`;
  const entries: Entry[] = [];
  let made = 0;
  let stop: { code: number; lines: string[] } | null = null;
  let current = { id: from, i: start };
  try {
    for (const [i, was] of nodes.entries()) {
      if (i >= end) break;
      current = { id: was.id, i };
      const branch = madeOn(old, was);
      const visitor = was.visitor ? { visitor: was.visitor } : {};
      if (i < start) {
        const stamps = { witnessed_at: was.witnessed_at, t_grant: was.t_grant, t_price: was.t_price };
        const r = apply(scratch, { branch, wish: was.wish, arbiter: was.arbiter, stamps, source: was.source, ...visitor });
        if (!sameStructure(was, r.node)) {
          deps.err(`replaying ${was.id} did not rebuild it as it was (${structureLine(r.node)}); nothing was asked or saved.`);
          return EXIT.failed;
        }
        scratch = keepBranches(r.world, old);
        continue;
      }
      // A node after --from starts from its parent's billed frame, whose clip predates the parent's new
      // answer until the parent is probed again: the run stops there.
      let frame = opening;
      if (i > start) {
        try {
          frame = await startFrame(deps, replayed(), branch);
        } catch (e) {
          if (!(e instanceof PlanError)) throw e;
          if (!(e instanceof FrameNotCurrent)) {
            stop = { code: EXIT.usage, lines: [`rewish stopped at ${was.id}: ${e.message}.`, stopTail(was.id, i)] };
            break;
          }
          const askedNodes = nodes.slice(start, i).map((n) => n.id);
          const asked = askedNodes.join(", ");
          // A dry run asked the parent again but saved nothing, so no render can give it the new probe.
          if (!real && askedNodes.includes(e.node)) {
            stop = {
              code: EXIT.usage,
              lines: [`--dry stops here: ${was.id} would start from ${e.node}'s new probe, which a dry run cannot have (asked: ${asked}; nothing was saved).`],
            };
            break;
          }
          stop = {
            code: EXIT.usage,
            lines: [
              `rewish stopped at ${was.id}: ${probeFirst(e, was.id)}.`,
              ...(real
                ? [
                    `Saved: ${asked} (asked again; clips now predate their answers). Nothing was saved for ${was.id} or after it.`,
                    `Next: engine render ${e.node} --probe --regen --reason "..." --yes, then engine rewish --only ${was.id} --witness ${mode} --yes`,
                  ]
                : [`--dry: nothing was saved (asked: ${asked}).`]),
            ],
          };
          break;
        }
      }
      let w: Witnessed;
      try {
        w = await askLogged(client, arbiterRequest(scratch, branch, was.wish, mode, frame.frame), {
          laws,
          banned,
          mode,
          callsPath,
          answersPath,
          label: `${prefix}:${mode}:${was.id}`,
          tag: { node: was.id },
          frame,
          onCall: () => {
            made += 1;
          },
          now: deps.now,
        });
      } catch (e) {
        entries.push({ seed: rewishSeed(was), error: errorLine(e) });
        stop = { code: EXIT.failed, lines: [`rewish stopped at ${was.id}: ${errorLine(e)}`, stopTail(was.id, i)] };
        break;
      }
      const r = apply(scratch, { branch, wish: was.wish, arbiter: w.out, stamps: w.stamps, source: was.source, ...visitor });
      if (!sameStructure(was, r.node)) {
        entries.push({ seed: rewishSeed(was), error: `the new answer changes the structure (${structureLine(r.node)}); not applied` });
        stop = {
          code: EXIT.refused,
          lines: [
            `rewish stopped at ${was.id}: the new answer changes the world's structure.`,
            `  old: ${structureLine(was)}`,
            `  new: ${structureLine(r.node)}`,
            "This is Aaron's call.",
            stopTail(was.id, i),
          ],
        };
        break;
      }
      if (real && readFileSync(worldPath, "utf8") !== onDisk) {
        entries.push({ seed: rewishSeed(was), error: "world.json changed while rewish ran; not saved" });
        stop = {
          code: EXIT.failed,
          lines: [`rewish stopped at ${was.id}: world.json changed while rewish ran (a render or --adopt ran meanwhile); the change stands.`, stopTail(was.id, i)],
        };
        break;
      }
      scratch = keepBranches(r.world, old);
      entries.push({ seed: rewishSeed(was), node: withPaid(nodeOf(scratch, was.id), old) });
      // Saved after every node, so a stop part-way keeps every answer already paid for.
      if (real) {
        const next = view();
        await saveWorld(worldPath, next);
        onDisk = serializeWorld(next);
      }
    }
  } catch (e) {
    stop = { code: EXIT.failed, lines: [`rewish stopped at ${current.id}: ${errorLine(e)}`, stopTail(current.id, current.i)] };
  }
  const which = only ? `${from} only` : `from ${from} in order`;
  const head = {
    title: `# Rewish · ${mode}`,
    intro: real
      ? `Asked again in place in ${values.world}, ${which}; lanes, status and source kept. No Runway call.`
      : `Dry: ${values.world} is not touched; asked again ${which}. No Runway call.`,
  };
  const written = closeRun(deps, banned, path, () => renderTranscript(mode, entries, view(), made, deps.now(), { real, head }), `wrote ${path}`, stop?.lines ?? []);
  if (stop) return stop.code;
  if (!written) return EXIT.failed;
  if (!real) {
    deps.out(`rewish --dry: ${calls} nodes asked again, ${which}; ${values.world} not touched`);
    return EXIT.ok;
  }
  // Every clip from --from on now shows an older answer; planRender refuses to chain from them.
  const stale = view()
    .nodes.slice(start)
    .filter((n) => LANES.some((l) => [n.lanes[l].probe, n.lanes[l].final].some((c) => c !== undefined && c.answer_at !== n.witnessed_at)))
    .map((n) => n.id);
  deps.out(
    `${values.world}: ${calls} nodes asked again, ${which}; structure unchanged, clips kept` +
      (stale.length > 0
        ? `; clips now predate their answers: ${stale.join(", ")}. Before any child is asked or rendered, re-probe in order from ${from} (engine render <node> --probe --regen --reason "..." --yes, one node after another).`
        : ""),
  );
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

/** `fetch`: free, so no --yes and no banned list; it only needs the Runway key the SDK reads. */
async function cmdFetch(args: string[], deps: CliDeps): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: { task: { type: "string" }, out: { type: "string" }, log: { type: "string", default: SPEND_LOG } },
  });
  if (values.task === undefined || values.out === undefined || positionals.length > 0) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  let runway: RunwayClient;
  try {
    runway = deps.runway();
  } catch (e) {
    deps.err(e instanceof Error ? e.message : String(e));
    return EXIT.failed;
  }
  return await fetchTask(
    { runway, log: resolve(deps.cwd, values.log), err: deps.err, out: deps.out, download: deps.download },
    values.task,
    resolve(deps.cwd, values.out),
  );
}

async function cmdBranch(args: string[], deps: CliDeps): Promise<number> {
  const [sub, ...rest] = args;
  if (sub !== "new") {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const { values, positionals } = parse({
    args: rest,
    allowPositionals: true,
    options: { name: { type: "string" }, from: { type: "string" }, world: { type: "string", default: "world/world.json" } },
  });
  if (values.name === undefined || values.from === undefined || positionals.length > 0) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const worldPath = resolve(deps.cwd, values.world);
  if (!existsSync(worldPath)) {
    deps.err(`no world at ${values.world}`);
    return EXIT.failed;
  }
  let opened;
  try {
    opened = addBranch(await loadWorld(worldPath), { name: values.name, from: values.from });
  } catch (e) {
    deps.err(e instanceof Error ? e.message : String(e));
    return EXIT.usage;
  }
  await saveWorld(worldPath, opened.world);
  const b = opened.branch;
  deps.out(`branch ${b.id} "${b.name}" opened at ${values.from}`);
  const i = b.inherited;
  deps.out(`  owing: wishes ${i.wishes} · standing ${i.standing} · charge-wishes ${i.charge_wishes} · credits ${i.credits}`);
  return EXIT.ok;
}

/** 2026-11-02T10:00:00.000Z -> 20261102T100000Z, for file names. */
function fileStamp(at: Date): string {
  return at.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
}

/** 2026-11-02T10:00:00.123Z -> 20261102T100000.123Z: file names that two runs in one second do not share. */
function fileStampMs(at: Date): string {
  return at.toISOString().replace(/[-:]/g, "");
}

/** --max-credits N: a positive number; DEFAULT_MAX_CREDITS when absent. Null when it is not a number. */
function maxCreditsArg(v: string | undefined): number | null {
  if (v === undefined) return DEFAULT_MAX_CREDITS;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The spend log read once (rows and credits spent), or null after printing why it cannot be counted. */
function spendOrNull(deps: CliDeps): { rows: SpendRow[]; spent: number } | null {
  try {
    const { rows, spent } = readSpend(resolve(deps.cwd, SPEND_LOG));
    return { rows, spent: spent.credits };
  } catch (e) {
    if (!(e instanceof SpendLogError)) throw e;
    deps.err(`${e.message} The hard stop cannot be checked, so nothing runs.`);
    return null;
  }
}

/** The neutral eval prompt: no wish, no names, the house rules' ending. */
export const EVAL_PROMPT = "The ink drawing holds still while a light breeze moves the overhead wires a little; the camera holds still. No text on screen.";
export const EVAL_SEED = 1;
/** eval keeps the 2 s probe it was first run with (24 credits). */
export const EVAL_SECONDS = 2;

interface Prepared {
  plan: RenderPlan;
  body: ImageToVideoBody;
  est: number;
  inputSha: string;
}

/** One clip slot: a node, a lane, a kind and a regeneration number (a RenderPlan is one). */
interface Slot {
  node: string;
  lane: LaneName;
  kind: Kind;
  regen: number;
}

/** The spend log's pre rows for one slot (matched on meta), oldest first. */
function slotCalls(rows: readonly SpendRow[], s: Slot): SpendRow[] {
  return rows.filter((r) => {
    const m = r.meta as Record<string, unknown> | undefined;
    return r.event === "pre" && m?.node === s.node && m.lane === s.lane && m.kind === s.kind && m.regen === s.regen;
  });
}

/** The newest row of one event among one call's rows. */
function lastEvent(rows: readonly SpendRow[], callId: unknown, event: string): SpendRow | undefined {
  return rows.filter((r) => r.call_id === callId && r.event === event).at(-1);
}

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

/** The task a call made, from its final or created row. */
function callTask(rows: readonly SpendRow[], callId: unknown): string | undefined {
  return str(lastEvent(rows, callId, "final")?.task_id) ?? str(lastEvent(rows, callId, "created")?.task_id);
}

function adoptCommand(s: Slot, taskId?: string): string {
  return `engine render ${s.node} --${s.kind} --lane ${s.lane} --adopt${taskId === undefined ? "" : ` --task-id ${taskId}`}`;
}

/** What became of an earlier call for this slot, and the way out (the repeat guard's message). */
function earlierOutcome(deps: CliDeps, rows: readonly SpendRow[], pre: SpendRow, s: Slot & { clip: string }): string {
  const id = pre.call_id;
  const final = lastEvent(rows, id, "final");
  const tid = callTask(rows, id);
  const fetchThenAdopt = (t: string) =>
    `fetch it first (${fetchCommand(t, resolve(deps.cwd, str(pre.out) ?? s.clip), resolve(deps.cwd, SPEND_LOG))}), then ${adoptCommand(s, t)}`;
  if (final?.status === "SUCCEEDED") {
    if (final.download_error !== undefined && tid !== undefined) return `it succeeded (task ${tid}) but its download failed: ${fetchThenAdopt(tid)}`;
    return `it succeeded (task ${tid ?? "?"}) but is not in world.json: use --adopt to record it for free (${adoptCommand(s)})`;
  }
  if (final !== undefined) return `it failed (task ${tid ?? "?"}, ${String(final.status)}): send it again with --reason "..."`;
  if (tid !== undefined && lastEvent(rows, id, "timeout")) return `it timed out (task ${tid}, not cancelled): ${fetchThenAdopt(tid)}`;
  if (tid !== undefined && lastEvent(rows, id, "poll_error")) return `its poll failed (task ${tid}, not cancelled): ${fetchThenAdopt(tid)}`;
  const se = lastEvent(rows, id, "submit_error");
  if (se) {
    return submitRefused(se.status)
      ? `Runway refused it (HTTP ${String(se.status)}; no task was made): send it again with --reason "..."`
      : `its submit failed (${se.status === 0 ? "no HTTP status" : `HTTP ${String(se.status)}`}) and may have reached Runway: check the dashboard, then send it again with --reason "..."`;
  }
  if (tid !== undefined) {
    return `the log has no outcome for task ${tid}: check the dashboard; if it succeeded, ${fetchThenAdopt(tid)}; if not, send it again with --reason "..."`;
  }
  return `the log has no outcome for it: check the dashboard, then send it again with --reason "..."`;
}

function sameClip(a: Clip | undefined, b: Clip | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.regen === b.regen && a.task_id === b.task_id && a.path === b.path;
}

/**
 * Reload world.json, check the slot still holds the clip the plan was made from (`basis`; empty if
 * it was empty), then record and save. Returns the saved world, or (nothing saved) the slot as it
 * now is when it changed.
 */
async function recordFresh(
  worldPath: string,
  basis: Clip | undefined,
  plan: RenderPlan,
  done: Rendered,
): Promise<{ saved: World } | { changed: Clip | undefined }> {
  const fresh = await loadWorld(worldPath);
  const now = nodeOf(fresh, plan.node).lanes[plan.lane][plan.kind];
  if (!sameClip(basis, now)) return { changed: now };
  const next = recordRender(fresh, plan, done);
  await saveWorld(worldPath, next);
  return { saved: next };
}

/**
 * The slot changed under a call. --adopt can still record the clip only when the slot is still
 * emptier than the plan (its next regen is this clip's); if it moved on, the clip is orphaned.
 */
function changedLine(plan: RenderPlan, taskId: string, now: Clip | undefined): string {
  const head = `world.json changed while the call ran: ${plan.node}'s ${plan.lane} ${plan.kind} no longer holds what the plan was made from, so nothing was saved.`;
  if ((now === undefined ? 0 : now.regen + 1) === plan.regen) {
    return `${head} The clip is on disk and logged (${plan.clip}, task ${taskId}); recover it with ${adoptCommand(plan)}`;
  }
  return `${head} The slot moved on (it now holds regen ${now?.regen ?? "none"}, task ${now?.task_id ?? "none"}), so this clip is orphaned: task ${taskId}, ${plan.clip}. It stays on disk and in the spend log.`;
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
      adopt: { type: "boolean", default: false },
      "task-id": { type: "string" },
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
  if (values["task-id"] !== undefined && !values.adopt) {
    deps.err("--task-id goes with --adopt");
    return EXIT.usage;
  }
  if (values.adopt && (values.regen || values.reason !== undefined)) {
    deps.err("--adopt records a clip already paid for: it takes no --regen or --reason");
    return EXIT.usage;
  }
  const reason = stripControls(values.reason ?? "").trim();
  if (values.regen && reason === "") {
    deps.err('--regen needs --reason "..." (the reason goes into the spend log)');
    return EXIT.usage;
  }
  // The reason goes into the committed spend log: scanned like a prompt, and the word is never printed.
  if (bannedHits(reason, banned).length > 0) {
    deps.err("--reason uses a word the project keeps out; no call was made");
    return EXIT.refused;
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
  if (values.adopt) return await cmdAdopt(deps, worldPath, nodeId, kind, lanes, values["task-id"]);
  let plans: RenderPlan[];
  try {
    plans = lanes.map((l) => planRender(world, nodeId, l, kind, values.regen));
  } catch (e) {
    if (e instanceof RegenCapError) {
      deps.err(e.message);
      return EXIT.refused;
    }
    if (!(e instanceof PlanError)) throw e;
    // After one lane of --lane both landed and the other failed, point at the lane still to render.
    const other = LANES.find((l) => e instanceof SlotFilledError && l !== e.lane);
    const hint =
      lanes.length === 2 && other !== undefined && nodeOf(world, nodeId).lanes[other][kind] === undefined
        ? `; to render only the ${other} lane, use --lane ${other}`
        : "";
    deps.err(`${e.message}${hint}`);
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
  const log = spendOrNull(deps);
  if (log === null) return EXIT.refused;
  const { rows, spent } = log;
  // A slot already sent once is a new paid call: it needs a reason, and the message says what became of the first.
  for (const p of plans) {
    const earlier = slotCalls(rows, p).at(-1);
    if (earlier && reason === "") {
      deps.err(`${p.node} ${p.lane} ${p.kind} ${p.regen} was already sent once (call ${String(earlier.call_id)}): ${earlierOutcome(deps, rows, earlier, p)}.`);
      return EXIT.usage;
    }
  }
  // A paid clip is never overwritten, whatever the flags.
  for (const p of plans) {
    if (existsSync(resolve(deps.cwd, p.clip))) {
      deps.err(
        `${p.clip} already exists: a paid clip is never overwritten. Record it with ${adoptCommand(p)}, or move it aside (moving it aside means the next render is a new paid call).`,
      );
      return EXIT.refused;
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
  // A one-lane re-probe splits the pair's seeds (each probe previews its own final); say so, never refuse.
  if (kind === "probe" && values.regen && plans.length === 1 && plans[0] !== undefined) {
    const p = plans[0];
    const other = LANES.find((l) => l !== p.lane);
    const otherSeed = other === undefined ? undefined : nodeOf(world, nodeId).lanes[other].probe?.seed;
    if (other !== undefined && otherSeed !== undefined && otherSeed !== p.seed) {
      deps.err(
        `note: the wished and billed probes of ${nodeId} will now have different seeds (${p.lane} ${p.seed}, ${other} ${otherSeed}); re-probe the ${other} lane too to keep the pair matched.`,
      );
    }
  }
  const total = prepared.reduce((s, p) => s + p.est, 0);
  try {
    requireYes(
      { yes: values.yes, maxCredits, spent, hardStop: HARD_STOP_CREDITS },
      total,
      `render ${nodeId} ${kind} (${plans.map((p) => `${p.lane} ${p.seconds} s`).join(" + ")}, ${RENDER_MODEL})`,
      deps.err,
    );
  } catch (e) {
    if (e instanceof SpendRefused) return EXIT.refused;
    throw e;
  }
  const runway = deps.runway();
  const callDeps = { runway, log: resolve(deps.cwd, SPEND_LOG), cwd: deps.cwd, err: deps.err, download: deps.download };
  const basis = world; // every plan was made from this world
  for (const { plan, body, est, inputSha } of prepared) {
    const meta: Record<string, unknown> = {
      node: plan.node,
      lane: plan.lane,
      kind: plan.kind,
      regen: plan.regen,
      seconds: plan.seconds,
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
        if (e.fetchTask !== undefined) deps.err(`Once the clip is fetched, record it for free: ${adoptCommand(plan, e.fetchTask)}`);
        return e.code;
      }
      throw e;
    }
    try {
      await lastFrame(resolve(deps.cwd, plan.clip), resolve(deps.cwd, plan.frameOut));
    } catch (e) {
      if (!(e instanceof FrameError)) throw e;
      deps.err(
        `${e.message}. The clip is saved at ${plan.clip} (task ${result.task_id}) and logged, but world.json is unchanged; fix the cause, then record it for free: ${adoptCommand(plan)}`,
      );
      return EXIT.failed;
    }
    const rec = await recordFresh(worldPath, nodeOf(basis, plan.node).lanes[plan.lane][plan.kind], plan, {
      task_id: result.task_id,
      credits: result.cost_credits ?? est,
    });
    if ("changed" in rec) {
      deps.err(changedLine(plan, result.task_id, rec.changed));
      return EXIT.failed;
    }
    world = rec.saved;
    deps.out(
      `${plan.node} ${plan.lane} ${plan.kind} ${plan.regen}: ${plan.clip} (${result.cost_credits ?? `~${est}`} credits); last frame ${plan.frameOut}`,
    );
  }
  const node = nodeOf(world, nodeId);
  deps.out(`${nodeId}: ${node.status}`);
  deps.out(totalsLine(world, node.branch));
  return EXIT.ok;
}

interface Adoptable {
  taskId: string;
  credits: number;
  seed: number;
  model: VideoModel;
  frameIn: string;
  clip: string;
  /** Where the credits came from, for the output line. */
  source: string;
}

type AdoptFind = { ok: Adoptable } | { refuse: string } | { none: true };

/** The paths a final or fetch row says it wrote (output_path and output_paths), resolved. */
function writtenPaths(cwd: string, r: SpendRow): string[] {
  const listed = Array.isArray(r.output_paths) ? r.output_paths : [];
  return [r.output_path, ...listed].flatMap((p) => (typeof p === "string" ? [resolve(cwd, p)] : []));
}

/**
 * The logged call to adopt for this slot, newest first (only `taskId`'s with --task-id). A call is
 * adoptable only with provenance: its own engine `final` row (SUCCEEDED) or a `fetch` row
 * (same task_id, SUCCEEDED; written by `engine fetch`) wrote the slot's clip path, and
 * that write is the newest final or fetch write to the path in the whole log, so the bytes there
 * are that task's. A file with no such row is not adoptable. The call's input must also still be
 * the slot's planned input (meta.frame_in and input_sha256), or the chain would break.
 */
function findAdoptable(deps: CliDeps, rows: readonly SpendRow[], plan: RenderPlan, taskId: string | undefined): AdoptFind {
  const indexed = rows.map((r, i) => ({ r, i }));
  const writesTo = (abs: string) => indexed.filter(({ r }) => (r.event === "final" || r.event === "fetch") && writtenPaths(deps.cwd, r).includes(abs));
  let conflict: string | undefined;
  for (const pre of slotCalls(rows, plan).reverse()) {
    const id = pre.call_id;
    const tid = callTask(rows, id);
    if (tid === undefined || (taskId !== undefined && tid !== taskId)) continue;
    const clip = str(pre.out) ?? plan.clip;
    const abs = resolve(deps.cwd, clip);
    const toPath = (r: SpendRow) => typeof r.output_path === "string" && resolve(deps.cwd, r.output_path) === abs;
    const mine = indexed
      .filter(
        ({ r }) =>
          r.status === "SUCCEEDED" && toPath(r) && ((r.event === "final" && r.call_id === id) || (r.event === "fetch" && r.task_id === tid)),
      )
      .at(-1);
    if (mine === undefined) {
      if (taskId !== undefined) {
        return {
          refuse: `task ${tid} has no row in ${SPEND_LOG} that wrote ${clip} (its own final, or the engine fetch row): a file with no row is not adoptable. Fetch it with engine fetch, which logs the row.`,
        };
      }
      continue;
    }
    if (!existsSync(abs)) continue;
    const newest = writesTo(abs).at(-1);
    if (newest !== undefined && newest.i !== mine.i) {
      const other = str(newest.r.task_id) ?? callTask(rows, newest.r.call_id) ?? "an unknown task";
      const line = `${clip} was written for task ${tid}, then written again for task ${other} (a later ${String(newest.r.event)} row): the bytes there are not task ${tid}'s, so they are not adopted as it.`;
      if (taskId !== undefined) return { refuse: line };
      conflict ??= line;
      continue;
    }
    // The chain: the call must have started from the frame the slot would start from now.
    const meta = pre.meta as Record<string, unknown>;
    const was = str(meta.frame_in);
    const nowAbs = resolve(deps.cwd, plan.frameIn);
    const nowSha = existsSync(nowAbs) ? fileSha256(nowAbs) : null;
    if ((was !== undefined && was !== plan.frameIn) || (typeof pre.input_sha256 === "string" && pre.input_sha256 !== nowSha)) {
      return {
        refuse: `the parent changed after the call: task ${tid} started from ${was ?? "an unlogged frame"} (sha256 ${String(pre.input_sha256 ?? "?").slice(0, 12)}), but ${plan.node}'s ${plan.lane} ${plan.kind} now starts from ${plan.frameIn} (sha256 ${nowSha === null ? "missing" : nowSha.slice(0, 12)}); recording it would break the chain. Render the slot again instead.`,
      };
    }
    // The length: a clip of another length is not this slot's (round 1's billed probes were 2 s, now 3 s).
    const rate = typeof pre.model === "string" ? estimate(pre.model, 1) : null;
    const logged =
      typeof meta.seconds === "number" ? meta.seconds : typeof pre.our_estimate === "number" && rate ? pre.our_estimate / rate : null;
    if (logged !== plan.seconds) {
      return {
        refuse: `task ${tid} was a ${logged ?? "?"} s clip, but ${plan.node}'s ${plan.lane} ${plan.kind} is now ${plan.seconds} s; recording it would put a clip of the wrong length in the slot. Render the slot again instead.`,
      };
    }
    const final = lastEvent(rows, id, "final");
    const created = lastEvent(rows, id, "created");
    const est = typeof pre.our_estimate === "number" ? pre.our_estimate : 0;
    const cap = typeof created?.estimated_cost_credits === "number" ? created.estimated_cost_credits : null;
    const finalCost = final?.status === "SUCCEEDED" && typeof final.cost_credits === "number" ? final.cost_credits : null;
    const model = typeof pre.model === "string" && estimate(pre.model) !== null ? (pre.model as VideoModel) : plan.model;
    const base = { taskId: tid, seed: typeof pre.seed === "number" ? pre.seed : plan.seed, model, frameIn: plan.frameIn, clip };
    const held = finalCost === null ? `; the log has no final cost for ${tid}, so the spend log stays the truth and still holds the estimate against the hard stop` : "";
    if (mine.r.event === "fetch") {
      const fetchCost = typeof mine.r.cost_credits === "number" ? mine.r.cost_credits : null;
      if (fetchCost !== null) return { ok: { ...base, credits: fetchCost, source: `the engine fetch row's cost${held}` } };
      return { ok: { ...base, credits: finalCost ?? cap ?? est, source: `the fetch row has no cost, so ${finalCost !== null ? "the final's cost" : cap !== null ? "the API's estimated_cost_credits" : "our estimate"}${held}` } };
    }
    return { ok: { ...base, credits: finalCost ?? Math.max(est, cap ?? 0), source: finalCost === null ? "held estimate: the final has no cost" : "the final's cost" } };
  }
  return conflict === undefined ? { none: true } : { refuse: conflict };
}

/**
 * `render --adopt`: free, no client. Records a clip already paid for and on disk (a lost last
 * frame, a world that changed mid-call, a clip fetched by hand) from the spend log's own rows.
 */
async function cmdAdopt(deps: CliDeps, worldPath: string, nodeId: string, kind: Kind, lanes: LaneName[], taskId: string | undefined): Promise<number> {
  const log = spendOrNull(deps);
  if (log === null) return EXIT.refused;
  let missed = 0;
  for (const lane of lanes) {
    const world = await loadWorld(worldPath);
    const basis = nodeOf(world, nodeId).lanes[lane][kind];
    let plan: RenderPlan;
    try {
      plan = planRender(world, nodeId, lane, kind, basis !== undefined);
    } catch (e) {
      if (e instanceof RegenCapError) {
        deps.err(e.message);
        return EXIT.refused;
      }
      if (!(e instanceof PlanError)) throw e;
      deps.err(e.message);
      return EXIT.usage;
    }
    const result = findAdoptable(deps, log.rows, plan, taskId);
    if ("refuse" in result) {
      deps.err(result.refuse);
      return EXIT.refused;
    }
    if ("none" in result) {
      deps.err(
        `nothing to adopt for ${nodeId} ${lane} ${kind} ${plan.regen}: no call in ${SPEND_LOG}${taskId === undefined ? "" : ` for task ${taskId}`} has a final or engine fetch row that wrote its clip, with the clip on disk.`,
      );
      missed += 1;
      continue;
    }
    const found = result.ok;
    const adopted: RenderPlan = { ...plan, seed: found.seed, model: found.model, frameIn: found.frameIn, clip: found.clip };
    try {
      await lastFrame(resolve(deps.cwd, adopted.clip), resolve(deps.cwd, adopted.frameOut));
    } catch (e) {
      if (!(e instanceof FrameError)) throw e;
      deps.err(`${e.message}. Nothing was recorded for ${nodeId} ${lane} ${kind}.`);
      missed += 1;
      continue;
    }
    const rec = await recordFresh(worldPath, basis, adopted, { task_id: found.taskId, credits: found.credits });
    if ("changed" in rec) {
      deps.err(changedLine(adopted, found.taskId, rec.changed));
      return EXIT.failed;
    }
    deps.out(
      `adopted ${found.taskId} as ${nodeId} ${lane} ${kind} ${plan.regen}: ${adopted.clip}, ${found.credits} credits (${found.source}); last frame ${adopted.frameOut}. No call was made.`,
    );
  }
  const world = await loadWorld(worldPath);
  const node = nodeOf(world, nodeId);
  deps.out(`${nodeId}: ${node.status}`);
  deps.out(totalsLine(world, node.branch));
  return missed > 0 ? EXIT.failed : EXIT.ok;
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
  let body: ImageToVideoBody;
  try {
    body = imageToVideoBody({ model: RENDER_MODEL, promptImage: pngDataUri(input), promptText: EVAL_PROMPT, duration: EVAL_SECONDS, seed: EVAL_SEED });
  } catch (e) {
    if (!(e instanceof RequestError)) throw e;
    deps.err(e.message);
    return EXIT.usage;
  }
  const est = videoCredits(RENDER_MODEL, EVAL_SECONDS);
  const log = spendOrNull(deps);
  if (log === null) return EXIT.refused;
  const { spent } = log;
  try {
    requireYes({ yes: values.yes, maxCredits, spent, hardStop: HARD_STOP_CREDITS }, est, `eval (one ${EVAL_SECONDS} s ${RENDER_MODEL} probe on the genesis frame)`, deps.err);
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

/** The hex SHA-256 of a file's bytes. */
function sha256Of(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** The swap's answers file, as written by `swap ask` and read by `swap render`. */
interface SwapAnswer {
  seed: string;
  wish: Wish;
  verdict: string;
  grant_prompt: string;
  price_prompt: string;
  price_at_seconds: number;
  register_hits: { grant_prompt: string[]; price_prompt: string[] };
  answer: ArbiterOut;
}

async function cmdSwapAsk(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: {
      strings: { type: "string" },
      only: { type: "string" },
      out: { type: "string", default: "p62/runs/swap" },
      yes: { type: "boolean", default: false },
    },
  });
  const file = positionals[0];
  if (!file || values.strings === undefined) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const outDir = resolve(deps.cwd, values.out);
  const fromP62 = relative(resolve(deps.cwd, "p62"), outDir);
  if (fromP62 === ".." || fromP62.startsWith(`..${sep}`) || isAbsolute(fromP62)) {
    deps.err(`--out must be inside p62/, not ${values.out}`);
    return EXIT.usage;
  }
  const stringsPath = resolve(deps.cwd, values.strings);
  let strings: SwapStrings;
  try {
    strings = SwapStrings.parse(JSON.parse(readFileSync(stringsPath, "utf8")));
  } catch (e) {
    deps.err(maskBanned(`${values.strings} is not a usable strings file: ${errorLine(e).slice(0, 400)}`, banned));
    return EXIT.usage;
  }
  const hits = checkStrings(strings, banned);
  if (hits.length > 0) {
    deps.err(`${values.strings} refused; no call was made:`);
    for (const h of hits) deps.err(`  ${h.field}: ${h.kind} ${h.words.join(", ")}`);
    return EXIT.refused;
  }
  const all = loadSeeds(resolve(deps.cwd, file));
  const only = values.only === undefined ? null : values.only.split(",").map((x) => x.trim());
  if (only !== null) {
    const unknown = only.filter((id) => !all.some((x) => x.id === id));
    if (unknown.length > 0) {
      deps.err(`--only names no such seed: ${unknown.join(", ")}`);
      return EXIT.usage;
    }
  }
  const seeds = only === null ? all : all.filter((x) => only.includes(x.id));
  const answersFile = resolve(outDir, "swap-answers.json");
  if (existsSync(answersFile)) {
    deps.err(`${values.out}/swap-answers.json already exists: its answers were paid for, so a rerun writes to a new --out.`);
    return EXIT.refused;
  }
  const calls = seeds.length;
  const worst = calls * CALLS_PER_ANSWER_WORST;
  deps.out(
    `swap ask: ${calls} arbiter calls (${ARBITER_MODEL}), about ${usd(calls)}; worst case ${worst} calls (one re-call each), about ${usd(worst)}. Text only: no Runway call; each wish is asked on its own empty world, with the four strings from ${values.strings}.`,
  );
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  const laws = loadLaws();
  const callsPath = resolve(outDir, "arbiter-calls.jsonl");
  const answersPath = resolve(outDir, "swap-answers.jsonl");
  try {
    openForAppend(outDir, [callsPath, answersPath]);
  } catch (e) {
    deps.err(`cannot write the run logs in ${values.out} (${errnoCode(e)})`);
    return EXIT.failed;
  }
  const houseRules = overridesOf(strings);
  const client = deps.client();
  const answered: SwapAnswer[] = [];
  const failed: { seed: string; error: string }[] = [];
  let stop: { seed: string; error: unknown } | null = null;
  for (const seed of seeds) {
    const wish = seedWish(seed);
    // A fresh world for every wish: the swap asks about a first wish each time, never one that follows another.
    const world = newWorld({ ...DEFAULT_GENESIS, mode: "readback" });
    try {
      const w = await askLogged(client, arbiterRequest(world, TRUNK, wish, "readback", undefined, { genesisLine: strings.genesis_caption }), {
        laws,
        banned,
        mode: "readback",
        callsPath,
        answersPath,
        label: `swap:${seed.id}`,
        tag: { seed: seed.id },
        houseRules,
        onCall: () => {},
        now: deps.now,
      });
      const hitsOf = { grant_prompt: registerHits(w.out.grant.prompt), price_prompt: registerHits(w.out.price.prompt) };
      answered.push({
        seed: seed.id,
        wish,
        verdict: w.out.verdict,
        grant_prompt: w.out.grant.prompt,
        price_prompt: w.out.price.prompt,
        price_at_seconds: w.out.price.at_seconds,
        register_hits: hitsOf,
        answer: w.out,
      });
      const words = [...new Set(hitsOf.price_prompt)];
      deps.out(`${seed.id} ${w.out.verdict}; price prompt register words: ${words.length > 0 ? words.join(", ") : "none"}`);
    } catch (e) {
      failed.push({ seed: seed.id, error: errorLine(e) });
      deps.out(maskBanned(`${seed.id} failed: ${errorLine(e)}`, banned));
      if (!seedCanFail(e)) {
        stop = { seed: seed.id, error: e };
        break;
      }
    }
  }
  const doc = {
    version: 1,
    made_at: deps.now().toISOString(),
    strings_sha256: sha256Of(stringsPath),
    seeds_sha256: sha256Of(resolve(deps.cwd, file)),
    arbiter_model: ARBITER_MODEL,
    answers: answered,
    failed,
  };
  // Written even after a stop, and masked: what was paid for is kept, and no banned word reaches the file.
  let written = true;
  let clash = false;
  try {
    // "wx": a file that appeared since the check above is never replaced.
    writeFileSync(answersFile, `${JSON.stringify(maskDeep(doc, banned), null, 2)}\n`, { encoding: "utf8", flag: "wx" });
    deps.out(`wrote ${values.out}/swap-answers.json (${answered.length} answers, ${failed.length} failed)`);
  } catch (e) {
    written = false;
    clash = errnoCode(e) === "EEXIST";
    deps.err(
      clash
        ? `${answersFile} appeared during the run and was not replaced; the answers already paid for are in ${answersPath}.`
        : `swap-answers.json not written (${errnoCode(e)}): ${answersFile}`,
    );
  }
  const flagged = answered.filter((a) => a.register_hits.price_prompt.length > 0).length;
  deps.out(
    `${flagged} of ${answered.length} price prompts carry register words: reported, not refused; they are settled before the answers are frozen.`,
  );
  if (stop) deps.err(maskBanned(`swap ask stopped at ${stop.seed}: ${errorLine(stop.error)}`, banned));
  if (clash) return EXIT.refused;
  return stop || !written ? EXIT.failed : EXIT.ok;
}

/**
 * True when a spend-log row names `abs` as a path it wrote or was fetched to (relative or absolute).
 * Compared without case: the disk this runs on treats `L` and `l` as one folder.
 */
function rowWrites(r: SpendRow, abs: string, cwd: string): boolean {
  const paths = [r.out, r.output_path, ...(Array.isArray(r.output_paths) ? r.output_paths : [])];
  return paths.some((p) => typeof p === "string" && resolve(cwd, p).toLowerCase() === abs.toLowerCase());
}

async function cmdSwapRender(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values } = parse({
    args,
    options: {
      answers: { type: "string" },
      wish: { type: "string" },
      arm: { type: "string" },
      frame: { type: "string" },
      seed: { type: "string" },
      "max-credits": { type: "string" },
      yes: { type: "boolean", default: false },
    },
  });
  const { answers: answersArg, wish: wishId, arm, frame: frameArg, seed: seedArg } = values;
  if (answersArg === undefined || wishId === undefined || arm === undefined || frameArg === undefined || seedArg === undefined) {
    deps.err("swap render needs --answers, --wish, --arm, --frame and --seed");
    return EXIT.usage;
  }
  if (!/^\d+$/.test(seedArg)) {
    deps.err(`--seed must be a whole number, not ${JSON.stringify(seedArg)}`);
    return EXIT.usage;
  }
  const seed = Number(seedArg);
  const maxCredits = maxCreditsArg(values["max-credits"]);
  if (maxCredits === null) {
    deps.err("--max-credits must be a positive number");
    return EXIT.usage;
  }
  let clip: string;
  let last: string;
  try {
    clip = swapClipPath(arm, wishId, seed);
    last = swapLastFramePath(arm, wishId, seed);
  } catch (e) {
    deps.err((e as Error).message);
    return EXIT.usage;
  }
  const answersPath = resolve(deps.cwd, answersArg);
  let prompt: string;
  try {
    const doc = JSON.parse(readFileSync(answersPath, "utf8")) as { answers?: { seed?: unknown; price_prompt?: unknown }[] };
    const found = (doc.answers ?? []).find((a) => a.seed === wishId);
    if (found === undefined || typeof found.price_prompt !== "string") {
      deps.err(`${answersArg} has no answer for ${wishId}`);
      return EXIT.usage;
    }
    prompt = found.price_prompt;
  } catch (e) {
    deps.err(`${answersArg} cannot be read as an answers file (${errnoCode(e)})`);
    return EXIT.usage;
  }
  // The billed lane's clip shows the price taking hold, so its prompt is the price prompt.
  if (bannedHits(prompt, banned).length > 0) {
    deps.err(`the ${wishId} price prompt uses a word the project keeps out; no call was made`);
    return EXIT.refused;
  }
  const register = registerHits(prompt);
  if (register.length > 0) {
    deps.err(`the ${wishId} price prompt uses register words (${[...new Set(register)].join(", ")}); no call was made`);
    return EXIT.refused;
  }
  const framePath = resolve(deps.cwd, frameArg);
  if (!existsSync(framePath)) {
    deps.err(`the frame is missing: ${frameArg}`);
    return EXIT.failed;
  }
  try {
    const { width, height } = pngSize(readFileSync(framePath));
    if (width !== SWAP_FRAME.width || height !== SWAP_FRAME.height) {
      deps.err(`${frameArg} is ${width}x${height}; the swap renders ${SWAP_FRAME.width}x${SWAP_FRAME.height} frames only (crop it with the pinned genesis crop first)`);
      return EXIT.refused;
    }
  } catch (e) {
    deps.err(`${frameArg}: ${(e as Error).message}`);
    return EXIT.refused;
  }
  const seconds = secondsFor(SWAP_KIND, SWAP_LANE);
  let body: ImageToVideoBody;
  try {
    body = imageToVideoBody({ model: RENDER_MODEL, promptImage: pngDataUri(framePath), promptText: prompt, duration: seconds, seed });
  } catch (e) {
    if (!(e instanceof RequestError)) throw e;
    deps.err(e.message);
    return EXIT.usage;
  }
  const logPath = resolve(deps.cwd, P62_SPEND_LOG);
  let prior: { rows: SpendRow[]; credits: number };
  try {
    const { rows, spent } = readSpend(logPath, P62_SPEND_LOG);
    prior = { rows, credits: spent.credits };
  } catch (e) {
    if (!(e instanceof SpendLogError)) throw e;
    deps.err(`${e.message} The hard stop cannot be checked, so nothing runs.`);
    return EXIT.refused;
  }
  const clipAbs = resolve(deps.cwd, clip);
  if (existsSync(clipAbs)) {
    deps.err(`${clip} already exists; a paid clip is never replaced. Render another seed, or look at that clip.`);
    return EXIT.refused;
  }
  const earlier = prior.rows.filter((r) => rowWrites(r, clipAbs, deps.cwd));
  if (earlier.length > 0) {
    const history = clipHistory(prior.rows, (r) => rowWrites(r, clipAbs, deps.cwd));
    if (history.stray.length > 0 || history.calls.some((c) => !c.failed)) {
      deps.err(`${P62_SPEND_LOG} already has a call for ${clip}, so it may be running or already billed:`);
      for (const r of earlier) {
        if (r.event !== "pre") continue;
        const tid = callTask(prior.rows, r.call_id);
        deps.err(`  call ${str(r.call_id) ?? "?"}${tid === undefined ? " (no task id logged: check the dashboard)" : `: fetch it with ${fetchCommand(tid, clipAbs, logPath)}`}`);
      }
      return EXIT.refused;
    }
    const counted = history.calls.filter((c) => !c.balance);
    const skipped = history.calls.length - counted.length;
    const why = [
      ...counted.map((c) => `call ${c.call_id} ${c.ended}`),
      ...(skipped > 0 ? [`${skipped} balance refusal${skipped === 1 ? "" : "s"} not counted`] : []),
    ].join("; ");
    if (counted.length > SWAP_MAX_RETRIES) {
      deps.err(`${clip} has been tried three times and each call failed (${why}); it is not called again.`);
      return EXIT.refused;
    }
    deps.err(`retry ${counted.length} of ${SWAP_MAX_RETRIES} for ${clip}: ${why}.`);
  }
  const est = videoCredits(RENDER_MODEL, seconds);
  try {
    requireYes(
      { yes: values.yes, maxCredits, spent: prior.credits, hardStop: P62_HARD_STOP_CREDITS, log: P62_SPEND_LOG },
      est,
      `swap render (${arm} ${wishId} seed ${seed}, ${seconds} s ${RENDER_MODEL})`,
      deps.err,
    );
  } catch (e) {
    if (!(e instanceof SpendRefused)) throw e;
    return EXIT.refused;
  }
  let result;
  try {
    result = await paidImageToVideo(
      { runway: deps.runway(), log: logPath, cwd: deps.cwd, err: deps.err, download: deps.download },
      {
        label: `swap:${arm}:${wishId}:${seed}`,
        body,
        est,
        inputSha: fileSha256(framePath),
        out: clip,
        meta: {
          kind: "swap",
          arm,
          wish: wishId,
          seed,
          frame_in: frameArg,
          frame_sha256: fileSha256(framePath),
          answers_sha256: sha256Of(answersPath),
          prompt_sha256: createHash("sha256").update(prompt, "utf8").digest("hex"),
        },
      },
    );
  } catch (e) {
    if (e instanceof CallStopped) return e.code;
    throw e;
  }
  try {
    await lastFrame(clipAbs, resolve(deps.cwd, last));
  } catch (e) {
    if (!(e instanceof FrameError)) throw e;
    deps.err(`${e.message}. The clip is saved at ${clip}.`);
    return EXIT.failed;
  }
  const spentNow = prior.credits + (result.cost_credits ?? est);
  deps.out(`swap: task ${result.task_id}, ${result.cost_credits ?? `~${est}`} credits; clip ${clip}, last frame ${last}. P62 spent ${spentNow} of ${P62_HARD_STOP_CREDITS}.`);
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
  // world.json goes public: the room's email hash never belongs in it (sub-plan D4b). engine witness never writes one.
  const hashed = world.nodes.filter((n) => n.visitor !== undefined).map((n) => n.id);
  if (hashed.length > 0) {
    deps.err(`${hashed.join(", ")} carry a visitor email hash; the exported world never holds one, so nothing was exported`);
    return EXIT.refused;
  }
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
  // Frames are copied by file name into one folder: each must come from world/frames/, and no two may share a name.
  const framesDir = resolve(deps.cwd, "world/frames");
  const outside = [...frames].filter((f) => !resolve(deps.cwd, f).startsWith(`${framesDir}${sep}`));
  if (outside.length > 0) {
    deps.err(`frames outside world/frames/ are not exported: ${outside.join(", ")}`);
    return EXIT.failed;
  }
  for (const [what, paths, name] of [
    ["frames", [...frames], (p: string) => basename(p)],
    ["clips", clips, (p: string) => `${basename(p, ".mp4")}.png`],
  ] as const) {
    const seen = new Map<string, string>();
    for (const p of paths) {
      const n = name(p);
      const first = seen.get(n);
      if (first !== undefined && first !== p) {
        deps.err(`${what} ${first} and ${p} share the file name ${n}; nothing was exported`);
        return EXIT.failed;
      }
      seen.set(n, p);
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

/** A Cloudflare or environment failure, in one line (cf-api masks ids in its own messages). */
function cfLine(e: unknown): string {
  return `Cloudflare: ${e instanceof Error ? e.message : String(e)}`;
}

async function cmdWitness(args: string[], deps: CliDeps, banned: RegExp[]): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: {
      stage: { type: "string" },
      world: { type: "string", default: "world/world.json" },
      "max-credits": { type: "string" },
      yes: { type: "boolean", default: false },
    },
  });
  const rowId = positionals[0];
  if (rowId === undefined || positionals.length > 1 || !VISITOR_ID.test(rowId)) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const stage = STAGES.find((s) => s === values.stage);
  if (stage === undefined) {
    deps.err("--stage must be staging or production");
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
  const logPath = resolve(deps.cwd, WITNESS_LOG);
  let pending;
  try {
    pending = pendingFor(logPath, stage, rowId);
  } catch (e) {
    deps.err(e instanceof Error ? e.message : String(e));
    return EXIT.failed;
  }
  // A run that stopped after the arbiter's answer: the node is in the world already.
  let node: Node | undefined;
  if (pending !== null) {
    node = world.nodes.find((n) => n.id === pending.node);
    if (node === undefined) {
      deps.err(`${WITNESS_LOG} says ${rowId} became ${pending.node}, but ${values.world} has no such node; nothing was done`);
      return EXIT.failed;
    }
  } else if (!deps.interactive) {
    deps.err("readback needs a terminal; engine witness is take only");
    return EXIT.usage;
  }
  const todo: LaneName[] = node === undefined ? [...LANES] : LANES.filter((l) => node?.lanes[l].final === undefined);
  const est = todo.reduce((sum, l) => sum + videoCredits(RENDER_MODEL, secondsFor("final", l)), 0);
  if (node === undefined) {
    deps.out(
      `engine witness: one paid arbiter call (${ARBITER_MODEL}), about ${usd(1)}; worst case ${CALLS_PER_ANSWER_WORST} calls, about ${usd(CALLS_PER_ANSWER_WORST)}; then both finals.`,
    );
  } else {
    deps.out(`engine witness: ${rowId} is already ${node.id} in the world (a run stopped part-way); no arbiter call, ${todo.length === 0 ? "no render" : `render ${todo.join(" + ")}`}.`);
  }
  const log = spendOrNull(deps);
  if (log === null) return EXIT.refused;
  try {
    requireYes(
      { yes: values.yes, maxCredits, spent: log.spent, hardStop: HARD_STOP_CREDITS },
      est,
      `witness ${rowId} (${stage}: finals ${todo.length === 0 ? "already rendered" : todo.map((l) => `${l} ${secondsFor("final", l)} s`).join(" + ")}, ${RENDER_MODEL})`,
      deps.err,
    );
  } catch (e) {
    if (e instanceof SpendRefused) return EXIT.refused;
    throw e;
  }
  // From here the room's D1 is read, and only the row asked for.
  let cf: Cf;
  let dbId: string;
  let row: PromotableRow | null;
  try {
    if (deps.cf === undefined) throw new Error("no Cloudflare client");
    cf = deps.cf();
    dbId = await d1IdFor(cf, stage);
    row = await fetchRow(cf, dbId, rowId);
  } catch (e) {
    deps.err(cfLine(e));
    return EXIT.failed;
  }
  const why = refusalFor(row, rowId, stage);
  if (why !== null || row === null) {
    deps.err(why ?? `${rowId} is not in the ${stage} room.`);
    return EXIT.failed;
  }
  let branchName = ROOM_BRANCH;
  if (node === undefined) {
    let wish: Wish;
    try {
      wish = wishOf(row);
    } catch (e) {
      deps.err(e instanceof Error ? e.message : String(e));
      return EXIT.failed;
    }
    if (wishIsBanned(wish, banned)) {
      deps.err(new WishBanned().message);
      return EXIT.usage;
    }
    if (wishMixesScripts(wish)) {
      deps.err(new WishMixedScript().message);
      return EXIT.usage;
    }
    // The canonical branch is found by its name, never by an assumed id. It is opened here, in memory, and saved only
    // with the taken wish, so a declined readback leaves world.json exactly as it was.
    let room = world.branches.find((b) => b.name === ROOM_BRANCH);
    if (room === undefined) {
      if (!world.nodes.some((n) => n.id === ROOM_FROM)) {
        deps.err(`no node ${ROOM_FROM} to open the "${ROOM_BRANCH}" branch from`);
        return EXIT.failed;
      }
      const opened = addBranch(world, { name: ROOM_BRANCH, from: ROOM_FROM });
      world = opened.world;
      room = opened.branch;
      deps.out(`branch ${room.id} "${ROOM_BRANCH}" will open at ${ROOM_FROM}`);
    }
    const roomId = room.id;
    let frame: LoadedFrame;
    try {
      frame = await startFrame(deps, world, roomId);
    } catch (e) {
      if (!(e instanceof PlanError || e instanceof FrameError)) throw e;
      deps.err(e.message);
      return e instanceof PlanError ? EXIT.usage : EXIT.failed;
    }
    const laws = loadLaws();
    const client = deps.client();
    const callsPath = resolve(deps.cwd, "runs/arbiter-calls.jsonl");
    try {
      openForAppend(resolve(deps.cwd, "runs"), [callsPath, logPath]);
    } catch (e) {
      deps.err(`cannot write the run log in runs (${errnoCode(e)})`);
      return EXIT.failed;
    }
    try {
      const w = await witness(
        "readback",
        () =>
          callArbiter(client, arbiterRequest(world, roomId, wish, "readback", frame.frame), {
            laws,
            banned,
            onCall: (r) => appendJsonl(callsPath, maskDeep({ label: "witness", row: rowId, ...frameRecord(frame), ...r }, banned)),
          }),
        { now: deps.now, confirm: (out) => deps.confirm(wish, out) },
      );
      // A promoted wish is a visitor's, and the canonical world goes public: source visitor, and no email hash.
      const applied = apply(world, { branch: roomId, wish, arbiter: w.out, stamps: w.stamps, source: "visitor" });
      world = applied.world;
      node = applied.node;
      branchName = applied.branch.name;
      await saveWorld(worldPath, world);
      appendJsonl(logPath, { event: "witnessed", stage, row: rowId, node: node.id, branch: applied.branch.id });
      const a = w.out;
      deps.out(`Verdict: ${a.verdict}${a.contradicts ? ` (contradicts ${a.contradicts})` : ""} -> node ${node.id} on ${applied.branch.id}`);
      if (applied.branch.id !== roomId) {
        deps.err(`note: the arbiter read this wish as a contradiction, so ${node.id} opened ${applied.branch.id} from the head of "${ROOM_BRANCH}" and is not on it.`);
      }
      deps.out(`Grant at ${w.stamps.t_grant}: ${a.grant.text}`);
      deps.out(`Price at ${w.stamps.t_price}: ${a.price.text} (taken from "${a.price.taken_from}", ${a.debt.kind})`);
      deps.out(totalsLine(world, applied.branch.id));
    } catch (e) {
      if (e instanceof ArbiterDeclined || e instanceof ArbiterInvalid || e instanceof WitnessClosed) {
        deps.err(`${e.message}; ${rowId} is untouched and world.json is unchanged`);
        return EXIT.failed;
      }
      if (e instanceof WishBanned) {
        deps.err(e.message);
        return EXIT.usage;
      }
      throw e;
    }
  } else {
    branchName = world.branches.find((b) => b.id === node?.branch)?.name ?? node.branch;
  }
  // Finals on both lanes, through the render path and its spend gate (the gate above already took the hard stop).
  if (todo.length > 0) {
    const code = await cmdRender(
      [node.id, "--final", "--lane", todo.length === 2 ? "both" : (todo[0] as LaneName), "--world", worldPath, "--max-credits", String(maxCredits), "--yes"],
      deps,
      banned,
    );
    if (code !== EXIT.ok) {
      deps.err(`witness stopped: ${node.id} is in the world but its finals are not all rendered, and ${rowId} is not marked. Fix the cause and run the same command again: it asks and spends nothing twice.`);
      return code;
    }
  }
  try {
    await markPromoted(cf, dbId, rowId, node.id);
  } catch (e) {
    deps.err(e instanceof MarkRefused ? e.message : cfLine(e));
    deps.err(`${rowId} is NOT marked promoted in ${stage}. The finals are rendered and ${node.id} is in the world: run the same command again to mark it (it asks and spends nothing).`);
    return EXIT.failed;
  }
  appendJsonl(logPath, { event: "marked", stage, row: rowId, node: node.id });
  deps.out(`${rowId} is promoted as ${node.id} (${stage}'s D1 says so).`);
  const exported = await cmdExport(["--world", worldPath, "--out", "web/.world-export"], deps, banned);
  if (exported !== EXIT.ok) {
    deps.err(`${rowId} is promoted as ${node.id}, but the export failed: fix the cause, then run engine export --out web/.world-export`);
    return exported;
  }
  deps.out("");
  deps.out(`Next, for Aaron (${node.id} is on "${branchName}"):`);
  deps.out(`  1. Mirror the new finals: uv run --with boto3 python tools/media.py plan, then, under the R2 env, tools/media.py upload and tools/media.py manifest`);
  deps.out("  2. Rebuild web/src/data/world.json and the stills: npm run world -w web");
  deps.out(`  3. Deploy: web/tools/deploy-staging.sh, check, then GO_LIVE=yes web/tools/deploy-production.sh (${D1_NAMES[stage]} is already marked)`);
  deps.out("  The runbook is in README.md, \"Promoting a wish\".");
  return EXIT.ok;
}

async function cmdRoomHide(args: string[], deps: CliDeps): Promise<number> {
  const { values, positionals } = parse({
    args,
    allowPositionals: true,
    options: { stage: { type: "string" }, yes: { type: "boolean", default: false } },
  });
  const rowId = positionals[0];
  if (rowId === undefined || positionals.length > 1 || !VISITOR_ID.test(rowId)) {
    deps.err(USAGE);
    return EXIT.usage;
  }
  const stage = STAGES.find((s) => s === values.stage);
  if (stage === undefined) {
    deps.err("--stage must be staging or production");
    return EXIT.usage;
  }
  deps.out(`engine room hide: takes ${rowId} down in ${stage} (its row goes hidden in ${D1_NAMES[stage]}); no paid call.`);
  if (!values.yes) {
    deps.err("Refusing without --yes.");
    return EXIT.refused;
  }
  let hidden;
  let standing: HideStanding | null = null;
  try {
    if (deps.cf === undefined) throw new Error("no Cloudflare client");
    const cf = deps.cf();
    const dbId = await d1IdFor(cf, stage);
    hidden = await hideRow(cf, dbId, rowId);
    if (hidden === null) standing = await standingOf(cf, dbId, rowId);
  } catch (e) {
    deps.err(cfLine(e));
    return EXIT.failed;
  }
  if (hidden === null) {
    if (standing === null) deps.err(`${rowId} is not in the ${stage} room.`);
    else if (standing.status !== "hidden") deps.err(`${rowId} is "${standing.status}": only a wish that is ${HIDE_FROM.join(", ")} can be hidden. Nothing was changed.`);
    else {
      // Already hidden (a rerun after a crash, or a hide whose answer was lost): the work that follows is the same, so the keys are printed again.
      deps.out(`${rowId} is already hidden in ${stage}. Nothing was changed.`);
      printTakedownSteps(deps, standing);
      return EXIT.ok;
    }
    return EXIT.failed;
  }
  deps.out(`${rowId} is hidden in ${stage}: it has left the visitors' lane, /api/room and the page.`);
  printTakedownSteps(deps, hidden);
  return EXIT.ok;
}

/** What follows a takedown: the canonical node left alone, the row's R2 keys, and the three steps that remove the media. */
function printTakedownSteps(deps: CliDeps, row: HiddenRow): void {
  if (row.promoted_as !== null) {
    deps.out(`It was promoted as ${row.promoted_as}. That canonical node is untouched: taking it out of world/world.json is a separate call.`);
  }
  const keys = [row.wished_clip_key, row.billed_clip_key].filter((k): k is string => k !== null);
  if (keys.length === 0) {
    deps.out("It has no drafts in R2 yet (a draft still downloading is deleted when it lands).");
    deps.out(`Next: a few minutes later, run the sweep in case that delete failed: op run --env-file=<the R2 env> -- uv run --with boto3 python tools/media.py room-delete --row ${row.id} --stage <staging|production>`);
    return;
  }
  deps.out("Its drafts in R2:");
  for (const k of keys) deps.out(`  ${k}`);
  deps.out("Next:");
  deps.out(`  1. Delete them: op run --env-file=<the R2 env> -- uv run --with boto3 python tools/media.py room-delete ${keys.join(" ")}`);
  deps.out(`  2. If it was rendering, a few minutes later sweep for a late draft: the same command with --row ${row.id} --stage <staging|production> in place of the keys.`);
  deps.out("  3. Wait up to an hour: the media host caches a room clip for 3600 s, so a copy may be served until then.");
}

export async function main(argv: string[], deps: CliDeps): Promise<number> {
  const [cmd, ...rest] = argv;
  // The paid commands, and export (the public copy of the world), need the banned list.
  const needsList =
    cmd === "wish" ||
    (cmd === "seeds" && rest[0] === "run") ||
    cmd === "rewish" ||
    cmd === "render" ||
    cmd === "eval" ||
    cmd === "swap" ||
    cmd === "export" ||
    cmd === "witness";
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
    if (cmd === "rewish") return await cmdRewish(rest, deps, banned);
    if (cmd === "ledger") return await cmdLedger(rest, deps);
    if (cmd === "render") return await cmdRender(rest, deps, banned);
    if (cmd === "eval") return await cmdEval(rest, deps, banned);
    if (cmd === "swap" && rest[0] === "ask") return await cmdSwapAsk(rest.slice(1), deps, banned);
    if (cmd === "swap" && rest[0] === "render") return await cmdSwapRender(rest.slice(1), deps, banned);
    if (cmd === "export") return await cmdExport(rest, deps, banned);
    if (cmd === "fetch") return await cmdFetch(rest, deps);
    if (cmd === "branch") return await cmdBranch(rest, deps);
    if (cmd === "witness") return await cmdWitness(rest, deps, banned);
    if (cmd === "room" && rest[0] === "hide") return await cmdRoomHide(rest.slice(1), deps);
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
    cf: () => cfFromEnv(),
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
