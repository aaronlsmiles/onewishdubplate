import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BannedListError, bannedHits, compileBanned, maskBanned, maskDeep } from "../src/banned.ts";
import { loadBannedFromEnv } from "../src/banned-node.ts";
import { BANNED_FIXTURE } from "./fixtures.ts";

describe("compileBanned + bannedHits (pure)", () => {
  it("finds case-insensitive matches, ignoring comments and blanks", () => {
    const rx = compileBanned("# a comment line\nzebrafoo\n\nquux(bar|baz)\n");
    expect(rx).toHaveLength(2);
    expect(bannedHits("a Zebrafoo by the track", rx)).toEqual(["Zebrafoo"]);
    expect(bannedHits("QUUXBAZ and zebrafoo", rx)).toEqual(["zebrafoo", "QUUXBAZ"]);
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
