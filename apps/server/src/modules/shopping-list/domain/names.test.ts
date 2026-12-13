import { describe, expect, it } from "vitest";
import { InvalidName } from "./errors.ts";
import { historyKey, normalizeItemName, normalizeListName, quickAddNames } from "./names.ts";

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

/** Quick add entries of these names alone. */
const named = (...names: string[]) => names.map((name) => ({ name }));

describe("quick add names", () => {
  it("are trimmed, with empty ones and repeats (whatever the case) dropped, in the order given", () => {
    expect(
      quickAddNames(named(" milk", "", "Bread ", "MILK", "  ", "bread", "eggs", "Milk ")),
    ).toEqual(named("milk", "Bread", "eggs"));
  });

  it("keep the rest of each entry, a repeated name's dropped with it", () => {
    expect(
      quickAddNames([
        { name: " milk ", id: "first" },
        { name: "Milk", id: "second" },
      ]),
    ).toEqual([{ name: "milk", id: "first" }]);
  });

  it("refuse a batch with no name left, or a name too long", () => {
    expect(() => quickAddNames(named("", "  "))).toThrow(InvalidName);
    expect(() => quickAddNames(named("milk", "b".repeat(121)))).toThrow(InvalidName);
  });
});

describe("the history key", () => {
  it("matches names trimmed, whatever the case, Polish letters included", () => {
    expect(historyKey("Milk")).toBe(historyKey("milk "));
    expect(historyKey("Ćma")).toBe(historyKey("ćma"));
    expect(historyKey(" ŻÓŁTY SER")).toBe("żółty ser");
  });

  it("matches a letter composed or decomposed as one", () => {
    expect(historyKey("C\u0301ma")).toBe(historyKey("\u0106ma"));
  });
});
