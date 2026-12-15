import { describe, expect, it } from "vitest";
import { separatesDanger, withDangerApart } from "./danger-apart.ts";

describe("setting destructive actions apart", () => {
  it("puts one separator above the first of a run of destructive items", () => {
    const items = [
      { label: "Rename" },
      { label: "Leave", danger: true },
      { label: "Delete", danger: true },
    ];

    expect(withDangerApart(items)).toEqual([
      { label: "Rename" },
      { divider: true },
      { label: "Leave", danger: true },
      { label: "Delete", danger: true },
    ]);
  });

  it("puts none above a destructive item that comes first", () => {
    const items = [{ label: "Delete", danger: true }];

    expect(separatesDanger(items, 0)).toBe(false);
    expect(withDangerApart(items)).toEqual(items);
  });

  it("puts none in a menu with nothing destructive", () => {
    const items = [{ label: "Reply" }, { label: "Pin" }];

    expect(withDangerApart(items)).toEqual(items);
  });
});
