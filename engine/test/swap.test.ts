import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GENESIS_FRAME_LINE, HOUSE_RULES } from "../src/laws.ts";
import { P62_HARD_STOP_CREDITS, P62_SPEND_LOG, SwapStrings, checkStrings, pngSize, registerHits, swapClipPath, swapLastFramePath } from "../src/swap.ts";
import { BANNED } from "./fixtures.ts";

const FIX = fileURLToPath(new URL("./fixtures/swap-strings.json", import.meta.url));

describe("registerHits", () => {
  it("finds the register words and their forms, whole words only", () => {
    expect(registerHits("An ink line drawing of a yard")).toEqual(["ink", "line", "drawing"]);
    expect(registerHits("Power LINES, a photograph, sketchy hatching, painted sheds")).toEqual(["lines", "photograph", "sketchy", "hatching", "painted"]);
    expect(registerHits("inking, linework, line-art, photoreal, crosshatched")).toEqual(["inking", "linework", "line", "photoreal", "crosshatched"]);
    expect(registerHits("A pink sky, a lineman's van, a blinking lamp, a paint tin")).toEqual([]);
  });
  it("flags P02's own strings, so the swap has to replace them", () => {
    expect(registerHits(GENESIS_FRAME_LINE).length).toBeGreaterThan(0);
    expect(registerHits(HOUSE_RULES[0]!).length).toBeGreaterThan(0);
  });
});

describe("SwapStrings and checkStrings", () => {
  const good = JSON.parse(readFileSync(FIX, "utf8"));
  it("the fixture parses and is clean", () => {
    expect(checkStrings(SwapStrings.parse(good), BANNED)).toEqual([]);
  });
  it("needs all four strings and nothing else", () => {
    expect(() => SwapStrings.parse({ ...good, house_rules: { 1: "a", 4: "b" } })).toThrow();
    expect(() => SwapStrings.parse({ ...good, extra: 1 })).toThrow();
    expect(() => SwapStrings.parse({ ...good, genesis_caption: " " })).toThrow();
  });
  it("reports a banned word by field, as a count only, never the word", () => {
    const bad = SwapStrings.parse({ ...good, genesis_caption: "A yard with a zebrafoo.", house_rules: { ...good.house_rules, 6: "show the quuxbar and the quuxbaz" } });
    const hits = checkStrings(bad, BANNED);
    expect(hits.map((h) => [h.field, h.kind])).toEqual([
      ["genesis_caption", "banned"],
      ["house_rules.6", "banned"],
    ]);
    expect(JSON.stringify(hits).toLowerCase()).not.toContain("zebrafoo");
    expect(JSON.stringify(hits).toLowerCase()).not.toContain("quux");
    expect(hits[0]?.words).toEqual(["[banned]"]);
  });
  it("reports register words by field", () => {
    const bad = SwapStrings.parse({ ...good, genesis_caption: "An ink yard.", house_rules: { ...good.house_rules, 4: "the drawing shown" } });
    expect(checkStrings(bad, BANNED)).toEqual([
      { field: "genesis_caption", kind: "register", words: ["ink"] },
      { field: "house_rules.4", kind: "register", words: ["drawing"] },
    ]);
  });
});

describe("paths and constants", () => {
  it("P62 has its own log and stop", () => {
    expect(P62_SPEND_LOG).toBe("p62/runs/runway-calls.jsonl");
    expect(P62_HARD_STOP_CREDITS).toBe(4300);
  });
  it("clip paths", () => {
    expect(swapClipPath("Hd", "s01", 12)).toBe("p62/runs/clips/Hd/s01-seed12.mp4");
    expect(swapLastFramePath("L′", "s10", 3)).toBe("p62/runs/clips/L′/s10-seed3-last.png");
  });
  it("refuses ids that could leave the folder", () => {
    for (const bad of ["../x", "a/b", "", ".", "Hd.mp4"]) expect(() => swapClipPath(bad, "s01", 1)).toThrow();
    expect(() => swapClipPath("Hd", "s01/..", 1)).toThrow();
    expect(() => swapClipPath("Hd", "s01", -1)).toThrow();
    expect(() => swapClipPath("Hd", "s01", 1.5)).toThrow();
  });
});

describe("pngSize", () => {
  it("reads the IHDR size", () => {
    const genesis = readFileSync(fileURLToPath(new URL("../../world/frames/genesis.png", import.meta.url)));
    expect(pngSize(genesis)).toEqual({ width: 1280, height: 720 });
  });
  it("refuses a non-PNG", () => {
    expect(() => pngSize(Buffer.from("not a png at all, not at all"))).toThrow(/not a PNG/);
  });
});
