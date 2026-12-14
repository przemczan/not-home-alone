import { describe, expect, it } from "vitest";
import { completed, DEFAULT_CATEGORY_ORDER, reordered } from "./category-order.ts";
import { InvalidCategoryOrder } from "./errors.ts";
import { CATEGORY_KEYS } from "./item-fields.ts";

describe("the category order", () => {
  it("is the categories' own order by default", () => {
    expect(DEFAULT_CATEGORY_ORDER).toEqual(CATEGORY_KEYS);
    expect(completed(undefined)).toEqual([...CATEGORY_KEYS]);
  });

  it("takes known keys, each at most once, and may lack some", () => {
    expect(reordered(["other", "produce"])).toEqual(["other", "produce"]);
    expect(reordered([])).toEqual([]);
    expect(() => reordered(["produce", "toys"])).toThrow(InvalidCategoryOrder);
    expect(() => reordered(["produce", "dairy", "produce"])).toThrow(InvalidCategoryOrder);
  });

  it("is read with the keys it lacks at the end, in the default order", () => {
    expect(completed(["other", "frozen"])).toEqual([
      "other",
      "frozen",
      ...CATEGORY_KEYS.filter((key) => key !== "other" && key !== "frozen"),
    ]);
  });

  it("skips a stored key no longer known, or stored twice", () => {
    expect(completed(["gone", "dairy", "dairy"])).toEqual([
      "dairy",
      ...CATEGORY_KEYS.filter((key) => key !== "dairy"),
    ]);
  });
});
