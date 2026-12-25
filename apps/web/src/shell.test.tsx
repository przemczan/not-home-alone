import type { ModuleEntry } from "@nothomealone/contracts";
import { THEME_STORAGE_KEY } from "@nothomealone/design-system";
import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import { createRoute } from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { atDesktopWidth } from "../test/viewport.ts";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";
import { i18n } from "./shell/i18n.ts";
import type { WebSurface } from "./shell/surfaces.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
  delete document.documentElement.dataset["theme"];
});

/** A module's web surface for these tests: one page, whose heading is the module's name. */
function surfaceOf(key: string, name: string, extra: Partial<WebSurface> = {}): WebSurface {
  i18n.addResourceBundle("en", key, { name });
  return {
    key,
    navLabelKey: `${key}:name`,
    navIcon: "notebook-pen",
    routes: (parent) => [
      createRoute({
        getParentRoute: () => parent,
        path: "/",
        component: () => <h1>{`${name} page`}</h1>,
      }),
    ],
    ...extra,
  };
}

const fiveSurfaces = [
  surfaceOf("shelf-one", "One"),
  surfaceOf("shelf-two", "Two"),
  surfaceOf("shelf-three", "Three"),
  surfaceOf("shelf-four", "Four"),
  surfaceOf("shelf-five", "Five"),
];

const allOn = (surfaces: readonly WebSurface[]): { modules: ModuleEntry[] } => ({
  modules: surfaces.map(({ key }) => ({ key, on: true, requires: [], permission: "edit" })),
});

function signedInWith(surfaces: readonly WebSurface[], session = signedInAs()) {
  stubApi({
    "GET /api/v1/session": () => session,
    "GET /api/v1/modules": () => allOn(surfaces),
  });
}

const linkNames = (container: HTMLElement) =>
  within(container)
    .getAllByRole("link")
    .map((link) => link.textContent);

