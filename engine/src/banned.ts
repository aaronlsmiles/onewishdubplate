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

/** Compile the list. A bad line throws BannedListError naming the line number, never its text. */
export function compileBanned(text: string): RegExp[] {
  const out: RegExp[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) return;
    try {
      out.push(new RegExp(line, "i"));
    } catch {
      throw new BannedListError(`OWD_BANNED_FILE line ${i + 1} is not a valid regular expression.`);
    }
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
