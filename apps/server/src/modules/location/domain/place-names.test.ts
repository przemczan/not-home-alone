import { describe, expect, it } from "vitest";
import { distanceInMetres, placeContaining, type Place } from "./place-names.ts";

const home: Place = {
  id: "home",
  name: "Home",
  latitude: 52.2297,
  longitude: 21.0122,
  radiusM: 150,
};
const school: Place = {
  id: "school",
  name: "School",
  latitude: 52.2307,
  longitude: 21.0122,
  radiusM: 300,
};

describe("place names", () => {
  it("measures the distance between two points in metres", () => {
    // 0.001° of latitude is about 111 m anywhere.
    expect(distanceInMetres(home, school)).toBeCloseTo(111.2, 0);
  });

  it("names the place a point lies in, the nearest centre where places overlap", () => {
    expect(placeContaining({ latitude: 52.2298, longitude: 21.0122 }, [school, home])).toBe(home);
    expect(placeContaining({ latitude: 52.2306, longitude: 21.0122 }, [home, school])).toBe(school);
  });

  it("names none outside every radius", () => {
    expect(
      placeContaining({ latitude: 52.25, longitude: 21.0122 }, [home, school]),
    ).toBeUndefined();
  });
});
