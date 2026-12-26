import { expect, it } from "vitest";
import { exactSearch, searchText } from "./search-text.ts";

const { parseSearch, stringifySearch } = exactSearch;

it.each(["123", "12345678901234567890", "1e5", "0x10", "true", "null", '{"a":1}', '{ "a": 1 }'])(
  "keeps %s as the link's text, also once the router has written it again",
  (state) => {
    const read = searchText(parseSearch(`?${new URLSearchParams({ state }).toString()}`), [
      "state",
    ]);
    expect(read).toEqual({ state });
    expect(searchText(parseSearch(stringifySearch(read)), ["state"])).toEqual({ state });
  },
);

it("counts a value given twice as missing", () => {
  expect(searchText(parseSearch("?state=a&state=b"), ["state"])).toEqual({});
});
