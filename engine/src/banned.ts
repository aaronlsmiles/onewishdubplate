import { readFileSync } from "node:fs";

const cache = new Map<string, RegExp[]>();
let warned = false;

function load(path: string): RegExp[] {
  const hit = cache.get(path);
  if (hit) return hit;
  const rx = readFileSync(path, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"))
    .map((l) => new RegExp(l, "i"));
  cache.set(path, rx);
  return rx;
}

/**
 * Matches of the banned list in `text`. The list lives outside the repo: OWD_BANNED_FILE
 * names a file of case-insensitive regexes, one per line (# comments, blanks ignored).
 * Unset: returns [] and warns once on stderr.
 */
export function bannedHits(text: string): string[] {
  const path = process.env.OWD_BANNED_FILE;
  if (!path) {
    if (!warned) {
      process.stderr.write("owd: OWD_BANNED_FILE is not set; banned-word check skipped\n");
      warned = true;
    }
    return [];
  }
  const hits: string[] = [];
  for (const rx of load(path)) {
    const m = rx.exec(text);
    if (m) hits.push(m[0]);
  }
  return hits;
}

/** Test hook. */
export function resetBannedForTests(): void {
  cache.clear();
  warned = false;
}
