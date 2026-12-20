import type { ModuleEntry } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { activeDestination, navigationFor, type Destination } from "./navigation.ts";
import { visibleSurfaces, type WebSurface } from "./surfaces.ts";

const surface = (key: string): WebSurface => ({
  key,
  navLabelKey: `${key}:name`,
  navIcon: "notebook-pen",
  routes: () => [],
});

/** The five modules of decision 0008, in navigation order. */
const allModules = ["shopping-list", "calendar", "chat", "tasks", "notes"].map(surface);

const ids = (destinations: readonly Destination[]) => destinations.map(({ id }) => id);

describe("navigationFor", () => {
  it("puts Today, the first three modules and More in the bar, the rest, Members and Settings in More", () => {
    const navigation = navigationFor(allModules, true);

    expect(ids(navigation.bottomBar)).toEqual(["today", "shopping-list", "calendar", "chat"]);
    expect(ids(navigation.moreSheet)).toEqual(["tasks", "notes", "members", "settings"]);
  });

  it("leaves Settings out of the More sheet for a member who isn't an admin", () => {
    const navigation = navigationFor(allModules, false);

    expect(ids(navigation.moreSheet)).toEqual(["tasks", "notes", "members"]);
  });

  it.each([0, 1, 3])(
    "puts Today and every module in the bar with %i modules, and Members and Settings in More",
    (count) => {
      const navigation = navigationFor(allModules.slice(0, count), true);

      expect(ids(navigation.bottomBar)).toEqual([
        "today",
        ...allModules.slice(0, count).map(({ key }) => key),
      ]);
      expect(ids(navigation.moreSheet)).toEqual(["members", "settings"]);
    },
  );

  it("moves the fourth module to More, as Members always needs it", () => {
    const navigation = navigationFor(allModules.slice(0, 4), false);

    expect(ids(navigation.bottomBar)).toEqual(["today", "shopping-list", "calendar", "chat"]);
    expect(ids(navigation.moreSheet)).toEqual(["tasks", "members"]);
  });

  it("never offers Settings to a member who isn't an admin", () => {
    const navigation = navigationFor(allModules.slice(0, 2), false);

    expect(ids(navigation.moreSheet)).not.toContain("settings");
    expect(ids(navigation.sideBar)).not.toContain("settings");
    expect(ids(navigation.sideBarAccountMenu)).toEqual([]);
  });

  it("puts Settings in the side bar's avatar menu rather than the side bar", () => {
    expect(ids(navigationFor(allModules, true).sideBarAccountMenu)).toEqual(["settings"]);
  });

  it("puts Today, every module and Members in the side bar", () => {
    expect(ids(navigationFor(allModules, true).sideBar)).toEqual([
      "today",
      "shopping-list",
      "calendar",
      "chat",
      "tasks",
      "notes",
      "members",
    ]);
  });

  it("leaves out a module the member has no permission for and one switched off", () => {
    const modules: ModuleEntry[] = allModules.map(({ key }) => ({
      key,
      on: key !== "calendar",
      requires: [],
      permission: key === "chat" ? "none" : "edit",
    }));
    const navigation = navigationFor(visibleSurfaces(allModules, modules), true);

    expect(ids(navigation.bottomBar)).toEqual(["today", "shopping-list", "tasks", "notes"]);
    expect(ids(navigation.moreSheet)).toEqual(["members", "settings"]);
    expect(ids(navigation.sideBar)).not.toContain("chat");
    expect(ids(navigation.sideBar)).not.toContain("calendar");
  });
});

describe("activeDestination", () => {
  const { moreSheet, bottomBar } = navigationFor(allModules, true);
  const destinations = [...bottomBar, ...moreSheet];

  it.each([
    ["/", "today"],
    ["/shopping-list", "shopping-list"],
    ["/shopping-list/42", "shopping-list"],
    ["/members", "members"],
    ["/settings/modules", "settings"],
  ])("puts %s under %s", (pathname, id) => {
    expect(activeDestination(destinations, pathname)?.id).toBe(id);
  });

  it("finds none for a page outside the navigation", () => {
    expect(activeDestination(destinations, "/sign-in")).toBeUndefined();
  });
});
