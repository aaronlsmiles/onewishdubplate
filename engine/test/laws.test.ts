import { describe, expect, it } from "vitest";
import { HOUSE_RULES, houseRules, systemBlock, systemText } from "../src/laws.ts";
import type { HouseRuleOverrides } from "../src/laws.ts";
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
    // 3. the lane's current state: replaced in sub-plan B3 by the rule to draw only what the frame shows
    expect(rules).toContain("You are shown the frame this wish starts from. Draw only what it shows");
    // 4. no ledger numbers
    expect(rules).toContain("Do not state ledger numbers in reasoning; the code counts them.");
    // 5. no witness mode
    expect(rules).toContain("Do not mention the witness mode in reading or anywhere else.");
    // 6. several contradicted grants
    expect(rules).toContain("name the most direct one in contradicts and list the others in reasoning");
  });

  it("sub-plan B2: one chain and a promise; both prompts start from the world before this wish, and the price comes at 1 or 2 s", () => {
    const text = systemText(loadLaws());
    // Sub-plan B3: the shared still is the frame the arbiter is shown, before this wish.
    expect(text).toContain(
      "- grant.prompt and price.prompt each describe one continuous 5-second motion from the same still frame: the frame you are shown, before this wish.",
    );
    expect(text).toContain("grant.prompt shows the grant arriving.");
    expect(text).toContain(
      "price.prompt shows the same grant arriving in the same way and then, from price.at_seconds, the price taking hold; it never describes the grant as already there at the start.",
    );
    expect(text).toContain("Both are under 900 characters, with no text on screen and no names.");
    expect(text).toContain("- grant.at_seconds is always 0. price.at_seconds is 1 or 2: the whole second at which the price starts to take hold.");
    expect(text).not.toContain("from 1 to 4");
    expect(text).not.toContain("the lane's current state");
    expect(text).toContain(
      "- price.prompt says in words when the price takes hold, for example 'after one second' or 'after two seconds', matching price.at_seconds.",
    );
    expect(text).toContain("- The grant arrives within the first second in both prompts, so a two-second clip shows it whole.");
  });

  it("sub-plan B3: draw only what the shown frame holds, and a price is a new visible change", () => {
    const text = systemText(loadLaws());
    expect(text).toContain(
      "- You are shown the frame this wish starts from. Draw only what it shows, naming its objects as they look there. A standing grant or price that the frame does not show stays out of both prompts; the ledger still counts it. If the wish, or the price you take, names something as already there that the frame does not show (not what the grant itself brings), show it through what the frame does show (its traces, its marks, what stands where it would be) and say so in reasoning; never paint the missing thing in.\n",
    );
    expect(text).toContain(
      "- The price is a visible change to something the wish names or the frame shows, which the grant alone does not have: something taken, broken, emptied, worn or burned away, which a viewer can point to in the last frame. Never a slowing, a stillness, a settling, or the grant simply carrying on.\n",
    );
    expect(text).not.toContain("The price is a new visible change");
    expect(text).not.toContain("names something the frame does not show"); // the old wording forbade the grant's own arrival
    // B3 fix round: a payer is looked for in the frame only, not in the standing grants' text.
    expect(text).toContain(
      "- Never invent a character. If the wish names a payer who is not in the frame, the price goes to the nearest thing instead, and the reading says so.\n",
    );
    expect(text).not.toContain("not in the frame or the standing grants");
    expect(text).not.toContain("Describe the world as the standing prices have left it");
    // One start frame: no rule tells the arbiter to draw the world from the text of earlier grants or prices.
    expect(text).not.toContain("standing prices have left it");
    expect(text).not.toMatch(/as the standing (prices|grants)/);
    expect(text).not.toContain("not the untouched first frame");
  });

  it("marks the system block as a cache breakpoint", () => {
    const laws = loadLaws();
    expect(systemBlock(laws)).toEqual([{ type: "text", text: systemText(laws), cache_control: { type: "ephemeral" } }]);
  });
});

describe("house rule overrides", () => {
  const laws = "Laws.\n";
  it("no overrides is byte-identical to today", () => {
    expect(systemText(laws, {})).toBe(systemText(laws));
    expect(houseRules()).toEqual(HOUSE_RULES);
    expect(systemBlock(laws, {})).toEqual(systemBlock(laws));
  });
  it("replaces rules 1, 4 and 6 in place, counting from 1", () => {
    const r = houseRules({ 1: "ONE", 4: "FOUR", 6: "SIX" });
    expect(r).toHaveLength(HOUSE_RULES.length);
    expect(r[0]).toBe("ONE");
    expect(r[3]).toBe("FOUR");
    expect(r[5]).toBe("SIX");
    r.forEach((rule, i) => {
      if (![0, 3, 5].includes(i)) expect(rule).toBe(HOUSE_RULES[i]);
    });
    expect(systemText(laws, { 4: "FOUR" })).toContain("\n- FOUR\n");
    expect(systemText(laws, { 4: "FOUR" })).not.toContain(HOUSE_RULES[3]!);
  });
  it("refuses any other rule number, and an empty rule", () => {
    expect(() => houseRules({ 2: "X" } as unknown as HouseRuleOverrides)).toThrow(/only house rules 1, 4 and 6/);
    expect(() => houseRules({ 1: "  " })).toThrow(/empty/);
  });
  it("leaves the constant itself untouched", () => {
    const before = [...HOUSE_RULES];
    houseRules({ 1: "ONE" });
    expect(HOUSE_RULES).toEqual(before);
  });
});