describe("the header", () => {
  it("shows the full logo without a family name, and the member's initials", async () => {
    signedInWith([], signedInAs({ displayName: "Anna Nowak" }));
    renderApp("/");

    // The header comes again once the session is in, so it is found after the avatar.
    const account = await screen.findByRole("button", { name: "Account: Anna Nowak" });
    const header = screen.getByRole("banner");
    expect(header).toContainElement(account);
    const home = within(header).getByRole("link", { name: "NotHomeAlone" });
    expect(home).toHaveAttribute("href", "/");
    expect(within(home).getByRole("img", { name: "NotHomeAlone" })).toBeVisible();
    // A small avatar has room for one 14px initial (decision 0006).
    expect(within(account).getByText("A")).toBeVisible();
  });

  it("shows the mark as decoration beside the family name", async () => {
    signedInWith([], signedInAs({}, { name: "Kowalscy", timeZone: "Europe/Warsaw" }));
    renderApp("/");

    const home = await screen.findByRole("link", { name: "Kowalscy" });
    expect(within(home).getByText("Kowalscy")).toBeVisible();
    expect(within(home).queryByRole("img")).toBeNull();
    expect(home.querySelector("svg")).not.toBeNull();
  });

  it("has no avatar menu while signed out", async () => {
    stubApi({ "GET /api/v1/session": () => signedOut() });
    renderApp("/sign-in");

    const header = await screen.findByRole("banner");
    expect(within(header).getByRole("link", { name: "NotHomeAlone" })).toBeVisible();
    expect(within(header).queryByRole("button")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("holds the bell and the avatar menu in the app bar on a phone", async () => {
    signedInWith([]);
    renderApp("/");

    const account = await screen.findByRole("button", { name: "Account: Anna" });
    const header = screen.getByRole("banner");
    expect(header).toContainElement(account);
    expect(within(header).getByRole("link", { name: /^Notifications/ })).toBeVisible();
  });

  it("goes at desktop width, the side bar holding the logo, the bell and the avatar menu", async () => {
    atDesktopWidth();
    signedInWith([]);
    renderApp("/");

    const nav = await screen.findByRole("navigation", { name: "Main" });
    const sideBar = nav.closest<HTMLElement>('[data-slot="sidebar"]');
    if (sideBar === null) throw new Error("The navigation isn't in the side bar");
    const inSideBar = within(sideBar);
    expect(await inSideBar.findByRole("button", { name: "Account: Anna" })).toBeVisible();
    expect(inSideBar.getByRole("link", { name: "NotHomeAlone" })).toHaveAttribute("href", "/");
    expect(inSideBar.getByRole("link", { name: /^Notifications/ })).toBeVisible();
    expect(screen.queryByRole("banner")).toBeNull();
  });
});

describe("the theme picker", () => {
  it("stores Light and Dark on the device, and Auto clears the choice", async () => {
    signedInWith([]);
    const { user } = renderApp("/");
    const account = await screen.findByRole("button", { name: "Account: Anna" });

    await user.click(account);
    expect(screen.getByRole("menuitemradio", { name: "Auto" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(document.documentElement.dataset["theme"]).toBe("dark");

    await user.click(account);
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
    expect(document.documentElement.dataset["theme"]).toBe("light");

    await user.click(account);
    await user.click(screen.getByRole("menuitemradio", { name: "Auto" }));
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    // The test's system setting matches no media query: light.
    expect(document.documentElement.dataset["theme"]).toBe("light");
  });
});

describe("the bottom bar", () => {
  it("holds Today and every module with three or fewer, and Members and Settings in More", async () => {
    const three = fiveSurfaces.slice(0, 3);
    signedInWith(three);
    const { user } = renderApp("/", three);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    await waitFor(() => {
      expect(linkNames(nav)).toEqual(["Today", "One", "Two", "Three"]);
    });

    await user.click(within(nav).getByRole("button", { name: "More" }));
    const sheet = screen.getByRole("dialog", { name: "More" });
    expect(linkNames(sheet)).toEqual(["Members", "Settings"]);
    await user.click(within(sheet).getByRole("link", { name: "Settings" }));
    expect(await screen.findByRole("list", { name: "Modules" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Account: Anna" }));
    expect(screen.queryByRole("menuitem", { name: "Members" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Settings" })).toBeNull();
  });

  it("marks the active tab", async () => {
    signedInWith(fiveSurfaces.slice(0, 2));
    const { user } = renderApp("/", fiveSurfaces.slice(0, 2));

    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Today" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await user.click(await within(nav).findByRole("link", { name: "Two" }));

    expect(await screen.findByRole("heading", { name: "Two page" })).toBeVisible();
    expect(within(nav).getByRole("link", { name: "Two" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Today" })).not.toHaveAttribute("aria-current");
  });

  it("puts the rest, Members and Settings in the More sheet, which closes on a choice", async () => {
    signedInWith(fiveSurfaces);
    const { user } = renderApp("/", fiveSurfaces);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    await waitFor(() => {
      expect(linkNames(nav)).toEqual(["Today", "One", "Two", "Three"]);
    });

    await user.click(within(nav).getByRole("button", { name: "More" }));
    const sheet = screen.getByRole("dialog", { name: "More" });
    expect(linkNames(sheet)).toEqual(["Four", "Five", "Members", "Settings"]);

    await user.click(within(sheet).getByRole("link", { name: "Five" }));

    expect(await screen.findByRole("heading", { name: "Five page" })).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "More" })).toBeNull();
  });

  it("leaves out a module the member has none on", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({
        modules: fiveSurfaces.map(({ key }) => ({
          key,
          on: true,
          requires: [],
          permission: key === "shelf-two" ? "none" : "view",
        })),
      }),
    });
    renderApp("/", fiveSurfaces);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    await waitFor(() => {
      expect(linkNames(nav)).toEqual(["Today", "One", "Three", "Four"]);
    });
  });

  it("shows a module's unread count in its badge slot", async () => {
    const counting = surfaceOf("shelf-counting", "Counting", {
      unreadCount: { queryKey: ["shelf-counting", "unread"], queryFn: async () => 3 },
    });
    signedInWith([counting]);
    renderApp("/", [counting]);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(await within(nav).findByRole("link", { name: /^Counting\s*3 unread$/ })).toBeVisible();
  });

  it("shows 99+ above 99 in the badge, as the bell does, the whole count to screen readers", async () => {
    const counting = surfaceOf("shelf-counting", "Counting", {
      unreadCount: { queryKey: ["shelf-counting", "unread"], queryFn: async () => 120 },
    });
    signedInWith([counting]);
    renderApp("/", [counting]);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    const link = await within(nav).findByRole("link", { name: /^Counting\s*120 unread$/ });
    expect(link).toHaveTextContent("99+");
  });
});

describe("the side bar", () => {
  it("replaces the bottom bar at desktop width, with Today, every module, Members and Settings", async () => {
    atDesktopWidth();
    signedInWith(fiveSurfaces);
    renderApp("/", fiveSurfaces);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    await waitFor(() => {
      expect(linkNames(nav)).toEqual([
        "Today",
        "One",
        "Two",
        "Three",
        "Four",
        "Five",
        "Members",
        "Settings",
      ]);
    });
    expect(within(nav).queryByRole("button", { name: "More" })).toBeNull();
    expect(screen.getAllByRole("navigation", { name: "Main" })).toHaveLength(1);
  });

  it("opens Settings from the bottom of the side bar, not from the avatar menu", async () => {
    atDesktopWidth();
    signedInWith(fiveSurfaces);
    const { user } = renderApp("/", fiveSurfaces);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    const settings = within(nav).getByRole("link", { name: "Settings" });
    await user.click(settings);
    expect(await screen.findByRole("list", { name: "Modules" })).toBeVisible();
    expect(settings).toHaveAttribute("aria-current", "page");

    await user.click(screen.getByRole("button", { name: "Account: Anna" }));
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "Settings" })).toBeNull();
  });

  it("shows a module's unread count, 99+ above 99", async () => {
    atDesktopWidth();
    const counting = surfaceOf("shelf-counting", "Counting", {
      unreadCount: { queryKey: ["shelf-counting", "unread"], queryFn: async () => 100 },
    });
    signedInWith([counting]);
    renderApp("/", [counting]);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    const link = await within(nav).findByRole("link", { name: /^Counting\s*100 unread$/ });
    expect(link).toHaveTextContent("99+");
  });

  it("leaves Settings out for a member who isn't an admin", async () => {
    atDesktopWidth();
    signedInWith(fiveSurfaces.slice(0, 1), signedInAs({ isAdmin: false }));
    renderApp("/", fiveSurfaces.slice(0, 1));

    const nav = await screen.findByRole("navigation", { name: "Main" });
    await waitFor(() => {
      expect(linkNames(nav)).toEqual(["Today", "One", "Members"]);
    });
  });
});

/** A surface whose Today card is a region naming it, linking to the module it is given. */
function withCard(key: string, name: string): WebSurface {
  return surfaceOf(key, name, {
    todayCard: ({ module }) => (
      <section aria-label={`${name} card`}>
        <a href={module.path}>{`${name} today`}</a>
      </section>
    ),
  });
}

describe("Today", () => {
  it("greets the member with the date and links each module on, in the navigation's order", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T09:00:00Z"), toFake: ["Date"] });
    const counting = surfaceOf("shelf-counting", "Counting", {
      summaryKey: "shelf-counting:summary",
      unreadCount: { queryKey: ["shelf-counting", "unread"], queryFn: async () => 2 },
    });
    i18n.addResourceBundle("en", "shelf-counting", { summary: "What it counts." }, true);
    const surfaces = [fiveSurfaces[0], counting].filter((surface) => surface !== undefined);
    signedInWith(surfaces);
    renderApp("/", surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Today" })).toBeVisible();
    expect(screen.getByText("Hello, Anna. It's Tuesday, December 15.")).toBeVisible();
    const cards = await screen.findByRole("list", { name: "Your modules" });
    await waitFor(() => {
      expect(
        within(cards)
          .getAllByRole("link")
          .map((link) => link.getAttribute("href")),
      ).toEqual(["/shelf-one", "/shelf-counting"]);
    });
    const link = await within(cards).findByRole("link", { name: /^Counting\s*2 unread$/ });
    expect(link).toHaveAccessibleDescription("What it counts.");
    vi.useRealTimers();
  });

  it("shows the modules' cards in the navigation's order, then the link cards of those without one", async () => {
    const surfaces = [
      withCard("shelf-alpha", "Alpha"),
      surfaceOf("shelf-plain", "Plain"),
      withCard("shelf-beta", "Beta"),
    ];
    signedInWith(surfaces);
    renderApp("/", surfaces);

    const cards = await screen.findByRole("list", { name: "Today in your modules" });
    expect(
      within(cards)
        .getAllByRole("region")
        .map((card) => card.getAttribute("aria-label")),
    ).toEqual(["Alpha card", "Beta card"]);
    expect(within(cards).getByRole("link", { name: "Alpha today" })).toHaveAttribute(
      "href",
      "/shelf-alpha",
    );
    const links = screen.getByRole("list", { name: "Your modules" });
    expect(linkNames(links)).toEqual(["Plain"]);
  });

  it("leaves out the card of a module switched off or set to none", async () => {
    const surfaces = [
      withCard("shelf-alpha", "Alpha"),
      withCard("shelf-beta", "Beta"),
      withCard("shelf-gamma", "Gamma"),
    ];
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({
        modules: [
          { key: "shelf-alpha", on: false, requires: [], permission: "edit" },
          { key: "shelf-beta", on: true, requires: [], permission: "none" },
          { key: "shelf-gamma", on: true, requires: [], permission: "view" },
        ],
      }),
    });
    renderApp("/", surfaces);

    const cards = await screen.findByRole("list", { name: "Today in your modules" });
    expect(
      within(cards)
        .getAllByRole("region")
        .map((card) => card.getAttribute("aria-label")),
    ).toEqual(["Gamma card"]);
    expect(screen.queryByRole("list", { name: "Your modules" })).not.toBeInTheDocument();
  });

  it("says every module is switched off, with the way to Modules for an admin", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({
        modules: [{ key: "shelf-one", on: false, requires: [], permission: "edit" }],
      }),
    });
    renderApp("/", fiveSurfaces.slice(0, 1));

    expect(await screen.findByText("Every module is switched off")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open Modules" })).toHaveAttribute(
      "href",
      "/settings/modules",
    );
  });

  it("offers to try again when the modules can't be loaded", async () => {
    let fail = true;
    stubApi({
      "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
      "GET /api/v1/modules": () =>
        fail ? problem("about:blank", 500) : allOn(fiveSurfaces.slice(0, 1)),
    });
    const { user } = renderApp("/", fiveSurfaces.slice(0, 1));

    expect(await screen.findByText("The modules couldn't be loaded.")).toBeVisible();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    const cards = await screen.findByRole("list", { name: "Your modules" });
    expect(within(cards).getByRole("link", { name: "One" })).toHaveAttribute("href", "/shelf-one");
  });
});

describe("a page that doesn't exist", () => {
  it("names itself and leads back to Today", async () => {
    signedInWith([]);
    renderApp("/no-such-page");

    expect(await screen.findByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
    expect(screen.getByText("There is no such page")).toBeVisible();
    expect(screen.getByRole("link", { name: "Go to Today" })).toHaveAttribute("href", "/");
  });
});

describe("without the server", () => {
  it("keeps the page it has, saying the server can't be reached, or quietly that it's offline", async () => {
    const one = fiveSurfaces.slice(0, 1);
    signedInWith(one);
    const { queryClient } = renderApp("/shelf-one", one);
    expect(await screen.findByRole("heading", { name: "One page" })).toBeVisible();

    // The session can't be read again, as with an offline copy restored and no answer.
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
    await act(() => queryClient.refetchQueries({ queryKey: ["session"] }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Can't reach the server. Check your connection and try again.",
    );
    expect(screen.getByRole("heading", { name: "One page" })).toBeVisible();

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      onlineManager.setOnline(false);
    });

    expect(screen.getByText("Offline")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("heading", { name: "One page" })).toBeVisible();
  });
});
