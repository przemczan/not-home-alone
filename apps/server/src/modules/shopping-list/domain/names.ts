import { InvalidName } from "./errors.ts";

/**
 * docs/shopping-list/spec.md, Lists and Items. The contracts hold the same numbers for the API's
 * validation; the domain keeps its own, as it imports nothing from the contracts.
 */
export const LIST_NAME_MAX_LENGTH = 80;
export const ITEM_NAME_MAX_LENGTH = 120;

/** A list's name as stored: trimmed, 1–80 characters. Two lists may share a name. */
export function normalizeListName(input: string): string {
  return normalizeName(input, LIST_NAME_MAX_LENGTH, "A list name");
}

/** An item's name as stored: trimmed, 1–120 characters. Two items may share a name. */
export function normalizeItemName(input: string): string {
  return normalizeName(input, ITEM_NAME_MAX_LENGTH, "An item name");
}

function normalizeName(input: string, maxLength: number, what: string): string {
  const name = input.trim();
  if (name.length === 0 || name.length > maxLength) {
    throw new InvalidName(`${what} has 1–${String(maxLength)} characters.`);
  }
  return name;
}

/**
 * The key two names match by, in the history, the favourites and a quick add: trimmed, in Unicode
 * NFC and lower case, so "Milk" and "milk " are one name. Computed here rather than in SQL, whose
 * LOWER folds ASCII letters alone.
 */
export function historyKey(name: string): string {
  return name.trim().normalize("NFC").toLowerCase();
}

/**
 * The entries a quick add adds, in the order given, each with its name trimmed: the empty ones
 * dropped, and a name given again (trimmed, whatever the case) dropped after its first, whatever
 * else its entry holds. Each kept name is checked against the name rules; no name left is refused
 * too.
 */
export function quickAddNames<Entry extends { readonly name: string }>(
  inputs: readonly Entry[],
): Entry[] {
  const seen = new Set<string>();
  const entries: Entry[] = [];
  for (const input of inputs) {
    const name = input.name.trim();
    if (name === "") continue;
    const key = historyKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({ ...input, name: normalizeItemName(name) });
  }
  if (entries.length === 0) throw new InvalidName("Give at least one name that isn't empty.");
  return entries;
}
