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

  it("sub-plan B2: one chain and a promise; both prompts start from the world before this wish, and the price comes at 1 or 2 s", () => {
    const text = systemText(loadLaws());
    expect(text).toContain(
      "- grant.prompt and price.prompt each describe one continuous 5-second motion from the same still frame: the world as the standing prices have left it before this wish.",
    );
    expect(text).toContain("grant.prompt shows the grant arriving.");
    expect(text).toContain(
      "price.prompt shows the same grant arriving in the same way and then, from price.at_seconds, the price taking hold; it never describes the grant as already there at the start.",
    );
    expect(text).toContain("Both are under 900 characters, with no text on screen and no names.");
    expect(text).toContain("- grant.at_seconds is always 0. price.at_seconds is 1 or 2: the whole second at which the price starts to take hold.");
    expect(text).not.toContain("from 1 to 4");
    expect(text).toContain(
      "- Describe the world as the standing prices have left it (the billed world as it stands before this wish), not the untouched first frame.",
    );
    expect(text).not.toContain("the lane's current state");
    expect(text).toContain(
      "- price.prompt says in words when the price takes hold, for example 'after one second' or 'after two seconds', matching price.at_seconds.",
    );
    expect(text).toContain("- The grant arrives within the first second in both prompts, so a two-second clip shows it whole.");
  });

  it("marks the system block as a cache breakpoint", () => {
    const laws = loadLaws();
    expect(systemBlock(laws)).toEqual([{ type: "text", text: systemText(laws), cache_control: { type: "ephemeral" } }]);
  });
});
