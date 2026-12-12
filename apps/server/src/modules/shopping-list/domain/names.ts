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
