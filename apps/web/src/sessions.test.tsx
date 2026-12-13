import type { AccountSession } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { describeDevice } from "./surfaces/account/describe-device.ts";
import { problem, renderApp, signedInAs, signedOut, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const url = "/api/v1/account/sessions";

const thisLaptop: AccountSession = {
  id: "5f2b8c1e-0a4d-4e6f-9b7c-1d2e3f4a5b6c",
  current: true,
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
  sharedDevice: true,
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  ip: null,
  signedInAt: "2026-12-12T09:00:00.000Z",
  lastUsedAt: "2026-12-12T09:30:00.000Z",
  endsAt: "2026-12-12T10:30:00.000Z",
};

function cardOf(name: string): HTMLElement {
  const item = screen.getByText(name).closest("li");
  if (item === null) throw new Error(`No session card for ${name}`);
  return item;
}

describe("Account › Sessions", () => {
  it("opens from the account menu and lists each device with its details", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${url}`]: () => ({ sessions: [thisLaptop, libraryComputer] }),
    });
    const { user, router } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Account: Anna" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sessions" }));

    expect(await screen.findByRole("heading", { name: "Sessions", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe("/account/sessions");
    const laptop = cardOf("Firefox on Windows");
    expect(within(laptop).getByText("This device")).toBeVisible();
    expect(within(laptop).queryByText("Shared device")).toBeNull();
    expect(within(laptop).getByText("192.168.1.20")).toBeVisible();
    const library = cardOf("Safari on macOS");
    expect(within(library).getByText("Shared device")).toBeVisible();
    expect(within(library).queryByText("This device")).toBeNull();
    expect(within(library).getByText("Unknown")).toBeVisible();
  });

  it("ends another session and lists the sessions again", async () => {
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
    await user.click(
      within(cardOf("Safari on macOS")).getByRole("button", { name: "End session" }),
    );

    await vi.waitFor(() => {
      expect(screen.queryByText("Safari on macOS")).toBeNull();
    });
    expect(screen.getByText("Firefox on Windows")).toBeVisible();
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
      within(cardOf("Safari on macOS")).getByRole("button", { name: "End session" }),
    );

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

    await user.click(await screen.findByRole("button", { name: "End session" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");
  });

  it("ends all sessions once the member confirms, which signs this device out", async () => {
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

    await user.click(await screen.findByRole("button", { name: "End all sessions" }));
    const dialog = await screen.findByRole("dialog", { name: "End all sessions?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(screen.getByRole("button", { name: "End all sessions" }));
    const confirm = await screen.findByRole("dialog", { name: "End all sessions?" });
    await user.click(within(confirm).getByRole("button", { name: "End all sessions" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/sign-in");
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      url,
    ]);
  });

  it("says when the sessions can't be loaded", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(),
      [`GET ${url}`]: () => problem("/problems/internal", 500),
    });
    renderApp("/account/sessions");

    expect(await screen.findByText("Couldn't load your sessions. Try again.")).toBeVisible();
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
