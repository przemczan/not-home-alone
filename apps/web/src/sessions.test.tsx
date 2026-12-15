import type { AccountSession } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { describeDevice } from "./surfaces/account/describe-device.ts";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const url = "/api/v1/account/sessions";

const thisLaptop: AccountSession = {
  id: "5f2b8c1e-0a4d-4e6f-9b7c-1d2e3f4a5b6c",
  current: true,
  client: "browser",
  sharedDevice: false,
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  ip: "192.168.1.20",
  signedInAt: "2026-12-01T08:00:00.000Z",
  lastUsedAt: "2026-12-12T09:59:00.000Z",
  endsAt: "2027-01-11T09:59:00.000Z",
};

const libraryComputer: AccountSession = {
  id: "8a9b0c1d-2e3f-4a5b-8c7d-9e0f1a2b3c4d",
  current: false,
  client: "browser",
  sharedDevice: true,
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  ip: null,
  signedInAt: "2026-12-12T09:00:00.000Z",
  lastUsedAt: "2026-12-12T09:30:00.000Z",
  endsAt: "2026-12-12T10:30:00.000Z",
};

function rowOf(name: string): HTMLElement {
  const item = screen.getByText(name).closest("li");
  if (item === null) throw new Error(`No session row for ${name}`);
  return item;
}

