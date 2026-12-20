import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearShimLog, listTree, newSandbox, shimLog, type Sandbox } from "./harness.ts";
import { exists, expectRefused, firstInstall, install, lineIndex, readText } from "./steps.ts";

/** Paths an install, the helper and Caddy leave, which --uninstall removes. */
const removed = [
  "opt/nothomealone",
  "usr/local/bin/nothomealone",
  "etc/systemd/system/nothomealone.service",
  "etc/systemd/system/nothomealone-update.service",
  "usr/lib/nothomealone",
  "var/lib/nothomealone-update",
  "etc/polkit-1/rules.d/50-nothomealone-update.rules",
  "usr/share/polkit-1/rules.d/50-nothomealone.rules",
  "etc/caddy/sites/nothomealone.caddyfile",
];

/**
 * What --uninstall keeps and --purge removes. The drop-ins grant the backup target and the files
 * folder the kept data names, so an install after the uninstall can write them again.
 */
const kept = [
  "etc/nothomealone/config.env",
  "etc/nothomealone/credentials/secret.key",
  "var/lib/nothomealone/updates",
  "usr/lib/sysusers.d/nothomealone.conf",
  "etc/systemd/system/nothomealone.service.d/backup-target.conf",
  "etc/systemd/system/nothomealone.service.d/files-folder.conf",
];

describe("uninstalling", () => {
  let sandbox: Sandbox;
  let release: string;

  function put(path: string, text = "stand-in\n") {
    mkdirSync(dirname(join(sandbox.root, path)), { recursive: true });
    writeFileSync(join(sandbox.root, path), text);
  }

  beforeEach(() => {
    sandbox = newSandbox();
    release = firstInstall(sandbox).release;
    put("etc/systemd/system/nothomealone-update.service");
    put("etc/systemd/system/nothomealone.service.d/backup-target.conf");
    put("etc/systemd/system/nothomealone.service.d/files-folder.conf");
    put("usr/lib/nothomealone/update-helper.mjs");
    put("var/lib/nothomealone-update/status.json");
    put("etc/polkit-1/rules.d/50-nothomealone-update.rules");
    put("usr/share/polkit-1/rules.d/50-nothomealone.rules");
    put("etc/polkit-1/rules.d/49-someone-else.rules");
    put("etc/caddy/sites/nothomealone.caddyfile");
    put("etc/caddy/sites/other.caddyfile");
    put(
      "etc/caddy/Caddyfile",
      "import /etc/caddy/sites/*.caddyfile # added by the NotHomeAlone installer\n",
    );
    put("var/lib/nothomealone/db/nothomealone.sqlite");
    clearShimLog(sandbox);
  });

  afterEach(() => {
    sandbox.remove();
  });

  const uninstall = (args: string[], tty: readonly string[] | null = null) =>
    install(sandbox, release, ["--uninstall", ...args], {
      tty,
      env: { SHIM_ACTIVE_UNITS: "caddy" },
    });

  it("removes the code, units, rules, CLI and update state, and keeps config, key, data, drop-ins and user", () => {
    const ran = uninstall([]);

    expect(ran.status, ran.stderr).toBe(0);
    for (const path of removed) expect(exists(sandbox, path), path).toBe(false);
    for (const path of [...kept, "var/lib/nothomealone/db/nothomealone.sqlite"]) {
      expect(exists(sandbox, path), path).toBe(true);
    }
    expect(exists(sandbox, "etc/polkit-1/rules.d/49-someone-else.rules")).toBe(true);
    const log = shimLog(sandbox);
    const stop = lineIndex(log, "systemctl stop nothomealone.service");
    lineIndex(log, "systemctl disable nothomealone.service", stop);
    lineIndex(log, "systemctl daemon-reload", stop);
    expect(log.filter((line) => /^(userdel|groupdel)/.test(line))).toEqual([]);
  });

  it("removes only its own Caddy site, reloads Caddy and keeps the package and the import", () => {
    const caddyfile = readText(sandbox, "etc/caddy/Caddyfile");

    const ran = uninstall([]);

    expect(ran.status, ran.stderr).toBe(0);
    expect(exists(sandbox, "etc/caddy/sites/other.caddyfile")).toBe(true);
    expect(readText(sandbox, "etc/caddy/Caddyfile")).toBe(caddyfile);
    const log = shimLog(sandbox);
    lineIndex(log, "systemctl reload caddy");
    expect(log.filter((line) => /^(apt-get|dnf)/.test(line))).toEqual([]);
  });

  it("keeps everything when --purge gets the wrong phrase", () => {
    const before = listTree(sandbox.root);

    const ran = uninstall(["--purge"], ["delete it all"]);

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("the snapshots on this server");
    expect(ran.stderr).toContain("Archives in the backup");
    expect(shimLog(sandbox).filter((line) => line.startsWith("systemctl"))).toEqual([]);
  });

  it("keeps everything when --purge has no terminal to ask on", () => {
    const before = listTree(sandbox.root);

    const ran = uninstall(["--purge"]);

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("no terminal to confirm --purge on");
  });

  it("asks for the phrase even with --yes", () => {
    const before = listTree(sandbox.root);

    const refused = uninstall(["--purge", "--yes"]);
    expectRefused(sandbox, before, refused);

    const ran = uninstall(["--purge", "--yes"], ["delete everything"]);
    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stderr).toContain('Type "delete everything" to go on');
  });

  it("removes config, key, data and the user with the phrase", () => {
    put("run/nothomealone/request.json");

    const ran = uninstall(["--purge"], ["delete everything"]);

    expect(ran.status, ran.stderr).toBe(0);
    for (const path of [
      ...removed,
      ...kept,
      "etc/nothomealone",
      "var/lib/nothomealone",
      "run/nothomealone",
      "etc/systemd/system/nothomealone.service.d",
    ]) {
      expect(exists(sandbox, path), path).toBe(false);
    }
    lineIndex(shimLog(sandbox), "userdel nothomealone");
  });

  it("refuses a user other than root, changing nothing", () => {
    const before = listTree(sandbox.root);

    const ran = install(sandbox, release, ["--uninstall"], { env: { SHIM_UID: "1000" } });

    expectRefused(sandbox, before, ran);
  });
});
