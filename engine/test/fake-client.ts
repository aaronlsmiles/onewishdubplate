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
