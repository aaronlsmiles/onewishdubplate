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

/**
 * The text as the banned list reads it, so a word can't slip past by its spelling. NFKD splits precomposed letters
 * and maps compatibility forms (fullwidth letters, ligatures) to plain ones; then every combining mark (\p{M}), every
 * default-ignorable code point (joiners, the BOM, the soft hyphen, variation selectors, tag characters, the Hangul
 * fillers) and every format character (\p{Cf}) goes; then NFKC and lower case. The patterns stay as compiled (ASCII):
 * it is the text that is folded. Spaced-out letters still pass, which is accepted: the arbiter's answer is checked too.
 */
export function foldForMatch(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Default_Ignorable_Code_Point}\p{Cf}]/gu, "")
    .normalize("NFKC")
    .toLowerCase();
}

/** The matched text of every pattern that hits `text`, in list order. The match runs on foldForMatch(text), so a hit
 *  is in its folded form. */
export function bannedHits(text: string, patterns: readonly RegExp[]): string[] {
  const folded = foldForMatch(text);
  const hits: string[] = [];
  for (const rx of patterns) {
    const m = rx.exec(folded);
    if (m) hits.push(m[0]);
  }
  return hits;
}

/**
 * True when a word mixes Latin letters with Cyrillic or Greek ones: a homoglyph spelling (a Cyrillic "о" inside a Latin
 * word) that no ASCII pattern sees and no fold can undo. Read on the folded text, so a joiner cannot split the word.
 */
export function mixesScripts(text: string): boolean {
  for (const word of foldForMatch(text).match(/\p{L}+/gu) ?? []) {
    if (/\p{Script=Latin}/u.test(word) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word)) return true;
  }
  return false;
}

export const WITHHELD = "[withheld]";

/** Every hit of every pattern replaced by [withheld]. Empty matches are left alone. A text that still hits once folded
 *  (a hit spelled past the patterns, whose place in the raw text can't be pointed to) is withheld whole. */
export function maskBanned(text: string, patterns: readonly RegExp[]): string {
  let out = text;
  for (const rx of patterns) {
    const all = new RegExp(rx.source, rx.flags.includes("g") ? rx.flags : `${rx.flags}g`);
    out = out.replace(all, (m) => (m === "" ? m : WITHHELD));
  }
  return bannedHits(out, patterns).some((h) => h !== "") ? WITHHELD : out;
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
