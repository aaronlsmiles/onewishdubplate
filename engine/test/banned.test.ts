import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BannedListError, bannedHits, compileBanned } from "../src/banned.ts";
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
