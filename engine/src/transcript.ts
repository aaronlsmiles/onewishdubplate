import { ARBITER_MODEL } from "./arbiter.ts";
import { ledger } from "./ledger.ts";
import type { Node, World, WitnessMode } from "./schema.ts";
import type { Seed } from "./seeds.ts";

export type Entry = { seed: Seed } & ({ node: Node } | { error: string });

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

/** A transcript's title and first paragraph, when it is not a seeds run's (rewish). */
export interface TranscriptHead {
  title: string;
  intro: string;
}

export interface TranscriptOptions {
  /** A seeds run that wrote world/world.json (the canonical world), not a dry round 0. */
  real?: boolean;
  /** Title and first paragraph for a run that is not a seeds run (rewish). */
  head?: TranscriptHead;
}

export function renderTranscript(
  mode: WitnessMode,
  entries: Entry[],
  world: World,
  calls: number,
  at: Date,
  { real = false, head }: TranscriptOptions = {},
): string {
  const rows = world.branches.map((b) => {
    const t = ledger(world, b.id);
    return `| ${b.id} | ${b.from_node ?? "-"} | ${t.wishes} | ${t.standing} | ${t.charge_wishes} | ${t.credits} |`;
  });
  return [
    head ? head.title : real ? `# Seeds run · ${mode}` : `# Round 0 · ${mode}`,
    "",
    head
      ? `${head.intro} ${entries.length} nodes, ${calls} arbiter calls (${ARBITER_MODEL}). Written ${at.toISOString()}.`
      : real
        ? `Applied to world/world.json in order, on the trunk. No Runway call. ${entries.length} seeds, ${calls} arbiter calls (${ARBITER_MODEL}). Written ${at.toISOString()}.`
        : `Text only: no Runway call, and world/world.json is not touched. ${entries.length} seeds, ${calls} arbiter calls (${ARBITER_MODEL}). Written ${at.toISOString()}.`,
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
