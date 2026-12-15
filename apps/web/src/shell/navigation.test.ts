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
  it("puts Today, the first three modules and More in a bar of six destinations", () => {
    const navigation = navigationFor(allModules, true);

    expect(ids(navigation.bottomBar)).toEqual(["today", "shopping-list", "calendar", "chat"]);
    expect(ids(navigation.moreSheet)).toEqual(["tasks", "notes", "settings"]);
    expect(navigation.settingsInAccountMenu).toBe(false);
  });

  it("leaves Settings out of the More sheet for a member who isn't an admin", () => {
    const navigation = navigationFor(allModules, false);

    expect(ids(navigation.moreSheet)).toEqual(["tasks", "notes"]);
    expect(navigation.settingsInAccountMenu).toBe(false);
  });

  it.each([0, 1, 4])(
    "puts Today and every module in the bar with %i modules, and Settings in the avatar menu",
    (count) => {
      const navigation = navigationFor(allModules.slice(0, count), true);

      expect(ids(navigation.bottomBar)).toEqual([
        "today",
        ...allModules.slice(0, count).map(({ key }) => key),
      ]);
      expect(navigation.moreSheet).toEqual([]);
      expect(navigation.settingsInAccountMenu).toBe(true);
    },
  );

  it("never offers Settings to a member who isn't an admin", () => {
    const navigation = navigationFor(allModules.slice(0, 2), false);

    expect(navigation.settingsInAccountMenu).toBe(false);
    expect(ids(navigation.sideBar)).not.toContain("settings");
  });

  it("puts every destination in the side bar", () => {
    expect(ids(navigationFor(allModules, true).sideBar)).toEqual([
      "today",
      "shopping-list",
      "calendar",
      "chat",
      "tasks",
      "notes",
      "members",
      "settings",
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
    expect(navigation.moreSheet).toEqual([]);
    expect(ids(navigation.sideBar)).not.toContain("chat");
    expect(ids(navigation.sideBar)).not.toContain("calendar");
  });
});

describe("activeDestination", () => {
  const { sideBar } = navigationFor(allModules, true);

  it.each([
    ["/", "today"],
    ["/shopping-list", "shopping-list"],
    ["/shopping-list/42", "shopping-list"],
    ["/members", "members"],
    ["/settings/modules", "settings"],
  ])("puts %s under %s", (pathname, id) => {
    expect(activeDestination(sideBar, pathname)?.id).toBe(id);
  });

  it("finds none for a page outside the navigation", () => {
    expect(activeDestination(sideBar, "/sign-in")).toBeUndefined();
  });
});
