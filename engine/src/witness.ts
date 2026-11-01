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

export interface WitnessDeps {
  now: () => Date;
  /** Readback only: shown the reading and fields; resolves when the wisher takes it, rejects if they never do. */
  confirm: (out: ArbiterOut) => Promise<void>;
}

export interface Witnessed {
  out: ArbiterOut;
  stamps: Stamps;
}

/**
 * readback: the reading is shown first; only "take" stamps witnessed_at. One wish is one wish:
 * there is no reword and no second call. If the answer never comes, nothing is stamped.
 * silent: witnessed_at is the call's completion time; the reading goes to the log only.
 */
export async function witness(
  mode: WitnessMode,
  call: () => Promise<ArbiterOut>,
  deps: WitnessDeps,
): Promise<Witnessed> {
  const out = await call();
  if (mode === "readback") await deps.confirm(out);
  return { out, stamps: stamp(out, deps.now()) };
}

export function readbackText(wish: Wish, out: ArbiterOut): string {
  return [
    `Wish:    ${wish.text}`,
    `Reading: ${out.reading}`,
    `Paid by: ${out.fields.paid_by}`,
    `Term:    ${out.fields.term}`,
  ].join("\n");
}
