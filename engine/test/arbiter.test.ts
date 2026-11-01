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

  it("requires fields.term \"forever\" exactly when debt.kind is \"standing\"", () => {
    const rain = fixture("accrete-rain"); // forever, standing
    const lamps = fixture("accrete-lamps"); // one night, once
    const req = request({ wish: wish("Light the trains' lamps, for one night.") });
    expect(validate(lamps, req)).toEqual([]);
    expect(validate({ ...rain, debt: { kind: "once" } }, request()).map((x) => x.field)).toEqual(["debt.kind"]);
    expect(validate({ ...lamps, debt: { kind: "standing" } }, req).map((x) => x.field)).toEqual(["debt.kind"]);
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
