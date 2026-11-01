import type { ArbiterOut, World } from "../src/schema.ts";
import { apply } from "../src/apply.ts";
import { DEFAULT_GENESIS, newWorld } from "../src/world-core.ts";
import type { Stamps } from "../src/world-core.ts";
import { T0, fixture, wish } from "./fixtures.ts";

export function stampsAt(seconds: number, atSeconds = 2): Stamps {
  const t = new Date(T0.getTime() + seconds * 1000);
  return {
    witnessed_at: t.toISOString(),
    t_grant: t.toISOString(),
    t_price: new Date(t.getTime() + atSeconds * 1000).toISOString(),
  };
}

/** The rain fixture with the given debt kind (and the term that goes with it), verdict and contradicts. */
export function outWith(
  kind: "once" | "standing",
  verdict: "accrete" | "fork" = "accrete",
  contradicts: string | null = null,
): ArbiterOut {
  const base = fixture("accrete-rain");
  const term = kind === "standing" ? "forever" : "one night";
  return { ...base, fields: { ...base.fields, term }, verdict, contradicts, debt: { kind } };
}

/** trunk: n001 rain (standing), n002 lamps (once); b1: n003 rain stops (fork of n001). */
export function threeWishes(): World {
  let w = newWorld(DEFAULT_GENESIS);
  w = apply(w, { branch: "trunk", wish: wish("Let it rain."), arbiter: fixture("accrete-rain"), stamps: stampsAt(0, 2), source: "seed" }).world;
  w = apply(w, { branch: "trunk", wish: wish("Light the trains' lamps, for one night."), arbiter: fixture("accrete-lamps"), stamps: stampsAt(60, 3), source: "seed" }).world;
  w = apply(w, { branch: "trunk", wish: wish("Let the rain stop."), arbiter: fixture("fork-rain-stops"), stamps: stampsAt(120, 3), source: "seed" }).world;
  return w;
}
