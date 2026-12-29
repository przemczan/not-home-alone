import { chmodSync, cpSync, mkdirSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  answer,
  clearShimLog,
  listTree,
  makeRelease,
  newSandbox,
  runScript,
  shimLog,
  type Sandbox,
} from "./harness.ts";
import {
  exists,
  expectRefused,
  firstInstall,
  install,
  installVersion,
  lineIndex,
  linkOf,
  readBytes,
  readText,
  unattended,
} from "./steps.ts";

const snapshot = "/var/lib/nothomealone/backups/pre-update-20261213T101500000Z";

describe("an upgrade", () => {
  let sandbox: Sandbox;

  beforeEach(() => {
    sandbox = newSandbox();
  });

  afterEach(() => {
    sandbox.remove();
  });

  /** The release folders in /opt/nothomealone, dot-folders too. */
  const releases = () => readdirSync(join(sandbox.root, "opt/nothomealone")).toSorted();

  /** Leaves an older release as an upgrade from it does, without running that upgrade. */
  const putPrevious = (version: string) => {
    const folder = join(sandbox.root, "opt/nothomealone");
    cpSync(makeRelease(sandbox, { version }), join(folder, version), { recursive: true });
    symlinkSync(version, join(folder, "previous"));
  };

  it("keeps config.env and the secret key byte for byte", () => {
    firstInstall(sandbox);
    const config = readBytes(sandbox, "etc/nothomealone/config.env");
    const key = readBytes(sandbox, "etc/nothomealone/credentials/secret.key");

    installVersion(sandbox, "2.0.0", ["--yes"]);

    expect(readBytes(sandbox, "etc/nothomealone/config.env")).toEqual(config);
    expect(readBytes(sandbox, "etc/nothomealone/credentials/secret.key")).toEqual(key);
  });

  it("stops, snapshots with the old release, swaps and starts, in that order", () => {
    firstInstall(sandbox);
    clearShimLog(sandbox);
    // The stub node logs which release it really is, through the current link it was called by.
    answer(sandbox, "node", 'echo "node is $(readlink -f "$1")" >> "$SHIM_LOG"');

    const { ran } = installVersion(sandbox, "2.0.0", ["--yes"]);

    const log = shimLog(sandbox);
    const stop = lineIndex(log, "systemctl stop nothomealone.service");
    const backup = lineIndex(log, "systemd-run", stop);
    expect(log[backup]).toMatch(/ dist\/cli\.js backup --pre-update$/);
    expect(log[backup + 2]).toBe(
      `node is ${join(sandbox.root, "opt/nothomealone/1.0.0/node/bin/node")}`,
    );
    const start = lineIndex(log, "systemctl start nothomealone.service", backup);
    expect(log[start + 2]).toBe(
      `node is ${join(sandbox.root, "opt/nothomealone/2.0.0/node/bin/node")}`,
    );
    expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("2.0.0");
    expect(linkOf(sandbox, "opt/nothomealone/previous")).toBe("1.0.0");
    expect(ran.stdout).toContain(snapshot);
    expect(ran.stdout).toContain("Updated from 1.0.0");
    expect(ran.stdout).not.toContain("first-admin-token");
  });

  it("keeps only current and previous after three versions", () => {
    firstInstall(sandbox);
    putPrevious("0.9.0");

    installVersion(sandbox, "2.0.0", ["--yes"]);

    expect(releases()).toEqual(["1.0.0", "2.0.0", "current", "previous"]);
    expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("2.0.0");
    expect(linkOf(sandbox, "opt/nothomealone/previous")).toBe("1.0.0");
  });

  it("removes a stale half-made copy", () => {
    firstInstall(sandbox);
    mkdirSync(join(sandbox.root, "opt/nothomealone/.9.9.9.partial/server"), { recursive: true });

    installVersion(sandbox, "2.0.0", ["--yes"]);

    expect(releases()).toEqual(["1.0.0", "2.0.0", "current", "previous"]);
  });

  it("reinstalls the same version over itself", () => {
    firstInstall(sandbox);
    writeFileSync(join(sandbox.root, "opt/nothomealone/1.0.0/stray"), "left over\n");

    installVersion(sandbox, "1.0.0", ["--yes"]);

    expect(releases()).toEqual(["1.0.0", "current"]);
    expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.0.0");
    expect(exists(sandbox, "opt/nothomealone/1.0.0/stray")).toBe(false);
  });

  it("rolls back by running the previous release's own installer, with no copy", () => {
    installVersion(sandbox, "2.0.0");
    putPrevious("1.0.0");

    const ran = runScript(
      sandbox,
      join(sandbox.root, "opt/nothomealone/1.0.0/installer/install.sh"),
      ["--yes"],
    );

    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stdout).toContain("Using /opt/nothomealone/1.0.0 as it is");
    expect(ran.stdout).not.toContain("Copying release");
    expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.0.0");
    expect(linkOf(sandbox, "opt/nothomealone/previous")).toBe("2.0.0");
    expect(releases()).toEqual(["1.0.0", "2.0.0", "current", "previous"]);
  });

  it("fails the audit when a file of the release in place is group-writable", () => {
    firstInstall(sandbox);
    chmodSync(join(sandbox.root, "opt/nothomealone/1.0.0/server/dist/main.js"), 0o664);

    const ran = runScript(
      sandbox,
      join(sandbox.root, "opt/nothomealone/1.0.0/installer/install.sh"),
      ["--yes"],
    );

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(
      "/opt/nothomealone/1.0.0/server/dist/main.js is writable by its group or others.",
    );
  });

  it("removes a unit the release no longer ships, and keeps drop-in folders", () => {
    installVersion(sandbox, {
      version: "1.0.0",
      extraFiles: {
        "deploy/systemd/nothomealone-extra.service": "[Service]\nExecStart=/bin/true\n",
      },
    });
    expect(exists(sandbox, "etc/systemd/system/nothomealone-extra.service")).toBe(true);
    mkdirSync(join(sandbox.root, "etc/systemd/system/nothomealone.service.d"));
    writeFileSync(
      join(sandbox.root, "etc/systemd/system/nothomealone.service.d/backup-target.conf"),
      "[Service]\nReadWritePaths=/mnt/backup\n",
    );

    installVersion(sandbox, "2.0.0", ["--yes"]);

    expect(exists(sandbox, "etc/systemd/system/nothomealone-extra.service")).toBe(false);
    expect(exists(sandbox, "etc/systemd/system/nothomealone.service")).toBe(true);
    expect(
      readText(sandbox, "etc/systemd/system/nothomealone.service.d/backup-target.conf"),
    ).toContain("/mnt/backup");
  });

  it("copies the key an install by hand left in the data folder, and leaves it there", () => {
    const manualKey = Buffer.alloc(32, 7);
    mkdirSync(join(sandbox.root, "var/lib/nothomealone"), { recursive: true });
    writeFileSync(join(sandbox.root, "var/lib/nothomealone/secret.key"), manualKey);

    firstInstall(sandbox);

    expect(readBytes(sandbox, "etc/nothomealone/credentials/secret.key")).toEqual(manualKey);
    expect(readBytes(sandbox, "var/lib/nothomealone/secret.key")).toEqual(manualKey);
  });

  it("makes a new key when the data folder's key isn't 32 bytes", () => {
    mkdirSync(join(sandbox.root, "var/lib/nothomealone"), { recursive: true });
    writeFileSync(join(sandbox.root, "var/lib/nothomealone/secret.key"), "short");

    firstInstall(sandbox);

    const key = readBytes(sandbox, "etc/nothomealone/credentials/secret.key");
    expect(key).toHaveLength(32);
    expect(key.toString()).not.toContain("short");
  });

  it("never overwrites a credential that is there", () => {
    const existing = Buffer.alloc(32, 9);
    mkdirSync(join(sandbox.root, "etc/nothomealone/credentials"), { recursive: true });
    writeFileSync(join(sandbox.root, "etc/nothomealone/credentials/secret.key"), existing, {
      mode: 0o600,
    });

    firstInstall(sandbox);

    expect(readBytes(sandbox, "etc/nothomealone/credentials/secret.key")).toEqual(existing);
  });

  describe("to an older version", () => {
    beforeEach(() => {
      installVersion(sandbox, "2.0.0");
    });

    it("goes on when the admin answers yes", () => {
      const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), [], { tty: ["y"] });

      expect(ran.status, ran.stderr).toBe(0);
      expect(ran.stderr).toContain("may already be migrated past what 1.0.0 knows");
      expect(ran.stderr).toContain("run this installer again with --apply-update");
      expect(ran.stderr).toContain("Go back from 2.0.0 to 1.0.0? [y/N]");
      expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.0.0");
    });

    it.each([
      ["answers no", ["n"]],
      ["presses enter", [""]],
      ["has no terminal", null],
    ])("changes nothing when the admin %s", (_name, tty) => {
      const release = makeRelease(sandbox, { version: "1.0.0" });
      const before = listTree(sandbox.root);
      clearShimLog(sandbox);

      const ran = install(sandbox, release, [], { tty });

      expectRefused(sandbox, before, ran);
      expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("2.0.0");
      expect(shimLog(sandbox).some((line) => line.startsWith("systemctl stop"))).toBe(false);
    });

    it("doesn't ask with --yes", () => {
      const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), ["--yes"]);

      expect(ran.status, ran.stderr).toBe(0);
      expect(ran.stderr).not.toContain("[y/N]");
      expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.0.0");
    });
  });

  describe("with a pre-release", () => {
    it("takes 1.0.0-rc.1 as older than 1.0.0", () => {
      installVersion(sandbox, "1.0.0");

      const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0-rc.1" }), [], {
        tty: null,
      });

      expect(ran.status).toBe(1);
      expect(ran.stderr).toContain("no terminal to confirm going back to 1.0.0-rc.1");
    });

    it("takes 1.0.0-beta.10 as newer than 1.0.0-beta.9, and doesn't ask", () => {
      installVersion(sandbox, "1.0.0-beta.9");

      const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0-beta.10" }), [], {
        tty: null,
      });

      expect(ran.status, ran.stderr).toBe(0);
      expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.0.0-beta.10");
    });

    it("names the beta in the warning when going back from one, and still asks", () => {
      installVersion(sandbox, "2.1.0-beta.1");

      const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), [], { tty: ["n"] });

      expect(ran.status).toBe(1);
      expect(ran.stderr).toContain(
        "2.1.0-beta.1 is a pre-release, and a database that ran a beta may hold changes no older release knows.",
      );
      expect(ran.stderr).toContain("Go back from 2.1.0-beta.1 to 2.0.0? [y/N]");
      expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("2.1.0-beta.1");
    });
  });

  describe("with a development build", () => {
    it("takes 1.25.1-dev+<sha> as newer than 1.25.0, and doesn't ask", () => {
      installVersion(sandbox, "1.25.0");

      const ran = install(sandbox, makeRelease(sandbox, { version: "1.25.1-dev+abc1234" }), [], {
        tty: null,
      });

      expect(ran.status, ran.stderr).toBe(0);
      expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.25.1-dev+abc1234");
    });

    it("takes 1.25.0 as older than 1.25.1-dev+<sha>, and asks", () => {
      installVersion(sandbox, "1.25.1-dev+abc1234");

      const ran = install(sandbox, makeRelease(sandbox, { version: "1.25.0" }), [], { tty: null });

      expect(ran.status).toBe(1);
      expect(ran.stderr).toContain("no terminal to confirm going back to 1.25.0");
    });
  });

  describe("with --apply-update", () => {
    it("swaps and reloads, and never asks, stops, starts or backs up", () => {
      firstInstall(sandbox);
      clearShimLog(sandbox);

      const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--apply-update"], {
        tty: null,
      });

      expect(ran.status, ran.stderr).toBe(0);
      const log = shimLog(sandbox);
      lineIndex(log, "systemctl daemon-reload");
      lineIndex(log, "systemd-analyze security");
      for (const call of [
        "systemctl stop",
        "systemctl start",
        "systemctl enable",
        "systemd-run",
        "node",
        "caddy",
      ]) {
        expect(log.filter((line) => line.startsWith(call))).toEqual([]);
      }
      expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("2.0.0");
      expect(linkOf(sandbox, "opt/nothomealone/previous")).toBe("1.0.0");
      expect(ran.stdout).not.toContain("first-admin-token");
    });

    it("goes back to an older version without asking", () => {
      installVersion(sandbox, "2.0.0");

      const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), ["--apply-update"], {
        tty: null,
      });

      expect(ran.status, ran.stderr).toBe(0);
      expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.0.0");
    });

    it("refuses a system with nothing installed, changing nothing", () => {
      const release = makeRelease(sandbox, { version: "1.0.0" });
      const before = listTree(sandbox.root);

      const ran = install(sandbox, release, ["--apply-update"]);

      expectRefused(sandbox, before, ran);
      expect(ran.stderr).toContain("--apply-update only updates an install");
    });
  });

  it("ignores --public-origin and --language with a warning", () => {
    firstInstall(sandbox);
    const config = readText(sandbox, "etc/nothomealone/config.env");

    const { ran } = installVersion(sandbox, "2.0.0", [
      "--yes",
      "--public-origin",
      "https://other.example.org",
      "--language",
      "en",
    ]);

    expect(ran.stderr).toContain("ignored now: change them in /etc/nothomealone/config.env");
    expect(readText(sandbox, "etc/nothomealone/config.env")).toBe(config);
  });

  it("goes on without a snapshot when the old release doesn't know --pre-update", () => {
    firstInstall(sandbox);
    answer(sandbox, "node", '[[ " $* " == *" backup --pre-update "* ]] && exit 2');

    const { ran } = installVersion(sandbox, "2.0.0", ["--yes"]);

    expect(ran.stderr).toContain("1.0.0 can't take a snapshot before an update");
    expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("2.0.0");
  });

  it("starts the old release again and changes nothing when the snapshot fails", () => {
    firstInstall(sandbox);
    clearShimLog(sandbox);
    answer(sandbox, "node", '[[ " $* " == *" backup --pre-update "* ]] && exit 1');

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--yes"]);

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("nothing was updated and 1.0.0 is started again");
    const log = shimLog(sandbox);
    lineIndex(log, "systemctl start nothomealone.service", lineIndex(log, "systemctl stop"));
    expect(releases()).toEqual(["1.0.0", "current"]);
    expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.0.0");
  });

  it("refuses a database the releases don't both know before stopping anything", () => {
    installVersion(sandbox, {
      version: "1.0.0",
      extraFiles: { "server/drizzle/meta/_journal.json": '{ "entries": [] }\n' },
    });
    const before = listTree(sandbox.root);
    clearShimLog(sandbox);
    answer(
      sandbox,
      "node",
      `[[ " $* " == *" dist/cli.js check-migrations "* ]] && { echo "migrations-missing: 0061_places. Nothing was changed and the service keeps running." >&2; exit 3; }`,
    );

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--yes"]);

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("migrations-missing: 0061_places");
    expect(ran.stderr).toContain("nothing was updated and 1.0.0 keeps running");
    const log = shimLog(sandbox);
    expect(log[lineIndex(log, "systemd-run")]).toContain(
      "/opt/nothomealone/.2.0.0.partial/node/bin/node --disable-proto=delete dist/cli.js check-migrations --running-journal /opt/nothomealone/current/server/drizzle/meta/_journal.json",
    );
    expect(
      log.filter((line) => /^systemctl (stop|start|restart|enable|daemon-reload)/.test(line)),
    ).toEqual([]);
  });

  it("prints the rollback with the snapshot when the new release isn't healthy", () => {
    firstInstall(sandbox);

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), unattended, {
      env: { SHIM_HEALTH_EXIT: "1" },
    });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("journalctl -u nothomealone");
    // The restore comes last: it starts `current`, which must be the previous release by then.
    expect(ran.stderr).toContain(
      [
        "To roll back to 1.0.0 with the data from before the update:",
        "  sudo systemctl stop nothomealone",
        "  sudo bash /opt/nothomealone/previous/installer/install.sh --apply-update",
        `  sudo nothomealone restore ${snapshot}\n`,
      ].join("\n"),
    );
  });

  it("prints the rollback when a check fails after the swap", () => {
    firstInstall(sandbox);

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), unattended, {
      env: { SHIM_EXPOSURE: "2.5" },
    });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("nothomealone.service's exposure is 2.5, above 2.0");
    expect(ran.stderr).toContain(`To roll back to 1.0.0`);
    expect(ran.stderr).toContain(`sudo nothomealone restore ${snapshot}\n`);
  });
});
