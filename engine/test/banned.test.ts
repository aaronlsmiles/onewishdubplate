import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BannedListError, bannedHits, compileBanned, foldForMatch, maskBanned, maskDeep, mixesScripts } from "../src/banned.ts";
import { WishMixedScript, wishIsBanned, wishMixesScripts } from "../src/arbiter.ts";
import { Wish, stripControls } from "../src/schema.ts";
import { loadBannedFromEnv } from "../src/banned-node.ts";
import { BANNED_FIXTURE } from "./fixtures.ts";

describe("compileBanned + bannedHits (pure)", () => {
  it("finds case-insensitive matches, ignoring comments and blanks", () => {
    const rx = compileBanned("# a comment line\nzebrafoo\n\nquux(bar|baz)\n");
    expect(rx).toHaveLength(2);
    // The match runs on the folded text, so a hit comes back lower-cased.
    expect(bannedHits("a Zebrafoo by the track", rx)).toEqual(["zebrafoo"]);
    expect(bannedHits("QUUXBAZ and zebrafoo", rx)).toEqual(["zebrafoo", "quuxbaz"]);
    expect(bannedHits("rain over the yard", rx)).toEqual([]);
    expect(bannedHits("a comment line", rx)).toEqual([]);
  });

  it("refuses a bad regex by line number, never quoting the line", () => {
    const err = (() => {
      try {
        compileBanned("zebrafoo\n# note\nquux(bar\n");
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(BannedListError);
    expect((err as Error).message).toBe("OWD_BANNED_FILE line 3 is not a valid regular expression.");
  });
});

describe("compileBanned: empty matches and empty lists", () => {
  it("refuses a pattern that matches the empty string, naming its line", () => {
    for (const [text, line] of [["zebrafoo\nx*\n", 2], ["# c\n\n(a|)\n", 3], ["^\n", 1]] as const) {
      expect(() => compileBanned(text)).toThrow(BannedListError);
      expect(() => compileBanned(text)).toThrow(`OWD_BANNED_FILE line ${line} matches the empty string`);
    }
  });

  it("allows an empty list (comments only): the bring-your-own path", () => {
    expect(compileBanned("# nothing kept out yet\n\n")).toEqual([]);
    expect(compileBanned("")).toEqual([]);
  });
});

describe("maskBanned + maskDeep (pure)", () => {
  const rx = [...compileBanned("zebrafoo\nquux(bar|baz)\n"), /x*/i];

  it("replaces every hit of every pattern with [withheld]", () => {
    expect(maskBanned("a Zebrafoo and quuxBAZ, then zebrafoo again", rx)).toBe("a [withheld] and [withheld], then [withheld] again");
    expect(maskBanned("rain over the yard", rx)).toBe("rain over the yard"); // an empty-matching pattern masks nothing
  });

  it("masks every string inside objects and arrays, keys and other values untouched", () => {
    const row = { seed: "s01", attempt: 2, ok: null, answer: { reasoning: "zebrafoo", list: ["quuxbar", 3] } };
    expect(maskDeep(row, rx)).toEqual({ seed: "s01", attempt: 2, ok: null, answer: { reasoning: "[withheld]", list: ["[withheld]", 3] } });
  });
});

describe("the fold: a banned word can't slip past by its spelling", () => {
  // An invented pattern (never a real banned word).
  const rx = compileBanned("\\bforbiddenword\\b\n");
  const bypasses: Array<[string, string]> = [
    ["a word joiner (U+2060)", "forbidden\u2060word"],
    ["a BOM (U+FEFF)", "forbidden\uFEFFword"],
    ["a soft hyphen (U+00AD)", "forbidden\u00ADword"],
    ["a combining grapheme joiner (U+034F)", "forbidden\u034Fword"],
    ["tag characters (U+E0041, U+E007F)", "forbidden\u{E0041}\u{E007F}word"],
    ["a variation selector (VS16, U+FE0F)", "forbidden\uFE0Fword"],
    ["a precomposed diacritic (í, U+00ED)", "forb\u00EDddenword"],
    ["a combining diacritic (i + U+0301)", "forbi\u0301ddenword"],
    ["fullwidth letters", "\uFF46\uFF4F\uFF52\uFF42\uFF49\uFF44\uFF44\uFF45\uFF4E\uFF57\uFF4F\uFF52\uFF44"],
    ["the Hangul filler (U+3164)", "forbidden\u3164word"],
    ["upper case", "FORBIDDENWORD"],
  ];
  it.each(bypasses)("catches %s", (_name, spelled) => {
    expect(bannedHits(`a wish with ${spelled} in it`, rx)).toEqual(["forbiddenword"]);
    expect(wishIsBanned({ text: "Let it rain.", paid_by: spelled, term: null }, rx)).toBe(true);
    expect(maskBanned(`a wish with ${spelled} in it`, rx)).not.toMatch(/forbidden/i);
  });
  it("leaves ordinary text alone", () => {
    expect(bannedHits("forbidden words, word for word", rx)).toEqual([]);
    expect(foldForMatch("Café ﬁre")).toBe("cafe fire");
  });
  it("refuses a word that mixes Latin with Cyrillic or Greek (the Cyrillic о no fold can undo)", () => {
    const cyrillic = "f\u043Erbiddenword";
    expect(bannedHits(cyrillic, rx)).toEqual([]);
    expect(mixesScripts(cyrillic)).toBe(true);
    expect(mixesScripts("forbidd\u03B5nword")).toBe(true); // Greek epsilon
    expect(mixesScripts("forbidden\u2060\u043Eword")).toBe(true); // a joiner does not split the word
    expect(wishMixesScripts({ text: "Let it rain.", paid_by: null, term: cyrillic })).toBe(true);
    expect(new WishMixedScript().message).not.toContain(cyrillic);
    // Whole words in one script, side by side, are fine.
    expect(mixesScripts("snow on Москва and on Αθήνα, café")).toBe(false);
  });
  it("cleans the wish of format and default-ignorable characters, so stored text never hides one", () => {
    expect(stripControls("a\u2060b\uFEFFc\u00ADd\u034Fe\u{E0041}f\uFE0Fg\u3164h\u200Di")).toBe("abcdefghi");
    expect(Wish.parse({ text: "rain\u2060fall", paid_by: "the\u00ADtrains", term: null })).toEqual({ text: "rainfall", paid_by: "thetrains", term: null });
    expect(stripControls("café, Москва")).toBe("café, Москва");
  });
  it("keeps an emoji whole: a joiner between two emoji and a variation selector on its emoji survive cleaning byte for byte", () => {
    const family = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
    const heart = "\u2764\uFE0F";
    const flag = "\u{1F1EC}\u{1F1E7}";
    const keep = [family, heart, flag, "\u{1F3F3}\uFE0F\u200D\u{1F308}", "\u{1F469}\u{1F3FD}\u200D\u{1F680}", "\u2764\uFE0F\u200D\u{1F525}", "\u{1F3C3}\u200D\u2640\uFE0F", "1\uFE0F\u20E3", "\u2764\uFE0E"];
    for (const e of keep) expect(stripControls(e)).toBe(e);
    const wish = `Let ${family} and ${heart} wave a ${flag} flag.`;
    expect(stripControls(wish)).toBe(wish);
    expect(Wish.parse({ text: wish, paid_by: heart, term: family })).toEqual({ text: wish, paid_by: heart, term: family });
  });
  it("still removes a joiner or a variation selector anywhere else, and the banned word is still caught", () => {
    const rx = compileBanned("\\bforbiddenword\\b\n");
    for (const spelled of ["forbidden\u200Dword", "forbidden\uFE0Fword", "forbidden\uFE0Eword", "forbidden\u200D\uFE0Fword"]) {
      expect(stripControls(spelled)).toBe("forbiddenword");
      expect(bannedHits(`a wish with ${spelled} in it`, rx)).toEqual(["forbiddenword"]);
      expect(bannedHits(stripControls(spelled), rx)).toEqual(["forbiddenword"]);
      expect(Wish.parse({ text: spelled, paid_by: null, term: null }).text).toBe("forbiddenword");
    }
    // Beside a letter, a digit that is no keycap, the start or the end of the text: removed.
    expect(stripControls("a\u200D\u{1F600}")).toBe("a\u{1F600}");
    expect(stripControls("\u{1F600}\u200Da")).toBe("\u{1F600}a");
    expect(stripControls("\u200D\u{1F600}\u200D")).toBe("\u{1F600}");
    expect(stripControls("1\uFE0F2")).toBe("12");
    expect(stripControls("a\uFE0F\u20E3")).toBe("a\u20E3");
  });
});

describe("loadBannedFromEnv (node)", () => {
  it("compiles the file OWD_BANNED_FILE names", () => {
    expect(loadBannedFromEnv({ OWD_BANNED_FILE: BANNED_FIXTURE })).toHaveLength(2);
  });

  it("refuses when OWD_BANNED_FILE is unset or blank", () => {
    for (const env of [{}, { OWD_BANNED_FILE: "" }]) {
      expect(() => loadBannedFromEnv(env)).toThrow(BannedListError);
      expect(() => loadBannedFromEnv(env)).toThrow(/OWD_BANNED_FILE is not set/);
    }
  });

  it("refuses an unreadable file without printing its path", () => {
    const missing = join(mkdtempSync(join(tmpdir(), "owd-banned-")), "nope.txt");
    expect(() => loadBannedFromEnv({ OWD_BANNED_FILE: missing })).toThrow("OWD_BANNED_FILE cannot be read (ENOENT).");
  });

  it("refuses a file with a bad regex", () => {
    const path = join(mkdtempSync(join(tmpdir(), "owd-banned-")), "bad.txt");
    writeFileSync(path, "quux(bar\n");
    expect(() => loadBannedFromEnv({ OWD_BANNED_FILE: path })).toThrow("line 1 is not a valid regular expression");
  });
});
