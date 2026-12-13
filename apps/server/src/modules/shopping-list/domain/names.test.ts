import { describe, expect, it } from "vitest";
import { InvalidName } from "./errors.ts";
import { normalizeItemName, normalizeListName, quickAddNames } from "./names.ts";

describe("list names", () => {
  it("are trimmed", () => {
    expect(normalizeListName("  Weekly shop \n")).toBe("Weekly shop");
  });

  it("have 1–80 characters once trimmed", () => {
    expect(normalizeListName("a")).toBe("a");
    expect(normalizeListName("a".repeat(80))).toBe("a".repeat(80));
    expect(() => normalizeListName("a".repeat(81))).toThrow(InvalidName);
    expect(() => normalizeListName("")).toThrow(InvalidName);
    expect(() => normalizeListName("   ")).toThrow(InvalidName);
  });
});

describe("item names", () => {
  it("are trimmed", () => {
    expect(normalizeItemName("\tmilk ")).toBe("milk");
  });

  it("have 1–120 characters once trimmed", () => {
    expect(normalizeItemName(` ${"b".repeat(120)} `)).toBe("b".repeat(120));
    expect(() => normalizeItemName("b".repeat(121))).toThrow(InvalidName);
    expect(() => normalizeItemName(" ")).toThrow(InvalidName);
  });
});

describe("quick add names", () => {
  it("are trimmed, with empty ones and repeats (whatever the case) dropped, in the order given", () => {
    expect(quickAddNames([" milk", "", "Bread ", "MILK", "  ", "bread", "eggs", "Milk "])).toEqual([
      "milk",
      "Bread",
      "eggs",
    ]);
  });

  it("refuse a batch with no name left, or a name too long", () => {
    expect(() => quickAddNames(["", "  "])).toThrow(InvalidName);
    expect(() => quickAddNames(["milk", "b".repeat(121)])).toThrow(InvalidName);
  });
});
