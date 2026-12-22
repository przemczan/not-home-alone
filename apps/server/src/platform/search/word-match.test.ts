import { afterEach, describe, expect, it } from "vitest";
import { IN_MEMORY, openDatabase, type Database } from "../database/open.ts";
import { nameMatches, normalisedName, textMatches, wordsOf } from "./word-match.ts";

function matches(name: string, query: string): boolean {
  return nameMatches(normalisedName(name), wordsOf(normalisedName(query)));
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

describe("textMatches", () => {
  it("leaves out the ids of the members mentioned", () => {
    const text = "<@ab12cd34-0000-4000-8000-000000000000> the garage is open";

    expect(textMatches(text, ["garage"])).toBe(true);
    expect(textMatches(text, ["ab12"])).toBe(false);
  });
});

describe("the database's text_matches", () => {
  let database: Database | undefined;
  afterEach(() => database?.sqlite.close());

  it("matches as textMatches does, a normalised query given as one text", () => {
    database = openDatabase(IN_MEMORY);
    const matched = database.sqlite.prepare("SELECT text_matches(?, ?)").pluck();

    expect(matched.get("Klucz do garażu", "garaz klucz")).toBe(1);
    expect(matched.get("Klucz do garażu", "araz")).toBe(0);
    expect(matched.get("Klucz do garażu", "")).toBe(0);
  });
});
