import { describe, expect, it } from "vitest";
import { hostedMaps } from "./hosted-maps.ts";

describe("hostedMaps", () => {
  it.each(Object.entries(hostedMaps))(
    "loads %s's style from one of its own origins, in both flavours",
    (_provider, terms) => {
      for (const flavor of ["light", "dark"] as const) {
        const url = new URL(terms.styleUrl(flavor, "family key"));
        expect(url.protocol).toBe("https:");
        expect(terms.origins).toContain(url.origin);
      }
      expect(terms.attribution).toContain("https://www.openstreetmap.org/copyright");
    },
  );

  it("names a light and a dark style apart, and puts the family's key in the URL encoded", () => {
    expect(hostedMaps.stadia.styleUrl("dark", "a&b")).toBe(
      "https://tiles.stadiamaps.com/styles/alidade_smooth_dark.json?api_key=a%26b",
    );
    expect(hostedMaps.maptiler.styleUrl("light", "k")).toBe(
      "https://api.maptiler.com/maps/streets-v2/style.json?key=k",
    );
    expect(hostedMaps.openfreemap.styleUrl("dark", null)).toBe(
      "https://tiles.openfreemap.org/styles/dark",
    );
  });

  it("never sends members to OpenStreetMap's own tile servers or Nominatim", () => {
    const origins = Object.values(hostedMaps).flatMap((terms) => terms.origins);
    for (const origin of origins) {
      expect(origin).not.toMatch(/openstreetmap\.org|nominatim/);
    }
  });
});
