import type { ClaimCheckResult, ClaimFlag, ClaimKind } from "./types.js";

// The claim check (requirement 4). Pure code, no model. It finds numbers, URLs and product
// names in a story draft and flags each one that is not found in the approved record or in
// the repo sources. It errs on the side of flagging: a false flag costs one click, a missed
// invented claim is the worse failure.

/** Repo source text. A plain string, or a `{ name, text }` document from the sources module. */
export type ClaimSource = string | { text: string };

export interface ClaimCheckOptions {
  /** Extra names the app itself introduces, for example schema titles. Case does not matter. */
  allow?: readonly string[];
}

const APP_NAMES = ["Devpost", "Kiroween", "Kiro"];

/** Short common acronyms that are not product names. */
const COMMON_ACRONYMS = new Set(["ai", "api", "ui", "ux", "url", "cli", "json", "html", "css", "id", "ok", "faq"]);

const NUMBER_WORDS: Record<string, string> = {
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  eleven: "11",
  twelve: "12",
  hundred: "100",
  thousand: "1000",
  million: "1000000",
};
// "one" is left out on purpose: it is mostly a pronoun or an article ("one of", "no one").

/** Common English words that start sentences. A sentence-first word outside this list is checked. */
const STOPWORDS = new Set(
  (
    "a about after all also an and any are as at be because been before but by can could did do does each " +
    "every first for from had has have he her here his how i if in into is it its just like make many may " +
    "more most my no not now of on one only or other our out over she so some such than that the their " +
    "them then there these they this those to too under up us use used using very was we were what when " +
    "where which while who why will with would you your next last once still both either even ever " +
    "instead during since until through between among without within again along already always never " +
    "often together today yesterday tomorrow people everyone anyone someone something everything nothing " +
    "built made wrote write writing see read try get let take give find show watch visit view open start " +
    "join learn explore check add set run create help love need want think know feel believe hope plan " +
    "allow turn keep put send ask tell note meet come go going"
  ).split(/\s+/),
);

