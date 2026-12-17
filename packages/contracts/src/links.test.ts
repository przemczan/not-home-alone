import { describe, expect, it } from "vitest";
import { linkPathSchema, resolvedLinkSchema, storedLinkSchema } from "./links.ts";

const ITEM_ID = "0b6f3c1e-9d2a-4c55-8a51-6a9f0f1c2d3e";

describe("storedLinkSchema", () => {
  it("holds a module's key and an item's id only", () => {
    expect(storedLinkSchema.parse({ module: "notes", itemId: ITEM_ID })).toEqual({
      module: "notes",
      itemId: ITEM_ID,
    });
    expect(
      storedLinkSchema.safeParse({ module: "notes", itemId: ITEM_ID, title: "Plans" }).success,
    ).toBe(false);
  });

  it.each([
    ["an empty id", { module: "notes", itemId: "" }],
    ["an id over 64 characters", { module: "notes", itemId: "a".repeat(65) }],
    ["a module key out of kebab-case", { module: "Notes", itemId: ITEM_ID }],
  ])("refuses %s", (_what, link) => {
    expect(storedLinkSchema.safeParse(link).success).toBe(false);
  });
});

describe("resolvedLinkSchema", () => {
  it.each([
    {
      state: "available",
      module: "notes",
      itemId: ITEM_ID,
      title: "Holiday plans",
      path: `/notes/${ITEM_ID}`,
    },
    { state: "available", module: "notes", itemId: ITEM_ID, title: "", path: `/notes/${ITEM_ID}` },
    { state: "switched-off", module: "calendar" },
    { state: "not-available", module: "tasks" },
  ])("accepts the $state state", (link) => {
    expect(resolvedLinkSchema.parse(link)).toEqual(link);
  });

  it.each([
    ["a title", { state: "not-available", module: "tasks", title: "Secret" }],
    ["an item id", { state: "not-available", module: "tasks", itemId: ITEM_ID }],
    ["a title on switched-off", { state: "switched-off", module: "tasks", title: "Secret" }],
  ])("refuses %s on a link that can't be opened", (_what, link) => {
    expect(resolvedLinkSchema.safeParse(link).success).toBe(false);
  });

  it("refuses a title over 200 characters", () => {
    const link = {
      state: "available",
      module: "notes",
      itemId: ITEM_ID,
      title: "a".repeat(201),
      path: "/notes/1",
    };
    expect(resolvedLinkSchema.safeParse(link).success).toBe(false);
  });
});

describe("linkPathSchema", () => {
  it.each(["/notes/1", "/calendar/events/a%2Fb", "/shopping-list/1?tab=items#top"])(
    "accepts %s",
    (path) => {
      expect(linkPathSchema.parse(path)).toBe(path);
    },
  );

  it.each([
    ["another host", "//evil.example"],
    ["a backslash after the slash", "/\\evil.example"],
    ["a scheme", "https://evil.example/notes/1"],
    ["a scheme with no slashes", "javascript:alert(1)"],
    ["a relative path", "notes/1"],
    ["a tab", "/notes/\t1"],
    ["a line break", "/notes/\n1"],
    ["a carriage return", "/notes/\r1"],
    ["a path over 2048 characters", `/${"a".repeat(2048)}`],
  ])("refuses %s", (_what, path) => {
    expect(linkPathSchema.safeParse(path).success).toBe(false);
  });
});
