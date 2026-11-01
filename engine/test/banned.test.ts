import { afterEach, describe, expect, it, vi } from "vitest";
import { bannedHits, resetBannedForTests } from "../src/banned.ts";
import { BANNED_FIXTURE } from "./fixtures.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetBannedForTests();
});

describe("bannedHits", () => {
  it("finds case-insensitive matches from the file, ignoring comments and blanks", () => {
    vi.stubEnv("OWD_BANNED_FILE", BANNED_FIXTURE);
    expect(bannedHits("a Zebrafoo by the track")).toEqual(["Zebrafoo"]);
    expect(bannedHits("QUUXBAZ and zebrafoo")).toEqual(["zebrafoo", "QUUXBAZ"]);
    expect(bannedHits("rain over the yard")).toEqual([]);
    expect(bannedHits("dummy list for tests")).toEqual([]); // the comment line is not a pattern
  });

  it("returns [] and warns once when OWD_BANNED_FILE is unset", () => {
    vi.stubEnv("OWD_BANNED_FILE", "");
    const write = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    expect(bannedHits("zebrafoo")).toEqual([]);
    expect(bannedHits("zebrafoo")).toEqual([]);
    expect(write).toHaveBeenCalledTimes(1);
    expect(String(write.mock.calls[0]?.[0])).toContain("OWD_BANNED_FILE");
  });
});
