import { problemTypes, type AuditEntry, type SecuritySettings } from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WebSurface } from "./shell/surfaces.ts";
import { problem, renderApp, signedInAs, stubApi, type ApiCall } from "./test-app.tsx";

const annaId = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const benId = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";

const members = {
  members: [
    {
      id: annaId,
      username: "anna",
      displayName: "Anna",
      role: "parent",
      isAdmin: true,
      state: "active",
      colour: "violet",
      customColour: null,
      avatarUrl: null,
      birthday: null,
    },
    {
      id: benId,
      username: "ben",
      displayName: "Ben",
      role: "child",
      isAdmin: false,
      state: "active",
      colour: "pink",
      customColour: null,
      avatarUrl: null,
      birthday: null,
    },
  ],
};

const settings: SecuritySettings = {
  auditRetentionDays: 365,
  signInFailuresPerMinute: 30,
  signInFailuresPerHour: 100,
};

const entryBase = {
  actor: { kind: "member", memberId: annaId },
  targetMemberId: null,
  outcome: "succeeded",
  ip: "192.168.1.20",
  userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0",
} as const;

const switched: AuditEntry = {
  ...entryBase,
  id: "e3",
  at: "2026-12-12T09:30:00.000Z",
  type: "module.switched",
  details: { module: "shopping-list", on: false },
};

const failed: AuditEntry = {
  ...entryBase,
  id: "e2",
  at: "2026-12-12T09:10:00.000Z",
  type: "sign-in.failed",
  actor: { kind: "anonymous", memberId: null },
  targetMemberId: benId,
  outcome: "failed",
  ip: "10.0.0.7",
  details: {},
};

const signedIn: AuditEntry = {
  ...entryBase,
  id: "e1",
  at: "2026-12-11T20:00:00.000Z",
  type: "sign-in.succeeded",
  targetMemberId: annaId,
  details: { sessionId: "5f0c2a1e-7b3d-4e6f-8a9b-0c1d2e3f4a5b", sharedDevice: false },
};

const older: AuditEntry = {
  ...entryBase,
  id: "e0",
  at: "2026-12-01T08:00:00.000Z",
  type: "settings.changed",
  details: { setting: "audit-retention", before: { days: 365 }, after: { days: 90 } },
};

const shoppingList: WebSurface = {
  key: "shopping-list",
  navLabelKey: "shopping-list:name",
  navIcon: "shopping-cart",
  routes: () => [],
};

const url = "/api/v1/audit-log";
const settingsUrl = "/api/v1/settings/security";

/** The timeline's item that holds an element. */
function itemOf(element: HTMLElement): HTMLElement {
  const item = element.closest("li");
  if (item === null) throw new Error("The element is in no list item");
  return item;
}

/** The query of the audit log's calls, in order. */
function auditQueries(calls: readonly ApiCall[]): URLSearchParams[] {
  return calls
    .filter((call) => call.method === "GET" && call.path === url)
    .map((call) => call.query);
}

beforeEach(() => {
  // Only the clock: "Today" and "Yesterday" are read against it, and user events still run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T12:00:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function adminApi(overrides: Record<string, (call: ApiCall) => unknown> = {}) {
  return stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/members": () => members,
    "GET /api/v1/modules": () => ({ modules: [] }),
    [`GET ${settingsUrl}`]: () => settings,
    [`GET ${url}`]: () => ({ entries: [switched, failed, signedIn], nextCursor: null }),
    ...overrides,
  });
}

