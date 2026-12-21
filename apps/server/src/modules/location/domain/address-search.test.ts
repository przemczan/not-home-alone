import { describe, expect, it } from "vitest";
import {
  bestMatches,
  kindOfNamedPlace,
  nameMatches,
  normalisedName,
  wordsOf,
  type FoundAddress,
} from "./address-search.ts";

function matches(name: string, query: string): boolean {
  return nameMatches(normalisedName(name), wordsOf(normalisedName(query)));
}

function found(name: string, kind: FoundAddress["kind"]): FoundAddress {
  return { name, area: null, kind, latitude: 52.2, longitude: 21 };
}

describe("normalisedName", () => {
  it("reads letters with and without accents alike, ł as l, punctuation as a space", () => {
    expect(normalisedName("Puławska")).toBe("pulawska");
    expect(normalisedName("ŁÓDŹ, Żółkiewskiego 3/5")).toBe("lodz zolkiewskiego 3 5");
    expect(normalisedName("  Szkoła  Podstawowa nr 12 ")).toBe("szkola podstawowa nr 12");
  });
});

describe("nameMatches", () => {
  it("matches each word typed as the start of a word of the name, in any order", () => {
    expect(matches("Puławska", "pulaw")).toBe(true);
    expect(matches("Szkoła Podstawowa nr 12", "podst szkol")).toBe(true);
    expect(matches("Puławska", "ulawska")).toBe(false);
    expect(matches("Puławska", "pulawska x")).toBe(false);
  });

  it("matches a house number typed as the start of the address's number", () => {
    expect(matches("Puławska 12", "Puławska 12")).toBe(true);
    expect(matches("Puławska 12a", "pulawska 12")).toBe(true);
    expect(matches("Puławska 120", "pulawska 12")).toBe(true);
    expect(matches("Puławska 112", "pulawska 12")).toBe(false);
  });
});

describe("bestMatches", () => {
  it("puts the exact name first, then names starting with it, then by kind, and keeps the limit", () => {
    const results = bestMatches(
      [
        found("Basen Puławska", "swimming-pool"),
        found("Puławska", "area"),
        found("Puławska 12", "address"),
        found("Puławska", "street"),
        found("Marszałkowska", "street"),
      ],
      "pulawska",
      3,
    );

    expect(results.map(({ name, kind }) => [name, kind])).toEqual([
      ["Puławska", "street"],
      ["Puławska", "area"],
      ["Puławska 12", "address"],
    ]);
  });

  it("narrows a common name by the town typed after it, below the names matching alone", () => {
    const polna = (area: string): FoundAddress => ({ ...found("Polna 5", "address"), area });

    const results = bestMatches(
      [polna("Grójec"), polna("Piaseczno"), found("Polna 5 Piaseczno", "place")],
      "polna 5 piaseczno",
    );

    expect(results.map(({ name, area }) => [name, area])).toEqual([
      ["Polna 5 Piaseczno", null],
      ["Polna 5", "Piaseczno"],
    ]);
  });
});

describe("kindOfNamedPlace", () => {
  it("maps the sources' kinds to the contract's, other named places to place", () => {
    expect(kindOfNamedPlace(["kindergarten"])).toBe("nursery-school");
    expect(kindOfNamedPlace(["swimming_pool"])).toBe("swimming-pool");
    expect(kindOfNamedPlace(["pitch"])).toBe("sport");
    expect(kindOfNamedPlace(["supermarket"])).toBe("shop");
    expect(kindOfNamedPlace(["school"])).toBe("school");
    expect(kindOfNamedPlace(["cafe"])).toBe("place");
  });
});
