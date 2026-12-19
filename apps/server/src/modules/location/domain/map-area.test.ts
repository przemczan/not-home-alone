import { describe, expect, it } from "vitest";
import { countryBoxes } from "./country-boxes.ts";
import { InvalidMapArea } from "./errors.ts";
import { mapAreaKey, tileBoxesOf, type MapArea } from "./map-area.ts";

const WORLD = {
  west: -180,
  south: -85.05112878,
  east: 180,
  north: 85.05112878,
  minZoom: 0,
  maxZoom: 8,
};

describe("the boxes of a map area", () => {
  it("takes a box at zooms 0–15 in full detail and 0–12 at zoom 12", () => {
    const box = { kind: "box", west: 20.85, south: 52.09, east: 21.27, north: 52.37 } as const;

    expect(tileBoxesOf({ region: { ...box, detail: "full" }, world: false })).toEqual([
      { west: 20.85, south: 52.09, east: 21.27, north: 52.37, minZoom: 0, maxZoom: 15 },
    ]);
    expect(tileBoxesOf({ region: { ...box, detail: "zoom-12" }, world: false })).toEqual([
      { west: 20.85, south: 52.09, east: 21.27, north: 52.37, minZoom: 0, maxZoom: 12 },
    ]);
  });

  it("splits a box across the antimeridian in two at it", () => {
    const area: MapArea = {
      region: { kind: "box", west: 177, south: -19, east: -179, north: -16, detail: "full" },
      world: false,
    };

    expect(tileBoxesOf(area)).toEqual([
      { west: 177, south: -19, east: 180, north: -16, minZoom: 0, maxZoom: 15 },
      { west: -180, south: -19, east: -179, north: -16, minZoom: 0, maxZoom: 15 },
    ]);
  });

  it("takes each of a country's boxes", () => {
    const boxes = tileBoxesOf({
      region: { kind: "country", code: "AG", detail: "zoom-12" },
      world: false,
    });

    expect(boxes).toEqual(
      (countryBoxes["AG"] ?? []).map((box) => ({ ...box, minZoom: 0, maxZoom: 12 })),
    );
    expect(boxes).toHaveLength(2);
  });

  it("adds the world at zooms 0–8, alone or after the region", () => {
    expect(tileBoxesOf({ region: null, world: true })).toEqual([WORLD]);
    const boxes = tileBoxesOf({
      region: { kind: "country", code: "PL", detail: "full" },
      world: true,
    });
    expect(boxes.at(-1)).toEqual(WORLD);
    expect(boxes.slice(0, -1).every((box) => box.maxZoom === 15)).toBe(true);
  });

  it("refuses a country it has no boxes for, and an area of nothing", () => {
    expect(() =>
      tileBoxesOf({ region: { kind: "country", code: "XX", detail: "full" }, world: false }),
    ).toThrow(new InvalidMapArea("There is no country with the code XX."));
    expect(() => tileBoxesOf({ region: null, world: false })).toThrow(InvalidMapArea);
  });
});

describe("the key of a map area", () => {
  it("is the same whatever order the fields came in, and differs with any of them", () => {
    const area: MapArea = {
      region: { kind: "box", west: 1, south: 2, east: 3, north: 4, detail: "full" },
      world: true,
    };
    // The same area, its fields in another order.
    const reordered: MapArea = {
      world: true,
      region: { detail: "full", north: 4, east: 3, south: 2, west: 1, kind: "box" },
    };

    expect(mapAreaKey(reordered)).toBe(mapAreaKey(area));
    expect(mapAreaKey({ ...area, world: false })).not.toBe(mapAreaKey(area));
    expect(
      mapAreaKey({ region: { kind: "country", code: "PL", detail: "full" }, world: true }),
    ).not.toBe(
      mapAreaKey({ region: { kind: "country", code: "PL", detail: "zoom-12" }, world: true }),
    );
  });
});