describe("Settings › Audit log", () => {
  it("is reached through the Settings tabs and shows each event's time, people, outcome, address and device", async () => {
    adminApi();
    const { user, router } = renderApp("/settings/files", [shoppingList]);

    const sections = await screen.findByRole("navigation", { name: "Settings sections" });
    await user.click(within(sections).getByRole("link", { name: "Audit log" }));

    expect(await screen.findByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/audit-log");

    const today = await screen.findByRole("region", { name: "Today" });
    const switchRow = within(itemOf(within(today).getByText("Module switched")));
    expect(switchRow.getByText("Shopping list switched off.")).toBeVisible();
    expect(switchRow.getByText("Succeeded")).toBeVisible();
    expect(switchRow.getByText("By: Anna")).toBeVisible();
    expect(switchRow.getByText("IP: 192.168.1.20")).toBeVisible();
    expect(
      switchRow.getByText("Device: Mozilla/5.0 (X11; Linux x86_64) Firefox/133.0"),
    ).toBeVisible();
    expect(switchRow.getByRole("time")).toHaveAttribute("datetime", switched.at);

    const failedRow = within(itemOf(within(today).getByText("Failed sign-in")));
    expect(failedRow.getByText("Failed")).toBeVisible();
    expect(failedRow.getByText("By: Someone not signed in")).toBeVisible();
    expect(failedRow.getByText("For: Ben")).toBeVisible();
    expect(failedRow.getByText("IP: 10.0.0.7")).toBeVisible();

    const yesterday = screen.getByRole("region", { name: "Yesterday" });
    expect(within(yesterday).getByText("Sign-in")).toBeVisible();
    expect(within(yesterday).getByText("For: Anna")).toBeVisible();
  });

  it("describes an admin reset, a family change and set-up links", async () => {
    const serverCommand = {
      ...entryBase,
      actor: { kind: "server-command", memberId: null },
      ip: null,
      userAgent: null,
    } as const;
    const entries: AuditEntry[] = [
      {
        ...serverCommand,
        id: "r3",
        at: "2026-12-12T11:00:00.000Z",
        type: "admin.reset",
        targetMemberId: annaId,
        details: { reset: ["password", "second-factor"], sessionsEnded: 2 },
      },
      {
        ...entryBase,
        id: "r2",
        at: "2026-12-12T10:50:00.000Z",
        type: "settings.changed",
        details: {
          setting: "family",
          before: { name: null, timeZone: "Europe/Warsaw" },
          after: { name: "Kowalscy", timeZone: "UTC" },
        },
      },
      {
        ...entryBase,
        id: "r2b",
        at: "2026-12-12T10:45:00.000Z",
        type: "settings.changed",
        details: {
          setting: "email",
          before: {
            host: null,
            port: null,
            security: null,
            username: null,
            passwordSet: false,
            senderAddress: null,
            senderName: null,
          },
          after: {
            host: "smtp.example.com",
            port: 587,
            security: "starttls",
            username: "family@example.com",
            passwordSet: true,
            senderAddress: "family@example.com",
            senderName: null,
          },
          passwordChanged: true,
        },
      },
      {
        ...entryBase,
        id: "r2c",
        at: "2026-12-12T10:42:00.000Z",
        type: "settings.changed",
        details: {
          setting: "files-folder",
          before: { folder: "/var/lib/nothomealone" },
          after: { folder: "/mnt/family/files" },
        },
      },
      {
        ...serverCommand,
        id: "r1",
        at: "2026-12-12T10:40:00.000Z",
        type: "setup-link.issued",
        details: {
          purpose: "first-admin",
          reason: "first-admin",
          expiresAt: "2026-12-13T10:40:00.000Z",
        },
      },
      {
        ...entryBase,
        id: "r0",
        at: "2026-12-12T10:30:00.000Z",
        type: "setup-link.used",
        targetMemberId: annaId,
        details: { purpose: "admin-reset" },
      },
    ];
    adminApi({ [`GET ${url}`]: () => ({ entries, nextCursor: null }) });
    renderApp("/settings/audit-log");

    const today = await screen.findByRole("region", { name: "Today" });
    const resetRow = within(itemOf(within(today).getByText("Admin reset")));
    expect(resetRow.getByText("Reset: password, second factor. 2 sessions ended.")).toBeVisible();
    expect(resetRow.getByText("By: Server command")).toBeVisible();
    expect(resetRow.getByText("For: Anna")).toBeVisible();

    expect(
      within(today).getByText("Family: name none → Kowalscy, time zone Europe/Warsaw → UTC."),
    ).toBeVisible();
    expect(
      within(today).getByText(
        "Email: mail server off → smtp.example.com:587, password not set → set (new password).",
      ),
    ).toBeVisible();
    expect(
      within(today).getByText("Files folder: /var/lib/nothomealone → /mnt/family/files."),
    ).toBeVisible();
    const issuedRow = within(itemOf(within(today).getByText("Set-up link issued")));
    expect(issuedRow.getByText(/^For the first admin\. Expires /)).toBeVisible();
    const usedRow = within(itemOf(within(today).getByText("Set-up link used")));
    expect(usedRow.getByText("For an admin reset on the server.")).toBeVisible();

    const event = screen.getByLabelText("Event");
    expect(within(event).getByRole("option", { name: "Admin reset" })).toHaveValue(
      "type:admin.reset",
    );
  });

  it("describes an update asked for and its result", async () => {
    const entries: AuditEntry[] = [
      {
        ...entryBase,
        id: "u1",
        at: "2026-12-12T11:00:00.000Z",
        type: "update.finished",
        outcome: "failed",
        ip: null,
        userAgent: null,
        details: {
          fromVersion: "1.2.0",
          toVersion: "1.3.0",
          result: "rolled-back",
          reason: "unhealthy",
        },
      },
      {
        ...entryBase,
        id: "u0",
        at: "2026-12-12T10:55:00.000Z",
        type: "update.requested",
        details: { fromVersion: "1.2.0", toVersion: "1.3.0" },
      },
    ];
    adminApi({ [`GET ${url}`]: () => ({ entries, nextCursor: null }) });
    renderApp("/settings/audit-log");

    const today = await screen.findByRole("region", { name: "Today" });
    const finishedRow = within(itemOf(within(today).getByText("Update finished")));
    expect(
      finishedRow.getByText(
        "From 1.2.0 to 1.3.0. Rolled back to 1.2.0. The new release didn't pass its health check.",
      ),
    ).toBeVisible();
    const requestedRow = within(itemOf(within(today).getByText("Update requested")));
    expect(requestedRow.getByText("From 1.2.0 to 1.3.0.")).toBeVisible();
    expect(requestedRow.getByText("By: Anna")).toBeVisible();

    const event = screen.getByLabelText("Event");
    expect(within(event).getByRole("option", { name: "All updates" })).toHaveValue("area:update");
  });

  it("describes the native app's sign-ins by their link and method, never a code", async () => {
    const entries: AuditEntry[] = [
      {
        ...entryBase,
        id: "a2",
        at: "2026-12-12T11:02:00.000Z",
        type: "app-sign-in.code-reused",
        actor: { kind: "anonymous", memberId: null },
        targetMemberId: annaId,
        outcome: "refused",
        details: { sessionId: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d" },
      },
      {
        ...entryBase,
        id: "a1",
        at: "2026-12-12T11:01:00.000Z",
        type: "sign-in.succeeded",
        targetMemberId: annaId,
        details: {
          sessionId: "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
          sharedDevice: false,
          method: "app-code",
        },
      },
      {
        ...entryBase,
        id: "a0",
        at: "2026-12-12T11:00:00.000Z",
        type: "app-sign-in.code-issued",
        targetMemberId: annaId,
        details: { redirectUri: "nothomealone://sign-in" },
      },
    ];
    adminApi({ [`GET ${url}`]: () => ({ entries, nextCursor: null }) });
    renderApp("/settings/audit-log");

    const today = await screen.findByRole("region", { name: "Today" });
    const issued = within(itemOf(within(today).getByText("App sign-in code issued")));
    expect(issued.getByText("Sent to the app link nothomealone://sign-in.")).toBeVisible();
    const signedInRow = within(itemOf(within(today).getByText("Sign-in")));
    expect(signedInRow.getByText("In the NotHomeAlone app.")).toBeVisible();
    const reused = within(itemOf(within(today).getByText("App sign-in code used again")));
    expect(
      reused.getByText("The code may have leaked, so the app session it started was ended."),
    ).toBeVisible();

    const event = screen.getByLabelText("Event");
    expect(within(event).getByRole("option", { name: "All app sign-in events" })).toHaveValue(
      "area:app-sign-in",
    );
  });

  it("describes a member's permissions changed, each module before and after", async () => {
    const entries: AuditEntry[] = [
      {
        ...entryBase,
        id: "p0",
        at: "2026-12-12T10:00:00.000Z",
        type: "member.permissions-changed",
        targetMemberId: benId,
        details: {
          changes: [
            { module: "shopping-list", before: "edit", after: "none" },
            { module: "calendar", before: "view", after: "edit" },
          ],
        },
      },
    ];
    adminApi({ [`GET ${url}`]: () => ({ entries, nextCursor: null }) });
    renderApp("/settings/audit-log", [shoppingList]);

    const today = await screen.findByRole("region", { name: "Today" });
    const row = within(itemOf(within(today).getByText("Permissions changed")));
    expect(
      row.getByText("Permissions: Shopping list edit → none; calendar view → edit."),
    ).toBeVisible();
    expect(row.getByText("By: Anna")).toBeVisible();
    expect(row.getByText("For: Ben")).toBeVisible();
  });

  it("describes an email's confirmation, never its address", async () => {
    const entries: AuditEntry[] = [
      {
        ...entryBase,
        id: "m2",
        at: "2026-12-12T10:10:00.000Z",
        type: "member.email-changed",
        targetMemberId: annaId,
        details: { change: "added", via: "linked-account" },
      },
      {
        ...entryBase,
        id: "m1",
        at: "2026-12-12T10:05:00.000Z",
        type: "member.email-confirmation-requested",
        targetMemberId: annaId,
        details: { sent: false },
      },
      {
        ...entryBase,
        id: "m0",
        at: "2026-12-12T10:00:00.000Z",
        type: "member.email-confirmation-requested",
        targetMemberId: annaId,
        details: { sent: true },
      },
    ];
    adminApi({ [`GET ${url}`]: () => ({ entries, nextCursor: null }) });
    renderApp("/settings/audit-log");

    const today = await screen.findByRole("region", { name: "Today" });
    expect(
      within(itemOf(within(today).getByText("Email changed"))).getByText(
        "Email added. Confirmed as a linked account's verified email.",
      ),
    ).toBeVisible();
    const requests = within(today)
      .getAllByText("Email confirmation requested")
      .map((title) => within(itemOf(title)));
    expect(requests).toHaveLength(2);
    expect(requests[0]?.getByText("No confirmation link was sent.")).toBeVisible();
    expect(requests[1]?.getByText("Confirmation link sent.")).toBeVisible();
  });

  it("describes a member removed, under their name marked removed", async () => {
    const entries: AuditEntry[] = [
      {
        ...entryBase,
        id: "r1",
        at: "2026-12-12T10:30:00.000Z",
        type: "member.removed",
        targetMemberId: benId,
        details: { by: "manager", sessionsEnded: 2, filesRemoved: 1 },
      },
      {
        ...entryBase,
        id: "r0",
        at: "2026-12-12T10:00:00.000Z",
        type: "member.removed",
        actor: { kind: "member", memberId: benId },
        targetMemberId: benId,
        details: { by: "self", sessionsEnded: 1, filesRemoved: 0 },
      },
    ];
    const removedBen = { ...members.members[1], username: `removed:${benId}`, state: "removed" };
    adminApi({
      "GET /api/v1/members": () => ({ members: [members.members[0], removedBen] }),
      [`GET ${url}`]: () => ({ entries, nextCursor: null }),
    });
    renderApp("/settings/audit-log", [shoppingList]);

    const today = await screen.findByRole("region", { name: "Today" });
    const [byManager, bySelf] = within(today).getAllByText("Member removed").map(itemOf);
    const removed = within(byManager!);
    expect(
      removed.getByText("Removed from the family. 2 sessions ended. 1 private file deleted."),
    ).toBeVisible();
    expect(removed.getByText("By: Anna")).toBeVisible();
    expect(await removed.findByText("For: Ben (removed)")).toBeVisible();
    const left = within(bySelf!);
    expect(
      left.getByText("They deleted their own account. 1 session ended. 0 private files deleted."),
    ).toBeVisible();
    expect(left.getByText("By: Ben (removed)")).toBeVisible();
  });

  it("asks the server again with each filter, From and To as whole local days", async () => {
    const calls = adminApi();
    const { user } = renderApp("/settings/audit-log");
    await screen.findByRole("region", { name: "Today" });

    await user.selectOptions(screen.getByLabelText("Event"), "All sign-in events");
    await waitFor(() => {
      expect(auditQueries(calls).at(-1)?.get("area")).toBe("sign-in");
    });

    await user.selectOptions(screen.getByLabelText("Event"), "Failed sign-in");
    await user.selectOptions(screen.getByLabelText("Member"), "Ben");
    await user.selectOptions(screen.getByLabelText("Outcome"), "Failed");
    await user.type(screen.getByLabelText("From"), "2026-12-01");
    await user.type(screen.getByLabelText("To"), "2026-12-12");

    await waitFor(() => {
      const query = auditQueries(calls).at(-1);
      expect(query === undefined ? undefined : Object.fromEntries(query)).toEqual({
        type: "sign-in.failed",
        memberId: benId,
        outcome: "failed",
        from: new Date(2026, 11, 1).toISOString(),
        to: new Date(2026, 11, 13).toISOString(),
      });
    });

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => {
      expect([...(auditQueries(calls).at(-1) ?? [])]).toEqual([]);
    });
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });

  it("says when the To day is before the From day, and keeps the last filters", async () => {
    const calls = adminApi();
    const { user } = renderApp("/settings/audit-log");
    await screen.findByRole("region", { name: "Today" });

    await user.type(screen.getByLabelText("From"), "2026-12-10");
    await user.type(screen.getByLabelText("To"), "2026-12-01");

    expect(screen.getByLabelText("To")).toHaveAccessibleDescription(
      "Pick a day on or after the From day.",
    );
    expect(auditQueries(calls).some((query) => query.has("to"))).toBe(false);
  });

  it("loads older events with the cursor and adds them under the newer ones", async () => {
    const calls = adminApi({
      [`GET ${url}`]: (call) =>
        call.query.get("cursor") === "page-2"
          ? { entries: [older], nextCursor: null }
          : { entries: [switched], nextCursor: "page-2" },
    });
    const { user } = renderApp("/settings/audit-log", [shoppingList]);

    await user.click(await screen.findByRole("button", { name: "Load older events" }));

    expect(await screen.findByText("Audit log retention: 365 → 90 days.")).toBeVisible();
    expect(screen.getByText("Shopping list switched off.")).toBeVisible();
    expect(auditQueries(calls).at(-1)?.get("cursor")).toBe("page-2");
    expect(screen.queryByRole("button", { name: "Load older events" })).toBeNull();
  });

  it("says when no event matches", async () => {
    adminApi({ [`GET ${url}`]: () => ({ entries: [], nextCursor: null }) });
    const { user } = renderApp("/settings/audit-log");

    expect(await screen.findByText("No events yet.")).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Outcome"), "Refused");
    expect(await screen.findByText("No events match these filters.")).toBeVisible();
  });

  it("says when the audit log can't be loaded", async () => {
    adminApi({ [`GET ${url}`]: () => problem("/problems/internal", 500) });
    renderApp("/settings/audit-log");

    expect(await screen.findByText("Couldn't load the audit log. Try again.")).toBeVisible();
  });

  it("says when the retention can't be loaded, and loads it on Try again", async () => {
    let failing = true;
    adminApi({
      [`GET ${settingsUrl}`]: () => (failing ? problem("/problems/internal", 500) : settings),
    });
    const { user } = renderApp("/settings/audit-log");

    expect(await screen.findByText("Couldn't load the retention setting.")).toBeVisible();
    failing = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByLabelText("Keep entries for")).toHaveValue("365");
  });

  it("saves the retention with the sign-in limits as they are", async () => {
    const calls = adminApi({
      [`PUT ${settingsUrl}`]: () => ({ ...settings, auditRetentionDays: 90 }),
    });
    const { user } = renderApp("/settings/audit-log");

    const days = await screen.findByLabelText("Keep entries for");
    expect(days).toHaveValue("365");
    await user.clear(days);
    await user.type(days, "90");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Retention saved.")).toBeVisible();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({
      auditRetentionDays: 90,
      signInFailuresPerMinute: 30,
      signInFailuresPerHour: 100,
    });
  });

  it.each([
    ["abc", "Enter a whole number of days."],
    ["29", "Enter at least 30 days."],
    ["3651", "Enter at most 3650 days."],
  ])("refuses a retention of %j, sending nothing", async (value, message) => {
    const calls = adminApi();
    const { user } = renderApp("/settings/audit-log");

    const days = await screen.findByLabelText("Keep entries for");
    await user.clear(days);
    await user.type(days, value);
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(days).toHaveAttribute("aria-invalid", "true");
    expect(days).toHaveAccessibleDescription(message);
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("asks for the password when the server wants a recent sign-in, then saves", async () => {
    let confirmed = false;
    const calls = adminApi({
      "POST /api/v1/session/confirm": () => {
        confirmed = true;
        return signedInAs();
      },
      [`PUT ${settingsUrl}`]: () =>
        confirmed ? settings : problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/audit-log");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.type(within(dialog).getByLabelText("Password"), "correct horse battery");
    await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

    expect(await screen.findByText("Retention saved.")).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT")).toHaveLength(2);
  });

  it("says when the password isn't confirmed", async () => {
    adminApi({
      [`PUT ${settingsUrl}`]: () => problem(problemTypes.recentSignInRequired, 403),
    });
    const { user } = renderApp("/settings/audit-log");

    await user.click(await screen.findByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Confirm your password" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(
      await screen.findByText("Confirm your password to change the security settings."),
    ).toBeVisible();
  });

  it("is not available to a member who isn't an admin", async () => {
    const calls = adminApi({ "GET /api/v1/session": () => signedInAs({ isAdmin: false }) });
    renderApp("/settings/audit-log");

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeVisible();
    expect(calls.some((call) => call.path === url || call.path === settingsUrl)).toBe(false);
  });
});