const URL_SCHEME = /https?:\/\/[^\s<>"'`\])}]+/gi;
const URL_BARE =
  /(?<![A-Za-z0-9@.-])(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+(?:com|org|net|io|dev|app|ai|co|me|ly|gg|xyz|tech|so|sh|info|page|site|online|cloud|edu|gov)\b(?:\/[^\s<>"'`\])}]*)?/gi;
const NUMBER = /\d+(?:[.,]\d+)*/g;
const WORD = /[A-Za-z][A-Za-z0-9]*(?:['\u2019-][A-Za-z0-9]+)*/g;

const TRAILING_PUNCT = /[.,;:!?'"\u2019]+$/;

/** Lower case, drop the scheme and `www.`, drop trailing punctuation and slashes. */
export function normalizeUrl(raw: string): string {
  let u = raw.trim().toLowerCase().replace(TRAILING_PUNCT, "");
  u = u.replace(/^https?:\/\//, "").replace(/^www\./, "");
  u = u.replace(/\/+$/, "");
  return u;
}

/** Digits without thousands commas, leading zeros or trailing decimal zeros: "1,000" is "1000". */
export function normalizeNumber(raw: string): string {
  let n = raw.replace(/,/g, "");
  if (n.includes(".")) n = n.replace(/0+$/, "").replace(/\.$/, "");
  n = n.replace(/^0+(?=\d)/, "");
  return n;
}

const normalizeWords = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Every string and number inside a value, at any depth. Keys are not values and are skipped. */
function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (typeof value === "number" && Number.isFinite(value)) out.push(String(value));
  else if (Array.isArray(value)) for (const v of value) collectStrings(v, out);
  else if (typeof value === "object" && value !== null) {
    for (const v of Object.values(value)) collectStrings(v, out);
  }
  return out;
}

interface Vocabulary {
  numbers: Set<string>;
  urls: Set<string>;
  words: Set<string>;
  /** Normalized text with single spaces, padded, for phrase lookups. */
  haystack: string;
}

function buildVocabulary(texts: readonly string[], allow: readonly string[]): Vocabulary {
  const numbers = new Set<string>();
  const urls = new Set<string>();
  const parts: string[] = [];
  for (const text of [...texts, ...allow, ...APP_NAMES]) {
    for (const m of text.matchAll(URL_SCHEME)) urls.add(normalizeUrl(m[0]));
    for (const m of text.matchAll(URL_BARE)) urls.add(normalizeUrl(m[0]));
    for (const m of text.matchAll(NUMBER)) numbers.add(normalizeNumber(m[0]));
    for (const m of text.matchAll(WORD)) {
      const digits = NUMBER_WORDS[m[0].toLowerCase()];
      if (digits) numbers.add(digits);
    }
    parts.push(normalizeWords(text));
  }
  const haystack = ` ${parts.join(" ")} `.replace(/\s+/g, " ");
  const words = new Set(haystack.split(" ").filter(Boolean));
  return { numbers, urls, words, haystack };
}

/** Replace each matched span with spaces of the same length, so offsets stay valid. */
function mask(text: string, spans: readonly [number, number][]): string {
  let out = text;
  for (const [start, end] of spans) out = out.slice(0, start) + " ".repeat(end - start) + out.slice(end);
  return out;
}

/** True when the token begins a sentence, a line, or a list item. */
function startsSentence(text: string, index: number): boolean {
  for (let i = index - 1; i >= 0; i--) {
    const ch = text.charAt(i);
    if (ch === "\n" || ch === "." || ch === "!" || ch === "?") return true;
    if (/[\s#*_>\-"'`(\[\u201c\u2018]/.test(ch)) continue;
    return false;
  }
  return true;
}

const isCapitalized = (w: string): boolean => /^[A-Z]/.test(w);
const hasInnerCapital = (w: string): boolean => /[a-z][A-Z]/.test(w);
const isAcronym = (w: string): boolean => w.length >= 2 && /^[A-Z][A-Z0-9]*$/.test(w) && /[A-Z]{2}/.test(w);

interface NameCandidate {
  text: string;
  index: number;
}

interface RunToken {
  index: number;
  end: number;
}

/** Name candidates: capitalized runs, inner-capital words and acronyms, minus plain sentence starts. */
function findNames(text: string): NameCandidate[] {
  const tokens = [...text.matchAll(WORD)].map((m) => ({ word: m[0], index: m.index ?? 0 }));
  const found: NameCandidate[] = [];
  let run: RunToken[] = [];

  const flush = (): void => {
    const first = run[0];
    const last = run[run.length - 1];
    if (first && last) found.push({ text: text.slice(first.index, last.end), index: first.index });
    run = [];
  };

  for (const tok of tokens) {
    const last = run[run.length - 1];
    const adjacent = last !== undefined && /^[ \t]+$/.test(text.slice(last.end, tok.index));
    if (!adjacent) flush();

    if (hasInnerCapital(tok.word) || isAcronym(tok.word)) {
      flush();
      found.push({ text: tok.word, index: tok.index });
      continue;
    }
    if (!isCapitalized(tok.word)) {
      flush();
      continue;
    }
    // A capitalized word that opens a sentence is a name only when it is not a common word.
    if (startsSentence(text, tok.index) && STOPWORDS.has(tok.word.toLowerCase())) {
      flush();
      continue;
    }
    run.push({ index: tok.index, end: tok.index + tok.word.length });
  }
  flush();
  return found;
}

function nameSupported(name: string, vocab: Vocabulary): boolean {
  const phrase = normalizeWords(name);
  if (phrase === "") return true;
  if (COMMON_ACRONYMS.has(phrase)) return true;
  if (vocab.haystack.includes(` ${phrase} `)) return true;
  return phrase.split(" ").every((w) => vocab.words.has(w));
}

/**
 * Flags numbers, URLs and product names in `draft` that appear neither in the approved
 * `record` (any string or number value, at any depth) nor in the repo `sources`.
 * Numbers and URLs are normalized before they are compared. Each distinct claim is flagged
 * once, at its first position, and flags are ordered by position.
 */
export function checkClaims(
  draft: string,
  record: unknown,
  sources: readonly ClaimSource[] = [],
  options: ClaimCheckOptions = {},
): ClaimCheckResult {
  const texts = [...collectStrings(record), ...sources.map((s) => (typeof s === "string" ? s : s.text))];
  const vocab = buildVocabulary(texts, options.allow ?? []);

  const flags: ClaimFlag[] = [];
  const seen = new Set<string>();
  const add = (kind: ClaimKind, text: string, location: number, key: string): void => {
    const id = `${kind}:${key}`;
    if (seen.has(id)) return;
    seen.add(id);
    flags.push({ kind, text, location });
  };

  // URLs first, then hide them so their digits and words are not checked a second time.
  const spans: [number, number][] = [];
  for (const re of [URL_SCHEME, URL_BARE]) {
    for (const m of draft.matchAll(re)) {
      const index = m.index ?? 0;
      const trimmed = m[0].replace(TRAILING_PUNCT, "");
      if (spans.some(([s, e]) => index >= s && index < e)) continue;
      spans.push([index, index + m[0].length]);
      const norm = normalizeUrl(trimmed);
      if (!vocab.urls.has(norm)) add("url", trimmed, index, norm);
    }
  }
  const body = mask(draft, spans);

  for (const m of body.matchAll(NUMBER)) {
    const norm = normalizeNumber(m[0]);
    if (!vocab.numbers.has(norm)) add("number", m[0], m.index ?? 0, norm);
  }
  for (const m of body.matchAll(WORD)) {
    const digits = NUMBER_WORDS[m[0].toLowerCase()];
    if (digits && !vocab.numbers.has(digits)) add("number", m[0], m.index ?? 0, digits);
  }

  for (const name of findNames(body)) {
    if (!nameSupported(name.text, vocab)) add("product-name", name.text, name.index, normalizeWords(name.text));
  }

  flags.sort((a, b) => a.location - b.location);
  return { ok: flags.length === 0, flags };
}
