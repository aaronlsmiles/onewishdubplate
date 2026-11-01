import { describe, expect, it } from "vitest";
import { HOUSE_RULES, systemBlock, systemText } from "../src/laws.ts";
import { loadLaws } from "../src/laws-node.ts";

describe("laws", () => {
  it("reads laws.md from the repo root", () => {
    const laws = loadLaws();
    expect(laws.startsWith("One Wish Dubplate: the laws")).toBe(true);
    for (const h of ["1. Witness.", "2. Nearest.", "3. One world, one ledger.", "4. Shown."]) expect(laws).toContain(h);
  });

  it("builds the system text from the laws verbatim plus every house rule", () => {
    const laws = loadLaws();
    const text = systemText(laws);
    expect(text.startsWith(laws.trimEnd())).toBe(true);
    for (const r of HOUSE_RULES) expect(text).toContain(`- ${r}`);
    expect(systemText(laws)).toBe(text); // byte-stable: the cache key
  });

  it("states plainly that a named term is once and ends, and a blank term is forever and standing", () => {
    const rules = HOUSE_RULES.join("\n");
    expect(rules).toContain('A named term means once: debt.kind is "once", the charge is paid once and the grant ends');
    expect(rules).toContain('A blank term means forever: fields.term is "forever" and debt.kind is "standing"');
  });

  it("carries the six round-0 edits", () => {
    const rules = HOUSE_RULES.join("\n");
    // 1. a named payer or term in the wish is copied; only a wish that says neither reads as nearest / forever
    expect(rules).toContain("If the wish's own words name who pays or for how long, copy that into fields.paid_by / fields.term");
    expect(rules).toContain('only a wish that says neither reads as "nearest" / "forever"');
    // 2. both video prompts end with the sentence
    expect(rules).toContain('End both video prompts with the sentence "No text on screen."');
    // 3. the lane's current state
    expect(rules).toContain("Describe the world as the standing prices have left it");
    // 4. no ledger numbers
    expect(rules).toContain("Do not state ledger numbers in reasoning; the code counts them.");
    // 5. no witness mode
    expect(rules).toContain("Do not mention the witness mode in reading or anywhere else.");
    // 6. several contradicted grants
    expect(rules).toContain("name the most direct one in contradicts and list the others in reasoning");
  });

  it("marks the system block as a cache breakpoint", () => {
    const laws = loadLaws();
    expect(systemBlock(laws)).toEqual([{ type: "text", text: systemText(laws), cache_control: { type: "ephemeral" } }]);
  });
});
