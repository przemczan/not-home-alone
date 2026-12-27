import { parseSearchWith, stringifySearchWith } from "@tanstack/react-router";

/**
 * Reads a search value as JSON only when writing it again gives the same text, so a long number, an
 * `1e5` or spaced-out JSON stays the text it is and nothing another app put in a link is lost.
 */
function readExactJson(text: string): unknown {
  const value: unknown = JSON.parse(text);
  if (JSON.stringify(value) !== text)
    throw new SyntaxError("Not the same text when written again.");
  return value;
}

/** How the router reads and writes a page's search. */
export const exactSearch = {
  parseSearch: parseSearchWith(readExactJson),
  stringifySearch: stringifySearchWith(JSON.stringify, readExactJson),
};

/**
 * The values of `keys` as the text the link has, for a page another app opens: the router reads
 * what looks like JSON as JSON. A value given more than once counts as missing.
 */
export function searchText<Key extends string>(
  search: Record<string, unknown>,
  keys: readonly Key[],
): Partial<Record<Key, string>> {
  const texts: Partial<Record<Key, string>> = {};
  for (const key of keys) {
    const value = search[key];
    if (value === undefined || Array.isArray(value)) continue;
    texts[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return texts;
}
