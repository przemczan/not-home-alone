import {
  GIB,
  MIB,
  problemTypes,
  type BackupRetention,
  type BackupStatus,
} from "@nothomealone/contracts";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { problem, renderApp, signedInAs, stubApi } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const url = "/api/v1/settings/backups";
const snapshotsUrl = "/api/v1/settings/backups/snapshots";
const retentionUrl = "/api/v1/settings/backups/retention";
const backupsFolder = "/var/lib/nothomealone/backups";

const status: BackupStatus = {
  installMethod: "script",
  failing: null,
  lastSnapshot: {
    at: "2026-12-12T03:00:00.000Z",
    kind: "daily",
    outcome: "ok",
    reason: null,
    bytes: 3 * GIB,
  },
  nextRunAt: "2026-12-13T03:00:00.000Z",
  snapshots: [
    {
      name: "daily-20261212T030000000Z",
      kind: "daily",
      takenAt: "2026-12-12T03:00:00.000Z",
      path: `${backupsFolder}/daily-20261212T030000000Z`,
      bytes: 3 * GIB,
    },
    {
      name: "pre-restore-20261210T100000000Z",
      kind: "pre-restore",
      takenAt: "2026-12-10T10:00:00.000Z",
      path: `${backupsFolder}/pre-restore-20261210T100000000Z`,
      bytes: 512 * MIB,
    },
  ],
  target: { folder: "/mnt/backup-disk/nothomealone", freeBytes: 800 * GIB },
  lastArchive: { at: "2026-12-12T03:05:00.000Z", outcome: "ok", reason: null },
  dataVolume: { freeBytes: 37 * GIB, reserveBytes: 2 * GIB },
};

const retention: BackupRetention = {
  dailyAndManual: 7,
  preUpdate: 3,
  preRestore: 3,
  archives: 7,
};

function created(body: BackupStatus): Response {
  return new Response(JSON.stringify(body), {
    status: 201,
    headers: { "content-type": "application/json" },
  });
}

function stubBackups(backups: BackupStatus, routes: Parameters<typeof stubApi>[0] = {}) {
  return stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({ modules: [] }),
    [`GET ${url}`]: () => backups,
    [`GET ${retentionUrl}`]: () => retention,
    ...routes,
  });
}

/** The command a CopyField holds. */
function commandIn(field: HTMLElement): string | undefined {
  return field.querySelector("code")?.textContent ?? undefined;
}

function card(name: string): HTMLElement {
  return screen.getByRole("region", { name });
}

