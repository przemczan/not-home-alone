import { describe, expect, it } from "vitest";
import { languages, resources, type Language } from "./index.ts";

/** i18next's plural suffixes, which differ by language: Polish has `_few` and `_many`, English not. */
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

/** The keys of a namespace's texts, nested keys joined with dots and plural suffixes dropped. */
function keysOf(texts: object, prefix = ""): Set<string> {
  const keys = new Set<string>();
  for (const [key, value] of Object.entries(texts)) {
    const path = `${prefix}${key}`;
    if (typeof value === "object" && value !== null) {
      for (const nested of keysOf(value, `${path}.`)) keys.add(nested);
    } else {
      keys.add(path.replace(PLURAL_SUFFIX, ""));
    }
  }
  return keys;
}

function keysByNamespace(language: Language): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(resources[language]).map(([namespace, texts]) => [
      namespace,
      [...keysOf(texts)].toSorted(),
    ]),
  );
}

describe("the translations", () => {
  const [reference, ...others] = languages;

  it.each(others)("have the same namespaces and keys in %s as in pl", (language) => {
    expect(keysByNamespace(language)).toEqual(keysByNamespace(reference));
  });

  it("ignores plural suffixes when comparing keys", () => {
    expect(keysOf({ items_one: "", items_few: "", items_many: "", items_other: "" })).toEqual(
      new Set(["items"]),
    );
  });
});
