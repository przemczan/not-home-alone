import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  answer,
  deployFolder,
  makeRelease,
  newSandbox,
  ownerOf,
  shimLog,
  type Sandbox,
} from "./harness.ts";
import {
  exists,
  firstInstall,
  install,
  lineIndex,
  linkOf,
  modeOf,
  origin,
  readBytes,
  readText,
  recordOwner,
  unattended,
} from "./steps.ts";

describe("a first install", () => {
  let sandbox: Sandbox;

  beforeEach(() => {
    sandbox = newSandbox();
  });

  afterEach(() => {
    sandbox.remove();
  });

  it("writes config.env once, root:nothomealone 0640, with the origin and language", () => {
    firstInstall(sandbox);

    const config = readText(sandbox, "etc/nothomealone/config.env");
    expect(config).toContain(`\nPUBLIC_ORIGIN=${origin}\n`);
    expect(config).toContain("\nDEFAULT_LANGUAGE=pl\n");
    for (const commented of ["# LISTEN_PORT=8470", "# LOG_LEVEL=info", "# UPDATE_CHECK=true"]) {
      expect(config).toContain(`\n${commented}\n`);
    }
    expect(modeOf(sandbox, "etc/nothomealone/config.env")).toBe("640");
    expect(ownerOf(sandbox, "etc/nothomealone/config.env")).toBe("root:nothomealone");
    expect(modeOf(sandbox, "etc/nothomealone")).toBe("750");
    expect(ownerOf(sandbox, "etc/nothomealone")).toBe("root:nothomealone");
  });

  it("makes a 32-byte secret key, 0600, in a 0700 credentials folder", () => {
    firstInstall(sandbox);

    expect(readBytes(sandbox, "etc/nothomealone/credentials/secret.key")).toHaveLength(32);
    expect(modeOf(sandbox, "etc/nothomealone/credentials/secret.key")).toBe("600");
    expect(ownerOf(sandbox, "etc/nothomealone/credentials/secret.key")).toBe("root:root");
    expect(modeOf(sandbox, "etc/nothomealone/credentials")).toBe("700");
    expect(ownerOf(sandbox, "etc/nothomealone/credentials")).toBe("root:root");
  });

  it("installs the unit with LoadCredential, the CLI wrapper and the sysusers file", () => {
    firstInstall(sandbox);

    const unit = readText(sandbox, "etc/systemd/system/nothomealone.service");
    expect(unit).toBe(readFileSync(join(deployFolder, "systemd/nothomealone.service"), "utf8"));
    expect(unit).toContain("LoadCredential=secret.key:/etc/nothomealone/credentials/secret.key");
    expect(modeOf(sandbox, "etc/systemd/system/nothomealone.service")).toBe("644");
    expect(readText(sandbox, "usr/local/bin/nothomealone")).toBe(
      readFileSync(join(deployFolder, "bin/nothomealone"), "utf8"),
    );
    expect(modeOf(sandbox, "usr/local/bin/nothomealone")).toBe("755");
    expect(readText(sandbox, "usr/lib/sysusers.d/nothomealone.conf")).toBe(
      readFileSync(join(deployFolder, "sysusers/nothomealone.conf"), "utf8"),
    );
    expect(modeOf(sandbox, "usr/lib/sysusers.d/nothomealone.conf")).toBe("644");
  });

  it("puts the release in /opt/nothomealone/<version> with a relative current link", () => {
    firstInstall(sandbox);

    expect(linkOf(sandbox, "opt/nothomealone/current")).toBe("1.0.0");
    expect(exists(sandbox, "opt/nothomealone/previous")).toBe(false);
    expect(readText(sandbox, "opt/nothomealone/1.0.0/VERSION")).toBe("1.0.0\n");
    expect(exists(sandbox, "opt/nothomealone/1.0.0/installer/install.sh")).toBe(true);
    expect(modeOf(sandbox, "opt/nothomealone/1.0.0")).toBe("755");
    expect(ownerOf(sandbox, "opt/nothomealone/1.0.0")).toBe("root:root");
    expect(modeOf(sandbox, "opt/nothomealone")).toBe("755");
  });

  it("makes the data and updates folders the service user's, 0700", () => {
    firstInstall(sandbox);

    for (const folder of ["var/lib/nothomealone", "var/lib/nothomealone/updates"]) {
      expect(modeOf(sandbox, folder)).toBe("700");
      expect(ownerOf(sandbox, folder)).toBe("nothomealone:nothomealone");
    }
  });

  it("makes the user, reloads, enables and starts in that order, and checks health", () => {
    firstInstall(sandbox);

    const log = shimLog(sandbox);
    const sysusers = lineIndex(log, "systemd-sysusers /usr/lib/sysusers.d/nothomealone.conf");
    const reload = lineIndex(log, "systemctl daemon-reload", sysusers);
    const enable = lineIndex(log, "systemctl enable nothomealone.service", reload);
    const start = lineIndex(log, "systemctl start nothomealone.service", enable);
    lineIndex(log, "systemd-analyze security --offline=yes", reload);
    const health = lineIndex(
      log,
      `node ${join(sandbox.root, "opt/nothomealone/1.0.0/node/bin/node")} -e`,
      start,
    );
    expect(log[health]).toContain("http://127.0.0.1:8470/api/v1/health");
    expect(log.filter((line) => line.startsWith("systemctl enable"))).toHaveLength(1);
    expect(log.some((line) => line.startsWith("systemctl stop"))).toBe(false);
  });

  it("prints the set-up link, the proxy examples and the backup warning", () => {
    const { ran } = firstInstall(sandbox);

    expect(ran.stdout).toContain("https://home.example.org/setup#first-admin-token");
    expect(ran.stdout).toContain("reverse_proxy 127.0.0.1:8470");
    expect(ran.stdout).toContain("proxy_pass http://127.0.0.1:8470;");
    expect(ran.stdout).toContain("secret key included");
    expect(ran.stdout).toContain("sudo nothomealone backup-target <folder>");
  });

  it("asks the origin and the language on the terminal", () => {
    const release = makeRelease(sandbox, { version: "1.0.0" });

    const ran = install(sandbox, release, [], { tty: ["https://family.example.net/", "en"] });

    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stderr).toContain("Public address");
    expect(ran.stderr).toContain("Default language");
    const config = readText(sandbox, "etc/nothomealone/config.env");
    expect(config).toContain("\nPUBLIC_ORIGIN=https://family.example.net\n");
    expect(config).toContain("\nDEFAULT_LANGUAGE=en\n");
  });

  it("asks again after an origin that isn't one, and takes pl for an empty language", () => {
    const release = makeRelease(sandbox, { version: "1.0.0" });

    const ran = install(sandbox, release, [], {
      tty: ["http://home.example.org", "https://home.example.org/app", origin, ""],
    });

    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stderr).toContain('"http://home.example.org" is not an https origin');
    expect(ran.stderr).toContain('"https://home.example.org/app" is not an https origin');
    const config = readText(sandbox, "etc/nothomealone/config.env");
    expect(config).toContain(`\nPUBLIC_ORIGIN=${origin}\n`);
    expect(config).toContain("\nDEFAULT_LANGUAGE=pl\n");
  });

  it("drops a trailing slash from --public-origin and takes --language", () => {
    const release = makeRelease(sandbox, { version: "1.0.0" });

    const ran = install(sandbox, release, [
      "--yes",
      "--public-origin",
      "https://home.example.org:8443/",
      "--language",
      "en",
    ]);

    expect(ran.status, ran.stderr).toBe(0);
    const config = readText(sandbox, "etc/nothomealone/config.env");
    expect(config).toContain("\nPUBLIC_ORIGIN=https://home.example.org:8443\n");
    expect(config).toContain("\nDEFAULT_LANGUAGE=en\n");
  });

  it("removes a sysusers file the install by hand left in /etc when it is the same", () => {
    const manual = join(sandbox.root, "etc/sysusers.d");
    mkdirSync(manual, { recursive: true });
    copyFileSync(
      join(deployFolder, "sysusers/nothomealone.conf"),
      join(manual, "nothomealone.conf"),
    );

    firstInstall(sandbox);

    expect(exists(sandbox, "etc/sysusers.d/nothomealone.conf")).toBe(false);
  });

  it("fails the layout audit on a path with the wrong mode", () => {
    answer(
      sandbox,
      "stat",
      'for a in "$@"; do [[ "$a" == */etc/nothomealone/config.env ]] && { echo "root:nothomealone 644 regular file"; exit 0; }; done',
    );

    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }));

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("/etc/nothomealone/config.env has mode 644, not 640.");
    expect(shimLog(sandbox).some((line) => line.startsWith("systemctl start"))).toBe(false);
  });

  it("fails the layout audit on a file in the release that isn't root's", () => {
    recordOwner(sandbox, "opt/nothomealone/1.0.0/server/dist", "nobody:nogroup", true);

    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }));

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(
      "/opt/nothomealone/1.0.0/server/dist/main.js does not belong to root.",
    );
  });

  it("fails the exposure gate above 2.0", () => {
    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), unattended, {
      env: { SHIM_EXPOSURE: "2.5" },
    });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("nothomealone.service's exposure is 2.5, above 2.0");
    expect(shimLog(sandbox).some((line) => line.startsWith("systemctl start"))).toBe(false);
  });

  it("fails with the journalctl hint when the health check fails", () => {
    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), unattended, {
      env: { SHIM_HEALTH_EXIT: "1" },
    });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("did not answer http://127.0.0.1:8470/api/v1/health");
    expect(ran.stderr).toContain("journalctl -u nothomealone");
    expect(ran.stderr).not.toContain("roll back");
  });

  it("prints its help and changes nothing", () => {
    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), ["--help"]);

    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain("--public-origin URL");
    expect(shimLog(sandbox)).toEqual([]);
  });
});
