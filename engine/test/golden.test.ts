import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildParams, buildUserTurn, callArbiter } from "../src/arbiter.ts";
import type { ArbiterFrame } from "../src/arbiter.ts";
import { LANES, planRender } from "../src/chain.ts";
import type { Kind } from "../src/chain.ts";
import { loadLaws } from "../src/laws-node.ts";
import { systemText } from "../src/laws.ts";
import { arbiterRequest, frameLine } from "../src/request.ts";
import { DEFAULT_GENESIS, newWorld, parseWorld } from "../src/world-core.ts";
import type { Wish } from "../src/schema.ts";
import { fakeClient, request, textResponse } from "./fake-client.ts";
import { BANNED, fixture } from "./fixtures.ts";

// The committed world (11 nodes, five branches): what P02 renders from. Its frames are gitignored,
// and planRender never opens them, so the snapshot needs only the JSON.
const WORLD = parseWorld(readFileSync(fileURLToPath(new URL("../../world/world.json", import.meta.url)), "utf8"));
const KINDS: Kind[] = ["probe", "final"];
const WISH: Wish = { text: "Bring the birds back.", paid_by: null, term: null };
// A stand-in image: the request carries it as base64; its bytes don't matter to the snapshot.
const FRAME: ArbiterFrame = { path: "world/frames/golden.png", media_type: "image/png", data: Buffer.from("golden-frame").toString("base64") };

function outcome(f: () => unknown): unknown {
  try {
    return { ok: f() };
  } catch (e) {
    return { error: (e as Error).name, message: (e as Error).message };
  }
}

describe("golden: P02's request surfaces", () => {
  it("planRender for every node, lane, kind and regen", () => {
    const all: Record<string, unknown> = {};
    for (const n of WORLD.nodes)
      for (const lane of LANES)
        for (const kind of KINDS)
          for (const regen of [false, true]) all[`${n.id} ${lane} ${kind} regen=${regen}`] = outcome(() => planRender(WORLD, n.id, lane, kind, regen));
    expect(all).toMatchSnapshot();
  });

  it("systemText on the real laws", () => {
    expect(systemText(loadLaws())).toMatchSnapshot();
  });

  it("frameLine and buildUserTurn on every branch, text and image", () => {
    const all: Record<string, unknown> = {};
    for (const b of WORLD.branches) {
      all[`${b.id} frameLine text`] = frameLine(WORLD, b.id, false);
      all[`${b.id} frameLine image`] = frameLine(WORLD, b.id, true);
      all[`${b.id} userTurn text`] = buildUserTurn(arbiterRequest(WORLD, b.id, WISH, "readback"));
      all[`${b.id} userTurn image`] = buildUserTurn(arbiterRequest(WORLD, b.id, WISH, "readback", FRAME));
    }
    expect(all).toMatchSnapshot();
  });

  it("the room's request (wish.ts builds it this way)", () => {
    const branch = WORLD.branches[WORLD.branches.length - 1]!.id;
    const req = arbiterRequest(WORLD, branch, WISH, WORLD.genesis.mode, FRAME, { imageFrom: "n010" });
    expect(buildParams(loadLaws(), buildUserTurn(req), req.frame)).toMatchSnapshot();
  });

  it("frameLine and buildUserTurn on an empty world, text and image", () => {
    const empty = newWorld(DEFAULT_GENESIS);
    expect({
      frameLineText: frameLine(empty, "trunk", false),
      frameLineImage: frameLine(empty, "trunk", true),
      userTurnText: buildUserTurn(arbiterRequest(empty, "trunk", WISH, "readback")),
      userTurnImage: buildUserTurn(arbiterRequest(empty, "trunk", WISH, "readback", FRAME)),
    }).toMatchSnapshot();
  });

  it("buildParams with no frame", () => {
    const empty = newWorld(DEFAULT_GENESIS);
    const req = arbiterRequest(empty, "trunk", WISH, "readback");
    expect(buildParams(loadLaws(), buildUserTurn(req))).toMatchSnapshot();
  });

  it("callArbiter's second attempt, after an invalid first answer", async () => {
    const good = fixture("accrete-rain");
    const missing = { ...good, price: { ...good.price, prompt: "The sky thins to bare paper." } };
    const client = fakeClient([textResponse(missing), textResponse(good)]);
    await callArbiter(client, request(), { laws: loadLaws(), banned: BANNED });
    expect(client.calls).toHaveLength(2);
    expect(client.calls[1]).toMatchSnapshot();
  });
});
