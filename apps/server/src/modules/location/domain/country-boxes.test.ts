import { describe, expect, it } from "vitest";
import { countryBoxes } from "./country-boxes.ts";

const MAX_LATITUDE = 85.05112878;

describe("countryBoxes", () => {
  it("keeps every box well formed, inside the map and on one side of the antimeridian", () => {
    expect(Object.keys(countryBoxes).length).toBeGreaterThan(200);
    for (const [code, boxes] of Object.entries(countryBoxes)) {
      expect(code).toMatch(/^[A-Z]{2}$/);
      expect(boxes.length).toBeGreaterThan(0);
      for (const b of boxes) {
        expect(b.west, code).toBeLessThan(b.east);
        expect(b.south, code).toBeLessThan(b.north);
        expect(b.west, code).toBeGreaterThanOrEqual(-180);
        expect(b.east, code).toBeLessThanOrEqual(180);
        expect(b.south, code).toBeGreaterThanOrEqual(-MAX_LATITUDE);
        expect(b.north, code).toBeLessThanOrEqual(MAX_LATITUDE);
      }
    }
  });

  it("gives Poland one box", () => {
    const boxes = countryBoxes["PL"]!;
    expect(boxes).toHaveLength(1);
    const b = boxes[0]!;
    expect(b.west).toBeCloseTo(14.12, 1);
    expect(b.east).toBeCloseTo(24.15, 1);
    expect(b.south).toBeCloseTo(49.0, 1);
    expect(b.north).toBeCloseTo(54.84, 1);
  });

  it("leaves French Guiana and Svalbard out of France and Norway", () => {
    for (const b of countryBoxes["FR"]!) expect(b.south).toBeGreaterThan(40);
    for (const b of countryBoxes["NO"]!) expect(b.north).toBeLessThan(75);
    expect(countryBoxes["GF"]).toBeDefined();
    expect(countryBoxes["SJ"]).toBeDefined();
  });

  it("splits the countries that cross the antimeridian", () => {
    for (const code of ["RU", "NZ", "FJ"]) {
      expect(countryBoxes[code]!.length, code).toBeGreaterThan(1);
    }
    expect(countryBoxes["RU"]!.some((b) => b.east === 180)).toBe(true);
    expect(countryBoxes["RU"]!.some((b) => b.west === -180)).toBe(true);
  });
});
