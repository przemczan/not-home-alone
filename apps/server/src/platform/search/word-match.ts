/**
 * How every search on the server compares what a member types with a text: without case, accents or
 * punctuation, each word typed the start of a word of the text, so "gar" finds "Garage" and
 * "lodz" finds "Łódź". Location's domain keeps the same rule of its own for addresses, as a domain
 * imports no platform code (docs/architecture/decisions/0004-module-layers.md).
 */

/** A mention's token in a text a member wrote; its id is no word anyone sees. */
const MENTION_TOKEN = /<@[0-9a-f-]{36}>/giu;

/**
 * The text as it is compared: lower case, without accents, with `ł` as `l` (NFD doesn't take it
 * apart), every run of other characters one space. So "Puławska" and "pulawska" read the same.
 */
export function normalisedName(text: string): string {
  return text
    .toLocaleLowerCase("und")
    .replaceAll("ł", "l")
    .replaceAll("ø", "o")
    .replaceAll("đ", "d")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** The words of a normalised text or query. */
export function wordsOf(normalised: string): readonly string[] {
  return normalised === "" ? [] : normalised.split(" ");
}

/**
 * Whether the normalised text matches the words typed: each word is the start of a word of the
 * text, so "pulawska 1" finds "Puławska 12" and "Puławska 1a" but not "Puławska 21". No words
 * match nothing.
 */
export function nameMatches(normalised: string, queryWords: readonly string[]): boolean {
  if (queryWords.length === 0) return false;
  const words = wordsOf(normalised);
  return queryWords.every((query) => words.some((word) => word.startsWith(query)));
}

/** Whether a text a member wrote matches the words typed, the mentions in it left out. */
export function textMatches(text: string, queryWords: readonly string[]): boolean {
  if (text === "" || queryWords.length === 0) return false;
  return nameMatches(normalisedName(text.replaceAll(MENTION_TOKEN, " ")), queryWords);
}
