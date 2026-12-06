import { describe, expect, it } from "vitest";
import { standingGrants } from "../src/apply.ts";
import { GENESIS_FRAME_LINE } from "../src/laws.ts";
import { ledger } from "../src/ledger.ts";
import { arbiterRequest, frameLine } from "../src/request.ts";
import { DEFAULT_GENESIS, newWorld } from "../src/world-core.ts";
import { threeWishes } from "./build.ts";
import { wish } from "./fixtures.ts";

const FRAME = { path: "world/frames/x.jpg", media_type: "image/jpeg" as const, data: "AAAA" };

describe("frameLine", () => {
  it("captions the genesis image for the root, and the head's billed clip after it", () => {
    expect(frameLine(newWorld(DEFAULT_GENESIS), "trunk", true)).toBe(`${GENESIS_FRAME_LINE} The image is this frame.`);
    expect(frameLine(threeWishes(), "trunk", true)).toBe(
      "The image is the frame this wish starts from: the last frame of n002's billed clip. Draw from the image, not from any text here.",
    );
  });
  it("names the node the image comes from when it is not the head (the room's one start frame)", () => {
    expect(frameLine(threeWishes(), "b1", true, { imageFrom: "n010" })).toBe(
      "The image is the frame this wish starts from: the last frame of n010's billed clip. Draw from the image, not from any text here.",
    );
    expect(frameLine(newWorld(DEFAULT_GENESIS), "trunk", true, { imageFrom: "n010" })).toContain("n010's billed clip");
  });
  it("tells the head's clip in words when there is no image", () => {
    const w = threeWishes();
    expect(frameLine(newWorld(DEFAULT_GENESIS), "trunk", false)).toBe(GENESIS_FRAME_LINE);
    expect(frameLine(w, "trunk", false)).toMatch(new RegExp(`^${GENESIS_FRAME_LINE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} The frame starts where n002's billed clip ended: `));
  });
});

describe("genesisLine", () => {
  const CAPTION = "A yard: a track, two trains, poles and wires, low sheds.";
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  it("replaces the genesis words in a text-only root request", () => {
    expect(frameLine(newWorld(DEFAULT_GENESIS), "trunk", false, { genesisLine: CAPTION })).toBe(CAPTION);
    const req = arbiterRequest(newWorld(DEFAULT_GENESIS), "trunk", wish("Let it rain."), "readback", undefined, { genesisLine: CAPTION });
    expect(req.frameLine).toBe(CAPTION);
  });
  it("replaces them in the image caption and after a first wish", () => {
    expect(frameLine(newWorld(DEFAULT_GENESIS), "trunk", true, { genesisLine: CAPTION })).toBe(`${CAPTION} The image is this frame.`);
    expect(frameLine(threeWishes(), "trunk", false, { genesisLine: CAPTION })).toMatch(new RegExp(`^${esc(CAPTION)} The frame starts where n002's billed clip ended: `));
  });
  it("leaves the image-from-a-node caption alone: it carries no genesis words", () => {
    expect(frameLine(threeWishes(), "trunk", true, { genesisLine: CAPTION })).toBe(frameLine(threeWishes(), "trunk", true));
  });
  it("without it, nothing changes", () => {
    expect(frameLine(newWorld(DEFAULT_GENESIS), "trunk", false, {})).toBe(GENESIS_FRAME_LINE);
  });
});

describe("arbiterRequest", () => {
  it("carries the branch's standing grants and ledger, and the frame only when given", () => {
    const w = threeWishes();
    const text = arbiterRequest(w, "b1", wish("Bring the birds back."), "readback");
    expect(text).toEqual({
      wish: wish("Bring the birds back."), mode: "readback", standing: standingGrants(w, "b1"), totals: ledger(w, "b1"), frameLine: frameLine(w, "b1", false),
    });
    expect("frame" in text).toBe(false);
    const img = arbiterRequest(w, "b1", wish("Bring the birds back."), "readback", FRAME, { imageFrom: "n010" });
    expect(img.frame).toEqual(FRAME);
    expect(img.frameLine).toContain("n010's billed clip");
  });
});
