import {
  CATEGORY_KEYS as CONTRACT_CATEGORY_KEYS,
  DEFAULT_CATEGORY as CONTRACT_DEFAULT_CATEGORY,
  ITEM_NOTE_MAX_LENGTH as CONTRACT_NOTE_MAX_LENGTH,
  QUANTITY_MAX as CONTRACT_QUANTITY_MAX,
  UNIT_KEYS as CONTRACT_UNIT_KEYS,
} from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { InvalidItemField } from "./errors.ts";
import {
  CATEGORY_KEYS,
  DEFAULT_CATEGORY,
  ITEM_NOTE_MAX_LENGTH,
  normalizeCategory,
  normalizeNote,
  normalizeQuantity,
  normalizeUnit,
  QUANTITY_MAX,
  quantityFromThousandths,
  quantityToThousandths,
  UNIT_KEYS,
} from "./item-fields.ts";

describe("the item field rules", () => {
  it("agree with the contracts", () => {
    expect(CATEGORY_KEYS).toEqual(CONTRACT_CATEGORY_KEYS);
    expect(UNIT_KEYS).toEqual(CONTRACT_UNIT_KEYS);
    expect(DEFAULT_CATEGORY).toBe(CONTRACT_DEFAULT_CATEGORY);
    expect(QUANTITY_MAX).toBe(CONTRACT_QUANTITY_MAX);
    expect(ITEM_NOTE_MAX_LENGTH).toBe(CONTRACT_NOTE_MAX_LENGTH);
  });
});

describe("a quantity", () => {
  it("is positive, at most 9999, with at most 3 decimal places", () => {
    expect(normalizeQuantity(1)).toBe(1);
    expect(normalizeQuantity(0.001)).toBe(0.001);
    expect(normalizeQuantity(9999)).toBe(9999);
    expect(normalizeQuantity(1.125)).toBe(1.125);
    for (const bad of [0, -1, 9999.001, 1.0005, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => normalizeQuantity(bad), String(bad)).toThrow(InvalidItemField);
    }
  });

  it("round-trips exactly through thousandths, 0.5 and 0.1 included", () => {
    expect(quantityToThousandths(0.5)).toBe(500);
    expect(quantityFromThousandths(quantityToThousandths(0.5))).toBe(0.5);
    expect(quantityToThousandths(normalizeQuantity(0.1))).toBe(100);
    expect(quantityFromThousandths(100)).toBe(0.1);
    expect(quantityFromThousandths(quantityToThousandths(1234.567))).toBe(1234.567);
  });
});

describe("a unit", () => {
  it("is a known key, or null for none", () => {
    expect(normalizeUnit("kg")).toBe("kg");
    expect(normalizeUnit(null)).toBeNull();
    expect(() => normalizeUnit("kilo")).toThrow(InvalidItemField);
  });
});

describe("a category", () => {
  it("is a known key", () => {
    expect(normalizeCategory("frozen")).toBe("frozen");
    expect(() => normalizeCategory("toys")).toThrow(InvalidItemField);
  });
});

describe("a note", () => {
  it("is trimmed, at most 500 characters, and empty is none", () => {
    expect(normalizeNote("  ripe ")).toBe("ripe");
    expect(normalizeNote(` ${"n".repeat(500)} `)).toBe("n".repeat(500));
    expect(normalizeNote("   ")).toBeNull();
    expect(normalizeNote(null)).toBeNull();
    expect(() => normalizeNote("n".repeat(501))).toThrow(InvalidItemField);
  });
});