describe("Settings › Backups", () => {
  it("lets an admin reach it through the Settings tabs and shows what backups did", async () => {
    stubBackups(status);
    const { user, router } = renderApp("/settings/modules");

    const sections = await screen.findByRole("navigation", { name: "Settings sections" });
    await user.click(within(sections).getByRole("link", { name: "Backups" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/settings/backups");
    await screen.findByText("Last snapshot");
    const onServer = screen.getByRole("region", { name: "On the server" });
    expect(within(onServer).getAllByText(/3 GB/).length).toBeGreaterThan(0);
    expect(within(onServer).getByText("OK")).toBeVisible();
    expect(within(onServer).getByText("Daily")).toBeVisible();
    expect(within(onServer).getByText("Before a restore")).toBeVisible();
    const offServer = card("Off the server");
    expect(within(offServer).getByText("/mnt/backup-disk/nothomealone")).toBeVisible();
    expect(within(offServer).getByText("800 GB")).toBeVisible();
    expect(within(offServer).getByText("OK")).toBeVisible();
    const freeSpace = card("Free space");
    expect(within(freeSpace).getByText("37 GB")).toBeVisible();
    expect(within(freeSpace).getByText("2 GB")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("gives each kept snapshot its restore command to copy, with no restore button", async () => {
    stubBackups(status);
    renderApp("/settings/backups");

    const commands = await screen.findAllByLabelText("Restore command");
    expect(commands.map((field) => commandIn(field))).toEqual([
      `sudo nothomealone restore ${backupsFolder}/daily-20261212T030000000Z`,
      `sudo nothomealone restore ${backupsFolder}/pre-restore-20261210T100000000Z`,
    ]);
    expect(screen.queryByRole("button", { name: /^restore/i })).toBeNull();
  });

  it("gives the docker compose restore commands in a container", async () => {
    stubBackups({ ...status, installMethod: "container" });
    renderApp("/settings/backups");

    const [first] = await screen.findAllByLabelText("Restore command");
    expect(first === undefined ? undefined : commandIn(first)).toBe(
      "docker compose stop nothomealone && " +
        `docker compose run --rm nothomealone nothomealone restore ${backupsFolder}/daily-20261212T030000000Z && ` +
        "docker compose start nothomealone",
    );
  });

  it("shows the failing day and its reason while the daily backup fails", async () => {
    stubBackups({
      ...status,
      failing: { context: "not-mounted", day: "2026-12-12" },
      lastArchive: { at: "2026-12-12T03:05:00.000Z", outcome: "skipped", reason: "not-mounted" },
    });
    renderApp("/settings/backups");

    const alert = await screen.findByText("The daily backup of December 12, 2026 failed");
    expect(alert).toBeVisible();
    expect(
      screen.getByText(/The disk with the folder off the server isn't mounted\./),
    ).toBeVisible();
    const offServer = card("Off the server");
    expect(within(offServer).getByText("Skipped")).toBeVisible();
    expect(within(offServer).getByText("The disk isn't mounted.")).toBeVisible();
  });

  it("says Not set with the backup-target command when no folder is set", async () => {
    stubBackups({ ...status, target: null, lastArchive: null });
    renderApp("/settings/backups");

    await screen.findByText("Not set");
    const offServer = screen.getByRole("region", { name: "Off the server" });
    expect(within(offServer).getByText("Not set")).toBeVisible();
    const command = within(offServer).getByLabelText("Command to set the folder");
    expect(commandIn(command)).toBe("sudo nothomealone backup-target <folder>");
    expect(within(offServer).queryByRole("button", { name: /set|clear/i })).toBeNull();
  });

  it("names the Compose mount and the exec command in a container", async () => {
    stubBackups({ ...status, installMethod: "container", target: null });
    renderApp("/settings/backups");

    await screen.findByText(/optional backup mount from the Compose file/);
    const offServer = screen.getByRole("region", { name: "Off the server" });
    const command = within(offServer).getByLabelText("Command to set the folder");
    expect(commandIn(command)).toBe(
      "docker compose exec nothomealone nothomealone backup-target <folder>",
    );
  });

  it("warns when the data volume's free space is below the reserve", async () => {
    stubBackups({ ...status, dataVolume: { freeBytes: GIB, reserveBytes: 2 * GIB } });
    renderApp("/settings/backups");

    expect(
      await screen.findByText(
        "Free space is below the reserve: uploads are refused until more space is free.",
      ),
    ).toBeVisible();
  });

  it("shows a failed last snapshot with its reason", async () => {
    stubBackups({
      ...status,
      lastSnapshot: {
        at: "2026-12-12T03:00:00.000Z",
        kind: "daily",
        outcome: "failed",
        reason: "The snapshot failed: disk full",
        bytes: null,
      },
      nextRunAt: null,
    });
    renderApp("/settings/backups");

    await screen.findByText("Last snapshot");
    const onServer = screen.getByRole("region", { name: "On the server" });
    expect(within(onServer).getByText("Failed")).toBeVisible();
    expect(within(onServer).getByText("The snapshot failed: disk full")).toBeVisible();
    expect(within(onServer).getByText("Not scheduled")).toBeVisible();
  });

  it("takes a snapshot with Back up now and lists it", async () => {
    const manual = {
      name: "manual-20261213T120000000Z",
      kind: "manual" as const,
      takenAt: "2026-12-13T12:00:00.000Z",
      path: `${backupsFolder}/manual-20261213T120000000Z`,
      bytes: 3 * GIB,
    };
    const calls = stubBackups(status, {
      [`POST ${snapshotsUrl}`]: () =>
        created({ ...status, snapshots: [manual, ...status.snapshots] }),
    });
    const { user } = renderApp("/settings/backups");

    await user.click(await screen.findByRole("button", { name: "Back up now" }));

    expect(await screen.findByText("Snapshot taken.")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(within(card("On the server")).getByText("By hand")).toBeVisible();
    expect(screen.getAllByLabelText("Restore command")).toHaveLength(3);
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it.each([
    [problemTypes.backupBusy, 409, "A backup is already running. Try again once it is done."],
    [problemTypes.backupFailed, 500, "The snapshot failed. The server's log says why."],
  ])("says so when Back up now answers %s", async (type, statusCode, message) => {
    stubBackups(status, { [`POST ${snapshotsUrl}`]: () => problem(type, statusCode) });
    const { user } = renderApp("/settings/backups");

    await user.click(await screen.findByRole("button", { name: "Back up now" }));

    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByRole("button", { name: "Back up now" })).toBeEnabled();
  });

  it("shows the failed snapshot as the last one once Back up now fails", async () => {
    let backups = status;
    stubBackups(status, {
      [`GET ${url}`]: () => backups,
      [`POST ${snapshotsUrl}`]: () => {
        backups = {
          ...status,
          lastSnapshot: {
            at: "2026-12-13T12:00:00.000Z",
            kind: "manual",
            outcome: "failed",
            reason: "The snapshot failed: disk full",
            bytes: null,
          },
        };
        return problem(problemTypes.backupFailed, 500);
      },
    });
    const { user } = renderApp("/settings/backups");

    await user.click(await screen.findByRole("button", { name: "Back up now" }));

    const onServer = card("On the server");
    expect(await within(onServer).findByText("The snapshot failed: disk full")).toBeVisible();
    expect(within(onServer).getByText("Failed")).toBeVisible();
  });

  it("says when the backups can't be loaded", async () => {
    stubBackups(status, { [`GET ${url}`]: () => problem("/problems/internal", 500) });
    renderApp("/settings/backups");

    expect(await screen.findByText("Couldn't load the backups.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  it("saves how many backups are kept", async () => {
    const saved: BackupRetention = { ...retention, dailyAndManual: 14, archives: 2 };
    const calls = stubBackups(status, { [`PUT ${retentionUrl}`]: () => saved });
    const { user } = renderApp("/settings/backups");

    const daily = await screen.findByLabelText("Daily and by hand");
    expect(daily).toHaveValue("7");
    expect(screen.getByLabelText("Before an update")).toHaveValue("3");
    expect(screen.getByLabelText("Before a restore")).toHaveValue("3");
    await user.clear(daily);
    await user.type(daily, "14");
    await user.clear(screen.getByLabelText("Copies"));
    await user.type(screen.getByLabelText("Copies"), "2");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Backups to keep saved.")).toBeVisible();
    expect(calls.filter((call) => call.method === "PUT").map((call) => call.body)).toEqual([saved]);
  });

  it("refuses a count out of range beside its field, sending nothing", async () => {
    const calls = stubBackups(status);
    const { user } = renderApp("/settings/backups");

    const daily = await screen.findByLabelText("Daily and by hand");
    await user.clear(daily);
    await user.type(daily, "0");
    await user.clear(screen.getByLabelText("Copies"));
    await user.type(screen.getByLabelText("Copies"), "31");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(daily).toHaveAccessibleDescription("Enter at least 1.");
    expect(screen.getByLabelText("Copies")).toHaveAccessibleDescription("Enter at most 30.");
    expect(calls.filter((call) => call.method === "PUT")).toEqual([]);
  });
});
