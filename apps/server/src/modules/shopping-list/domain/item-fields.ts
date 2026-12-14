import { InvalidItemField } from "./errors.ts";

/**
 * docs/shopping-list/spec.md, Items, and decisions/0002-item-fields.md. The contracts hold the same
 * keys and numbers for the API's validation; the domain keeps its own, as it imports nothing from
 * the contracts (a test checks the two agree).
 */
export const CATEGORY_KEYS = [
  "produce",
  "dairy",
  "meat-seafood",
  "bakery",
  "frozen",
  "pantry",
  "beverages",
  "snacks",
  "household",
  "personal-care",
  "other",
] as const;

export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export const UNIT_KEYS = [
  "pieces",
  "pack",
  "bag",
  "can",
  "bottle",
  "jar",
  "g",
  "dag",
  "kg",
  "ml",
  "l",
] as const;

export type UnitKey = (typeof UNIT_KEYS)[number];

export const DEFAULT_QUANTITY = 1;
export const DEFAULT_CATEGORY: CategoryKey = "other";
export const QUANTITY_MAX = 9999;
export const ITEM_NOTE_MAX_LENGTH = 500;

/** A quantity has at most 3 decimal places, so it is held exactly as thousandths. */
const THOUSANDTHS = 1000;

/** A quantity as stored: positive, at most 9999, with at most 3 decimal places. */
export function normalizeQuantity(input: number): number {
  if (!Number.isFinite(input) || input <= 0 || input > QUANTITY_MAX) {
    throw new InvalidItemField(`A quantity is above 0 and at most ${String(QUANTITY_MAX)}.`);
  }
  const thousandths = Math.round(input * THOUSANDTHS);
  // A float like 0.1 * 1000 lands a hair off the integer; more places than 3 land far off it.
  if (Math.abs(input * THOUSANDTHS - thousandths) > 1e-6) {
    throw new InvalidItemField("A quantity has at most 3 decimal places.");
  }
  return thousandths / THOUSANDTHS;
}

/** A quantity in thousandths, as the database holds it; exact for any normalised quantity. */
export function quantityToThousandths(quantity: number): number {
  return Math.round(quantity * THOUSANDTHS);
}

/** A quantity from its thousandths. */
export function quantityFromThousandths(thousandths: number): number {
  return thousandths / THOUSANDTHS;
}

/** A unit as stored: one of the known keys, or null for none. */
export function normalizeUnit(input: string | null): UnitKey | null {
  if (input === null) return null;
  if (!isUnitKey(input)) throw new InvalidItemField(`"${input}" is not a known unit.`);
  return input;
}

/** A category as stored: one of the known keys. */
export function normalizeCategory(input: string): CategoryKey {
  if (!isCategoryKey(input)) throw new InvalidItemField(`"${input}" is not a known category.`);
  return input;
}

/** A note as stored: trimmed, at most 500 characters; an empty or null note is none. */
export function normalizeNote(input: string | null): string | null {
  if (input === null) return null;
  const note = input.trim();
  if (note.length > ITEM_NOTE_MAX_LENGTH) {
    throw new InvalidItemField(`A note has at most ${String(ITEM_NOTE_MAX_LENGTH)} characters.`);
  }
  return note === "" ? null : note;
}

export function isCategoryKey(input: string): input is CategoryKey {
  return (CATEGORY_KEYS as readonly string[]).includes(input);
}

export function isUnitKey(input: string): input is UnitKey {
  return (UNIT_KEYS as readonly string[]).includes(input);
}
