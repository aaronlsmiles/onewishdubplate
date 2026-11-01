import { readFileSync } from "node:fs";
import { BannedListError, compileBanned } from "./banned.ts";

/**
 * Read and compile the file OWD_BANNED_FILE names. Unset, unreadable or a bad regex throws
 * BannedListError with a plain message; neither the path nor the list's contents are printed.
 */
export function loadBannedFromEnv(env: Record<string, string | undefined> = process.env): RegExp[] {
  const path = env.OWD_BANNED_FILE;
  if (!path) {
    throw new BannedListError(
      "OWD_BANNED_FILE is not set. The paid commands need the banned list: a file of regexes, one per line, kept outside the repo.",
    );
  }
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code ?? "error";
    throw new BannedListError(`OWD_BANNED_FILE cannot be read (${code}).`);
  }
  return compileBanned(text);
}
