/**
 * The banned list, pure (no node:*, no process): safe for the Worker. The list itself lives
 * outside the repo; banned-node.ts reads it from OWD_BANNED_FILE for the CLI.
 * Format: one case-insensitive regex per line; # comments and blank lines ignored.
 */

export class BannedListError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BannedListError";
  }
}

/**
 * Compile the list. A bad regex, or one that matches the empty string (it would match every
 * text), throws BannedListError naming the line number, never its text. An empty list (comments
 * only) is allowed: it is the bring-your-own path.
 */
export function compileBanned(text: string): RegExp[] {
  const out: RegExp[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return;
    let rx: RegExp;
    try {
      rx = new RegExp(line, "i");
    } catch {
      throw new BannedListError(`OWD_BANNED_FILE line ${i + 1} is not a valid regular expression.`);
    }
    if (rx.test("")) {
      throw new BannedListError(`OWD_BANNED_FILE line ${i + 1} matches the empty string; every pattern must match at least one character.`);
    }
    out.push(rx);
  });
  return out;
}

/** The matched text of every pattern that hits `text`, in list order. */
export function bannedHits(text: string, patterns: readonly RegExp[]): string[] {
  const hits: string[] = [];
  for (const rx of patterns) {
    const m = rx.exec(text);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export const WITHHELD = "[withheld]";

/** Every hit of every pattern replaced by [withheld]. Empty matches are left alone. */
export function maskBanned(text: string, patterns: readonly RegExp[]): string {
  let out = text;
  for (const rx of patterns) {
    const all = new RegExp(rx.source, rx.flags.includes("g") ? rx.flags : `${rx.flags}g`);
    out = out.replace(all, (m) => (m === "" ? m : WITHHELD));
  }
  return out;
}

/** maskBanned applied to every string inside a JSON-like value (keys are left as they are). */
export function maskDeep<T>(value: T, patterns: readonly RegExp[]): T {
  if (typeof value === "string") return maskBanned(value, patterns) as T;
  if (Array.isArray(value)) return value.map((v) => maskDeep(v, patterns)) as T;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskDeep(v, patterns)])) as T;
  }
  return value;
}