describe("Account › Sessions", () => {
  beforeEach(() => {
    // Only the clock: "Last used" counts from now, and user events still run on real timers.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-12T10:00:00.000Z") });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("opens from the account menu and lists each device, this one first", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${url}`]: () => ({ sessions: [libraryComputer, thisLaptop] }),
    });
    const { user, router } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Account: Anna" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sessions" }));

    expect(await screen.findByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe("/account/sessions");
    const section = await screen.findByRole("region", { name: "Signed in on 2" });
    const rows = within(section).getAllByRole("listitem");
    expect(rows.map((row) => within(row).getByText(/ on /).textContent)).toEqual([
      "Firefox on Windows",
      "Safari on macOS",
    ]);
    const laptop = rowOf("Firefox on Windows");
    expect(within(laptop).getByText("This device")).toBeVisible();
    expect(within(laptop).queryByText("Shared device")).toBeNull();
    expect(within(laptop).getByText("Last used 1 minute ago · 192.168.1.20")).toBeVisible();
    expect(within(laptop).getByText(/^Signed in Dec 1 · ends if unused by /)).toBeVisible();
    const library = rowOf("Safari on macOS");
    expect(within(library).getByText("Shared device")).toBeVisible();
    expect(within(library).queryByText("This device")).toBeNull();
    // No address known: the line says when, and nothing more.
    expect(within(library).getByText("Last used 30 minutes ago")).toBeVisible();
    expect(
      within(library).getByRole("button", { name: "Sign out of Safari on macOS" }),
    ).toBeVisible();
  });

  it("marks the native app's sessions as the app", async () => {
    const phoneApp: AccountSession = {
      ...libraryComputer,
      id: "c3d4e5f6-0a1b-4c2d-8e3f-4a5b6c7d8e9f",
      client: "app",
      sharedDevice: false,
      userAgent: "NotHomeAlone/1.0 (Android 15)",
    };
    const unknownApp: AccountSession = {
      ...phoneApp,
      id: "d4e5f6a7-1b2c-4d3e-9f4a-5b6c7d8e9f0a",
      userAgent: null,
    };
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => ({ sessions: [thisLaptop, phoneApp, unknownApp] }),
    });
    renderApp("/account/sessions");

    await screen.findByText("NotHomeAlone app on Android");
    const phone = rowOf("NotHomeAlone app on Android");
    expect(within(phone).getByText("App")).toBeVisible();
    expect(within(phone).queryByText("Shared device")).toBeNull();
    expect(within(rowOf("NotHomeAlone app")).getByText("App")).toBeVisible();
    expect(within(rowOf("Firefox on Windows")).queryByText("App")).toBeNull();
  });

  it("signs another device out once confirmed, and lists the sessions again", async () => {
    let sessions = [thisLaptop, libraryComputer];
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => ({ sessions }),
      [`DELETE ${url}/${libraryComputer.id}`]: () => {
        sessions = [thisLaptop];
        return new Response(null, { status: 204 });
      },
    });
    const { user, router } = renderApp("/account/sessions");

    await screen.findByText("Safari on macOS");
    const signOut = within(rowOf("Safari on macOS")).getByRole("button", {
      name: "Sign out of Safari on macOS",
    });
    await user.click(signOut);
    const asked = await screen.findByRole("dialog", { name: "Sign out of Safari on macOS?" });
    expect(asked).toHaveTextContent(
      "That device needs your password or a passkey to sign in again.",
    );
    await user.click(within(asked).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(signOut);
    const confirm = await screen.findByRole("dialog", { name: "Sign out of Safari on macOS?" });
    await user.click(within(confirm).getByRole("button", { name: "Sign out" }));

    const notifications = screen.getByRole("region", { name: "Notifications" });
    expect(await within(notifications).findByText("Safari on macOS signed out.")).toBeVisible();
    await vi.waitFor(() => {
      expect(screen.queryByText("Safari on macOS")).toBeNull();
    });
    expect(screen.getByText("Firefox on Windows")).toBeVisible();
    // Only this device is left.
    expect(screen.getByText("Only this device")).toBeVisible();
    expect(router.state.location.pathname).toBe("/account/sessions");
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("lists the sessions again when the one to end has already ended elsewhere", async () => {
    let sessions = [thisLaptop, libraryComputer];
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => ({ sessions }),
      [`DELETE ${url}/${libraryComputer.id}`]: () => {
        sessions = [thisLaptop];
        return problem("/problems/not-found", 404);
      },
    });
    const { user } = renderApp("/account/sessions");

    await screen.findByText("Safari on macOS");
    await user.click(
      within(rowOf("Safari on macOS")).getByRole("button", {
        name: "Sign out of Safari on macOS",
      }),
    );
    const confirm = await screen.findByRole("dialog", { name: "Sign out of Safari on macOS?" });
    await user.click(within(confirm).getByRole("button", { name: "Sign out" }));

    await vi.waitFor(() => {
      expect(screen.queryByText("Safari on macOS")).toBeNull();
    });
    expect(screen.getByText("Firefox on Windows")).toBeVisible();
  });

  it("signs this device out when its own session ends", async () => {
    let session = signedInAs();
    stubApi({
      "GET /api/v1/session": () => session,
      [`GET ${url}`]: () => ({ sessions: [thisLaptop] }),
      [`DELETE ${url}/${thisLaptop.id}`]: () => {
        session = signedOut();
        return new Response(null, { status: 204 });
      },
    });
    const { user, router } = renderApp("/account/sessions");

    await user.click(await screen.findByRole("button", { name: "Sign out of Firefox on Windows" }));
    const confirm = await screen.findByRole("dialog", { name: "Sign out of Firefox on Windows?" });
    await user.click(within(confirm).getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("signs out everywhere once the member confirms, which signs this device out", async () => {
    let session = signedInAs();
    const calls = stubApi({
      "GET /api/v1/session": () => session,
      [`GET ${url}`]: () => ({ sessions: [thisLaptop, libraryComputer] }),
      [`DELETE ${url}`]: () => {
        session = signedOut();
        return new Response(null, { status: 204 });
      },
    });
    const { user, router } = renderApp("/account/sessions");

    await user.click(await screen.findByRole("button", { name: "Sign out everywhere" }));
    const dialog = await screen.findByRole("dialog", { name: "Sign out everywhere?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Sign out everywhere" }));
    const confirm = await screen.findByRole("dialog", { name: "Sign out everywhere?" });
    await user.click(within(confirm).getByRole("button", { name: "Sign out everywhere" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      url,
    ]);
  });

  it("shows skeletons while the sessions load", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => new Promise<never>(() => undefined),
    });
    renderApp("/account/sessions");

    expect(await screen.findByRole("status", { name: "Loading" })).toBeVisible();
  });

  it("says when the sessions can't be loaded, and tries again", async () => {
    let failing = true;
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () =>
        failing ? problem("/problems/internal", 500) : { sessions: [thisLaptop] },
    });
    const { user } = renderApp("/account/sessions");

    expect(await screen.findByText("Your sessions couldn't be loaded.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Firefox on Windows")).toBeVisible();
  });
});

describe("describeDevice", () => {
  it.each([
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      "Edge",
      "Windows",
    ],
    [
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      "Chrome",
      "Android",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
      "Safari",
      "iOS",
    ],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox", "Linux"],
    ["curl/8.5.0", undefined, undefined],
  ])("reads %s", (userAgent, browser, system) => {
    expect(describeDevice(userAgent)).toEqual({ browser, system });
  });

  it("reads nothing from no user agent", () => {
    expect(describeDevice(null)).toEqual({ browser: undefined, system: undefined });
  });
});
