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

/**
 * The look-alike table for the skeleton pass: letters no fold maps to ASCII, because they are not compatibility forms
 * of a Latin letter. Kept small on purpose (the rest of Unicode's confusables are left to mixesScripts and the
 * arbiter's own check). Everything here maps to a lower-case ASCII letter, A-Z by position:
 *  - negative-squared (U+1F170-1F189), negative-circled (U+1F150-1F169) and parenthesised (U+1F110-1F129, U+249C-24B5)
 *    letters, and the regional indicators (U+1F1E6-1F1FF), which NFKC leaves alone or turns into "(a)";
 *  - the small capitals and IPA letters in SMALL_CAPS (every letter but x, which already is one), plus the script g
 *    (U+0261), the open a (U+0251) and the dotless i (U+0131).
 * It is applied to the raw text, before the fold, in a second pass: the first pass is the plain fold, untouched, so the
 * skeleton can only add hits (a Turkish ı reads as i here and nowhere else).
 */
const SMALL_CAPS = "\u1D00\u0299\u1D04\u1D05\u1D07\uA730\u0262\u029C\u026A\u1D0A\u1D0B\u029F\u1D0D\u0274\u1D0F\u1D18\uA7AF\u0280\uA731\u1D1B\u1D1C\u1D20\u1D21\u028F\u1D22";
const SMALL_CAPS_ASCII = "abcdefghijklmnopqrstuvwyz";
const LETTER_RANGES: readonly (readonly [number, number])[] = [
  [0x1f170, 0x1f189],
  [0x1f150, 0x1f169],
  [0x1f110, 0x1f129],
  [0x249c, 0x24b5],
  [0x1f1e6, 0x1f1ff],
];
const LOOKALIKE_SINGLES: Readonly<Record<string, string>> = { "\u0131": "i", "\u0261": "g", "\u0251": "a" };
/** Narrow spaces (six-per-em, thin, hair, narrow no-break) between two letters or digits: a gap too small to see. */
const THIN_SPACE_IN_WORD = /(?<=[\p{L}\p{N}])[\u2006\u2009\u200A\u202F](?=[\p{L}\p{N}])/gu;

function lookalike(ch: string): string {
  const cp = ch.codePointAt(0)!;
  for (const [lo, hi] of LETTER_RANGES) if (cp >= lo && cp <= hi) return String.fromCharCode(97 + ((cp - lo) % 26));
  const i = SMALL_CAPS.indexOf(ch);
  return i >= 0 ? SMALL_CAPS_ASCII.charAt(i) : (LOOKALIKE_SINGLES[ch] ?? ch);
}

/** The text as the second pass reads it: look-alike letters mapped to ASCII (the table above), a hair-thin space inside
 *  a word dropped, then the ordinary fold. */
export function skeletonForMatch(text: string): string {
  return foldForMatch(Array.from(text.replace(THIN_SPACE_IN_WORD, ""), lookalike).join(""));
}

/** The matched text of every pattern that hits `text`, in list order. A pattern hits if it matches the folded text or
 *  the skeleton (skeletonForMatch); the first match is reported, in its folded form. */
export function bannedHits(text: string, patterns: readonly RegExp[]): string[] {
  const folded = foldForMatch(text);
  const skeleton = skeletonForMatch(text);
  const hits: string[] = [];
  for (const rx of patterns) {
    const m = rx.exec(folded) ?? rx.exec(skeleton);
    if (m) hits.push(m[0]);
  }
  return hits;
}

/**
 * The text as the script check reads it: a canonical fold only (NFD, marks and ignorable/format characters gone, NFC).
 * Not the compatibility fold, which turns the micro sign (U+00B5, Common) into a Greek mu and would refuse "5µm".
 */
function canonicalFold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\p{M}\p{Default_Ignorable_Code_Point}\p{Cf}]/gu, "")
    .normalize("NFC");
}

/**
 * True when a word mixes Latin letters with Cyrillic or Greek ones: a homoglyph spelling (a Cyrillic "о" inside a Latin
 * word) that no ASCII pattern sees and no fold can undo. Read on the canonical fold, so a joiner cannot split the word.
 */
export function mixesScripts(text: string): boolean {
  for (const word of canonicalFold(text).match(/\p{L}+/gu) ?? []) {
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
