import { describe, expect, it } from "vitest";
import {
  shoppingCategoryOrderQueryKey,
  shoppingListQueriesKey,
  shoppingListQueryKey,
  shoppingListsQueryKey,
  shoppingSuggestionsQueryKey,
} from "../shopping-list.ts";
import {
  categoryOrderKey,
  listKey,
  listQueriesKey,
  listsKey,
  suggestionsKey,
} from "./query-keys.ts";

describe("the offline layer's query keys", () => {
  it("are the shopping list's own", () => {
    expect(listsKey).toEqual(shoppingListsQueryKey);
    expect(listQueriesKey).toEqual(shoppingListQueriesKey);
    expect(listKey("a")).toEqual(shoppingListQueryKey("a"));
    expect(categoryOrderKey).toEqual(shoppingCategoryOrderQueryKey);
    expect(suggestionsKey).toEqual(shoppingSuggestionsQueryKey);
  });
});
