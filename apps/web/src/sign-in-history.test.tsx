import type { AuditEntry } from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

beforeEach(() => {
  // Only the clock, so the day headings don't depend on when the tests run.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-13T10:00:00.000Z") });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const benId = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const ben = {
  id: benId,
  username: "ben",
  displayName: "Ben",
  isAdmin: false,
  role: "child",
} as const;

const signedIn: AuditEntry = {
  id: "s2",
  at: "2026-12-10T18:00:00.000Z",
  type: "sign-in.succeeded",
  actor: { kind: "member", memberId: benId },
  targetMemberId: benId,
  outcome: "succeeded",
  ip: "192.168.1.30",
  userAgent: "Mozilla/5.0 (iPhone) Safari/605.1.15",
  details: { sessionId: "5f0c2a1e-7b3d-4e6f-8a9b-0c1d2e3f4a5b", sharedDevice: false },
};

const failed: AuditEntry = {
  id: "s1",
  at: "2026-12-10T17:59:00.000Z",
  type: "sign-in.failed",
  actor: { kind: "anonymous", memberId: null },
  targetMemberId: benId,
  outcome: "failed",
  ip: "192.168.1.30",
  userAgent: null,
  details: {},
};

const signedOut: AuditEntry = {
  id: "s0",
  at: "2026-12-01T07:00:00.000Z",
  type: "sign-out",
  actor: { kind: "member", memberId: benId },
  targetMemberId: benId,
  outcome: "succeeded",
  ip: "192.168.1.31",
  userAgent: "Firefox/133.0",
  details: {},
};

const url = "/api/v1/account/sign-ins";

/** A day's heading as the list writes it in English, such as "Thu, Dec 10". */
function dayHeading(iso: string): string {
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

describe("Account › Sign-in history", () => {
  it("opens from the account menu and lists the member's own sign-ins, newest first", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(ben),
      "GET /api/v1/modules": () => ({ modules: [] }),
      [`GET ${url}`]: () => ({ entries: [signedIn, failed], nextCursor: null }),
    });
    const { user, router } = renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Account: Ben" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign-in history" }));

    expect(await screen.findByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    expect(screen.getByRole("link", { name: "Sign-in history" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(router.state.location.pathname).toBe("/account/sign-ins");

    // Grouped by the day they happened on, under its heading.
    const day = await screen.findByRole("region", { name: dayHeading(signedIn.at) });
    const [newest, next] = within(day)
      .getAllByRole("listitem")
      .map((item) => within(item));
    if (newest === undefined || next === undefined) throw new Error("Expected two entries");
    expect(newest.getByText("Sign-in")).toBeVisible();
    expect(newest.getByText("Succeeded")).toBeVisible();
    expect(newest.getByText("Device: Mozilla/5.0 (iPhone) Safari/605.1.15")).toBeVisible();
    expect(next.getByText("Failed sign-in")).toBeVisible();
    expect(next.getByText("Failed")).toBeVisible();
    expect(next.getByText("IP: 192.168.1.30")).toBeVisible();
    // Every entry is the member's own: who did it and to whom isn't shown.
    expect(screen.queryByText(/^By: /)).toBeNull();
    expect(screen.queryByText(/^For: /)).toBeNull();
  });

  it("loads older sign-ins with the cursor", async () => {
    const calls = stubApi({
      "GET /api/v1/session": () => signedInAs(ben),
      [`GET ${url}`]: (call) =>
        call.query.get("cursor") === "next"
          ? { entries: [signedOut], nextCursor: null }
          : { entries: [signedIn], nextCursor: "next" },
    });
    const { user } = renderApp("/account/sign-ins");

    await user.click(await screen.findByRole("button", { name: "Load older events" }));

    expect(await screen.findByText("Sign-out")).toBeVisible();
    expect(screen.getByText("Sign-in")).toBeVisible();
    expect(
      calls.filter((call) => call.path === url).map((call) => call.query.get("cursor")),
    ).toEqual([null, "next"]);
    expect(screen.queryByRole("button", { name: "Load older events" })).toBeNull();
  });

  it("says when there is nothing yet", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(ben),
      [`GET ${url}`]: () => ({ entries: [], nextCursor: null }),
    });
    renderApp("/account/sign-ins");

    expect(await screen.findByText("No sign-ins yet")).toBeVisible();
    expect(screen.getByText("Your sign-ins and sign-outs show here.")).toBeVisible();
  });

  it("says when the history can't be loaded", async () => {
    stubApi({
      "GET /api/v1/session": () => signedInAs(ben),
      [`GET ${url}`]: () => problem("/problems/internal", 500),
    });
    renderApp("/account/sign-ins");

    expect(await screen.findByText("Your sign-in history couldn't be loaded.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
