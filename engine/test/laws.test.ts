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

  it("marks the system block as a cache breakpoint", () => {
    const laws = loadLaws();
    expect(systemBlock(laws)).toEqual([{ type: "text", text: systemText(laws), cache_control: { type: "ephemeral" } }]);
  });
});
