import { describe, expect, it } from "vitest";
import { backupTargetCommand, restoreCommand } from "./backup-commands.ts";

const snapshot = "/var/lib/nothomealone/backups/manual-20261212T143500123Z";

describe("restoreCommand", () => {
  it("runs the restore with sudo for a script install", () => {
    expect(restoreCommand("script", snapshot)).toBe(`sudo nothomealone restore ${snapshot}`);
  });

  it("stops the service around a one-off container in a container install", () => {
    expect(restoreCommand("container", snapshot)).toBe(
      "docker compose stop nothomealone && " +
        `docker compose run --rm nothomealone nothomealone restore ${snapshot} && ` +
        "docker compose start nothomealone",
    );
  });

  it("quotes a path the shell would split", () => {
    expect(restoreCommand("script", "/srv/family's data/backups/daily-1")).toBe(
      String.raw`sudo nothomealone restore '/srv/family'\''s data/backups/daily-1'`,
    );
  });
});

describe("backupTargetCommand", () => {
  it("runs backup-target with sudo for a script install", () => {
    expect(backupTargetCommand("script")).toBe("sudo nothomealone backup-target <folder>");
  });

  it("runs backup-target in the running container", () => {
    expect(backupTargetCommand("container")).toBe(
      "docker compose exec nothomealone nothomealone backup-target <folder>",
    );
  });
});
