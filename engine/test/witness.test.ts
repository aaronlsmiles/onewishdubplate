import { describe, expect, it, vi } from "vitest";
import type { ArbiterOut } from "../src/schema.ts";
import { readbackText, stamp, witness } from "../src/witness.ts";
import { T0, clock, fixture, wish } from "./fixtures.ts";

describe("stamp", () => {
  it("sets t_grant to witnessed_at and t_price to witnessed_at + at_seconds", () => {
    expect(stamp(fixture("accrete-lamps"), T0)).toEqual({
      witnessed_at: "2026-11-02T10:00:00.000Z",
      t_grant: "2026-11-02T10:00:00.000Z",
      t_price: "2026-11-02T10:00:01.000Z",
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
  });

  it("readback: one call; shows the reading, and take stamps after the answer", async () => {
    const now = clock();
    const call = vi.fn(async () => fixture("accrete-rain"));
    const confirm = vi.fn<(out: ArbiterOut) => Promise<void>>(async () => {
      now(); // the wisher takes a second to answer
    });
    const w = await witness("readback", call, { now, confirm });
    expect(call).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm.mock.calls[0]?.[0].price.taken_from).toBe("rain");
    expect(w.stamps.witnessed_at).toBe("2026-11-02T10:00:01.000Z");
    expect(w).not.toHaveProperty("rewords");
  });

  it("readback: if the answer never comes (input closed), nothing is stamped and there is still one call", async () => {
    const call = vi.fn(async () => fixture("accrete-rain"));
    const confirm = async () => {
      throw new Error("closed");
    };
    await expect(witness("readback", call, { now: () => T0, confirm })).rejects.toThrow("closed");
    expect(call).toHaveBeenCalledTimes(1);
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
