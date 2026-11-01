import type { ArbiterOut, Wish, WitnessMode } from "./schema.ts";
import type { Stamps } from "./world-core.ts";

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

/** Rewords allowed after the first answer in readback (so at most 1 + MAX_REWORDS answers). */
export const MAX_REWORDS = 3;

/** Readback went past the reword cap; nothing was stamped. */
export class RewordCap extends Error {
  constructor(max: number) {
    super(`reworded ${max} times; stopping. Nothing was stamped.`);
    this.name = "RewordCap";
  }
}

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
  const maxRewords = deps.maxRewords ?? MAX_REWORDS;
  let rewords = 0;
  for (;;) {
    const out = await call();
    if (mode === "silent") return { out, stamps: stamp(out, deps.now()), rewords };
    const decision = await deps.confirm(out);
    if (decision === "take") return { out, stamps: stamp(out, deps.now()), rewords };
    rewords += 1;
    if (rewords > maxRewords) throw new RewordCap(maxRewords);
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
