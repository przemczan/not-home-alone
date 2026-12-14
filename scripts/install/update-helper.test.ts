// What the installer does for the update helper (docs/installation/updates-and-backups.md#the-helper-service):
// its code, both units, the polkit rule and the switch that keeps it out, polkit itself, and the
// exposure gate for its units.
import { chmodSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  answer,
  clearShimLog,
  deployFolder,
  listTree,
  makeRelease,
  newSandbox,
  ownerOf,
  shimLog,
  type Sandbox,
  type ScriptRun,
} from "./harness.ts";
import {
  exists,
  firstInstall,
  install,
  installVersion,
  modeOf,
  readText,
  unattended,
} from "./steps.ts";

const RULE = "etc/polkit-1/rules.d/50-nothomealone-update.rules";
const RULE_SOURCE = "usr/lib/nothomealone/50-nothomealone-update.rules";
const MARKER = "etc/nothomealone/update-from-ui-off";
const HELPER_UNITS = ["nothomealone-update.service", "nothomealone-update-apply.service"];
const fedora42 = 'PRETTY_NAME="Fedora Linux 42"\nID=fedora\nVERSION_ID=42\n';

function deployText(path: string): string {
  return readFileSync(join(deployFolder, path), "utf8");
}

function put(sandbox: Sandbox, path: string, text = "stand-in\n"): void {
  mkdirSync(dirname(join(sandbox.root, path)), { recursive: true });
  writeFileSync(join(sandbox.root, path), text);
}

function callsOf(sandbox: Sandbox, command: string): string[] {
  return shimLog(sandbox).filter((line) => line.startsWith(`${command} `));
}

describe("the update helper's install", () => {
  let sandbox: Sandbox;

  beforeEach(() => {
    sandbox = newSandbox();
  });

  afterEach(() => {
    sandbox.remove();
  });

  it("copies the helper's code into /usr/lib/nothomealone/helper/, root's, 0644 files and 0755 folders", () => {
    firstInstall(sandbox);

    expect(listTree(join(sandbox.root, "usr/lib/nothomealone"))).toEqual([
      "50-nothomealone-update.rules",
      "helper",
      "helper/main.js",
      "helper/package.json",
      "helper/release",
      "helper/release/check.js",
    ]);
    expect(readText(sandbox, "usr/lib/nothomealone/helper/main.js")).toBe("// stand-in\n");
    for (const folder of ["usr/lib/nothomealone", "usr/lib/nothomealone/helper/release"]) {
      expect(modeOf(sandbox, folder)).toBe("755");
    }
    for (const file of ["helper/main.js", "helper/package.json", "helper/release/check.js"]) {
      expect(modeOf(sandbox, `usr/lib/nothomealone/${file}`)).toBe("644");
      expect(ownerOf(sandbox, `usr/lib/nothomealone/${file}`)).toBe("root:root");
    }
  });

  it("makes 0644 files of a release's executable or group-writable ones", () => {
    const release = makeRelease(sandbox, { version: "1.0.0" });
    chmodSync(join(release, "helper/main.js"), 0o775);
    chmodSync(join(release, "helper/release"), 0o775);

    expect(install(sandbox, release).status).toBe(0);

    expect(modeOf(sandbox, "usr/lib/nothomealone/helper/main.js")).toBe("644");
    expect(modeOf(sandbox, "usr/lib/nothomealone/helper/release")).toBe("755");
  });

  it("replaces the old helper whole on an upgrade, leaving nothing half-copied", () => {
    installVersion(sandbox, { version: "1.0.0", extraFiles: { "helper/old.js": "// 1.0.0\n" } });

    installVersion(sandbox, { version: "2.0.0", extraFiles: { "helper/main.js": "// 2.0.0\n" } });

    expect(readText(sandbox, "usr/lib/nothomealone/helper/main.js")).toBe("// 2.0.0\n");
    expect(exists(sandbox, "usr/lib/nothomealone/helper/old.js")).toBe(false);
    expect(
      listTree(join(sandbox.root, "usr/lib/nothomealone")).filter((path) => path.startsWith(".")),
    ).toEqual([]);
  });

  it("installs both helper units as it installs the service's", () => {
    firstInstall(sandbox);

    for (const unit of HELPER_UNITS) {
      expect(readText(sandbox, `etc/systemd/system/${unit}`)).toBe(deployText(`systemd/${unit}`));
      expect(modeOf(sandbox, `etc/systemd/system/${unit}`)).toBe("644");
    }
    // Only the service is enabled: the app starts the helper, and the helper its apply unit.
    expect(callsOf(sandbox, "systemctl").filter((line) => line.includes("enable"))).toEqual([
      "systemctl enable nothomealone.service",
    ]);
  });

  it("makes the helper's state folder root's, 0755, so the app reads its status", () => {
    firstInstall(sandbox);

    expect(modeOf(sandbox, "var/lib/nothomealone-update")).toBe("755");
    expect(ownerOf(sandbox, "var/lib/nothomealone-update")).toBe("root:root");
  });

  it("puts the polkit rule in /usr/lib/nothomealone/ and, by default, in /etc/polkit-1/rules.d/", () => {
    firstInstall(sandbox);

    for (const path of [RULE_SOURCE, RULE]) {
      expect(readText(sandbox, path)).toBe(deployText("polkit/50-nothomealone-update.rules"));
      expect(modeOf(sandbox, path)).toBe("644");
      expect(ownerOf(sandbox, path)).toBe("root:root");
    }
  });

  it("leaves the rule out while updates from Settings are off", () => {
    put(sandbox, MARKER);

    const { ran } = firstInstall(sandbox);

    expect(exists(sandbox, RULE)).toBe(false);
    expect(exists(sandbox, RULE_SOURCE)).toBe(true);
    expect(ran.stdout).toContain("Leaving updates from Settings off");
  });

  it("keeps updates from Settings off through an upgrade", () => {
    firstInstall(sandbox);
    put(sandbox, MARKER);

    installVersion(sandbox, "2.0.0", ["--yes"]);

    expect(exists(sandbox, MARKER)).toBe(true);
    expect(exists(sandbox, RULE)).toBe(false);
  });

  it("keeps them off through --apply-update", () => {
    firstInstall(sandbox);
    put(sandbox, MARKER);

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--apply-update"]);

    expect(ran.status, ran.stderr).toBe(0);
    expect(exists(sandbox, RULE)).toBe(false);
  });

  it("fails the layout audit on a file in /usr/lib/nothomealone/ that others can write", () => {
    put(sandbox, "usr/lib/nothomealone/stray.js");
    chmodSync(join(sandbox.root, "usr/lib/nothomealone/stray.js"), 0o666);

    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }));

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(
      "/usr/lib/nothomealone/stray.js is not a file with mode 644 or a folder with mode 755.",
    );
    expect(callsOf(sandbox, "systemctl").some((line) => line.startsWith("systemctl start"))).toBe(
      false,
    );
  });

  it("fails the layout audit when the rule polkit reads isn't root's", () => {
    answer(
      sandbox,
      "stat",
      `for a in "$@"; do [[ "$a" == */${RULE} ]] && { echo "polkitd:root 644 regular file"; exit 0; }; done`,
    );

    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }));

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`/${RULE} belongs to polkitd:root, not root:root.`);
  });
});

describe("polkit", () => {
  let sandbox: Sandbox;

  afterEach(() => {
    sandbox.remove();
  });

  it("is left alone when it is installed", () => {
    sandbox = newSandbox();
    firstInstall(sandbox);

    expect(callsOf(sandbox, "apt-get")).toEqual([]);
    expect(callsOf(sandbox, "dnf")).toEqual([]);
  });

  it("is installed as polkitd with apt, before anything changes", () => {
    sandbox = newSandbox();

    const { ran } = installVersion(sandbox, "1.0.0", unattended, {
      env: { SHIM_POLKIT: "missing" },
    });

    expect(callsOf(sandbox, "apt-get")).toEqual([
      "apt-get update -q",
      "apt-get install -y -q polkitd",
    ]);
    expect(ran.stdout.indexOf("Installing polkit")).toBeLessThan(
      ran.stdout.indexOf("Copying release 1.0.0"),
    );
  });

  it("is installed as polkit with dnf", () => {
    sandbox = newSandbox({ osRelease: fedora42 });

    installVersion(sandbox, "1.0.0", unattended, { env: { SHIM_POLKIT: "missing" } });

    expect(callsOf(sandbox, "dnf")).toEqual(["dnf install -y -q polkit"]);
  });

  it("fails the install with exit 1 and changes nothing when the package manager fails", () => {
    sandbox = newSandbox();
    answer(sandbox, "apt-get", '[[ "${1:-}" == install ]] && exit 100');

    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), unattended, {
      env: { SHIM_POLKIT: "missing" },
    });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("installing polkit failed");
    expect(exists(sandbox, "opt/nothomealone")).toBe(false);
  });

  it("is only warned about under --apply-update, which leaves the rule out", () => {
    sandbox = newSandbox();
    firstInstall(sandbox);
    clearShimLog(sandbox);
    // polkit was removed since, its folder with it, which the helper's sandbox can't make again.
    rmSync(join(sandbox.root, "etc/polkit-1"), { recursive: true });

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--apply-update"], {
      env: { SHIM_POLKIT: "missing" },
    });

    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stderr).toContain("polkit is not installed, so updates from Settings can't start");
    expect(callsOf(sandbox, "apt-get")).toEqual([]);
    expect(exists(sandbox, "etc/polkit-1")).toBe(false);
    expect(exists(sandbox, RULE_SOURCE)).toBe(true);
  });
});

describe("the service user under --apply-update", () => {
  let sandbox: Sandbox;

  beforeEach(() => {
    sandbox = newSandbox();
    firstInstall(sandbox);
    clearShimLog(sandbox);
  });

  afterEach(() => {
    sandbox.remove();
  });

  it("isn't made again when it exists, as /etc/passwd is read-only to the helper", () => {
    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--apply-update"]);

    expect(ran.status, ran.stderr).toBe(0);
    expect(callsOf(sandbox, "id")).toContain("id -u nothomealone");
    expect(callsOf(sandbox, "systemd-sysusers")).toEqual([]);
  });

  it("is made when it is missing", () => {
    answer(sandbox, "id", '[[ "${2:-}" == nothomealone ]] && exit 1');

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--apply-update"]);

    expect(ran.status, ran.stderr).toBe(0);
    expect(callsOf(sandbox, "systemd-sysusers")).toEqual([
      "systemd-sysusers /usr/lib/sysusers.d/nothomealone.conf",
    ]);
  });
});

/** The folders nothomealone-update-apply.service may write: its ReadWritePaths= and StateDirectory=. */
function applyWritablePaths(): string[] {
  const unit = deployText("systemd/nothomealone-update-apply.service");
  const paths: string[] = [];
  for (const line of unit.split("\n")) {
    const [key, value = ""] = line.split("=", 2);
    if (key === "ReadWritePaths")
      paths.push(...value.split(/\s+/).map((path) => path.replace(/^-/, "")));
    if (key === "StateDirectory")
      paths.push(...value.split(/\s+/).map((name) => `/var/lib/${name}`));
  }
  return paths.filter((path) => path !== "");
}

/** Every path under the fake root, with what a write to it or in it changes. */
function treeStamps(sandbox: Sandbox): Map<string, string> {
  const stamps = new Map<string, string>();
  for (const path of listTree(sandbox.root)) {
    const stat = lstatSync(join(sandbox.root, path), { bigint: true });
    stamps.set(`/${path}`, `${stat.mode} ${stat.mtimeNs} ${stat.ctimeNs} ${stat.ino}`);
  }
  return stamps;
}

describe("--apply-update in the apply unit's sandbox", () => {
  let sandbox: Sandbox;

  beforeEach(() => {
    sandbox = newSandbox();
    firstInstall(sandbox);
  });

  afterEach(() => {
    sandbox.remove();
  });

  // ProtectSystem=strict makes everything else read-only, so a write elsewhere fails the update.
  function expectOnlyWritablePathsChanged(env: Readonly<Record<string, string>> = {}): ScriptRun {
    const writable = applyWritablePaths();
    expect(writable).toContain("/var/lib/nothomealone-update");
    const before = treeStamps(sandbox);

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--apply-update"], {
      env,
    });

    expect(ran.status, ran.stderr).toBe(0);
    const after = treeStamps(sandbox);
    const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
      (path) => before.get(path) !== after.get(path),
    );
    expect(changed.length).toBeGreaterThan(0);
    expect(
      changed.filter(
        (path) => !writable.some((folder) => path === folder || path.startsWith(`${folder}/`)),
      ),
    ).toEqual([]);
    return ran;
  }

  it("writes only the paths the unit lets it write", () => {
    expectOnlyWritablePathsChanged();
  });

  it("writes only those when the marker keeps updates from Settings off", () => {
    put(sandbox, MARKER);

    expectOnlyWritablePathsChanged();
  });

  it("leaves the rule out, with a warning, when polkit's rules folder is missing", () => {
    // ReadWritePaths=-/etc/polkit-1/rules.d is skipped when missing, and /etc is read-only.
    rmSync(join(sandbox.root, "etc/polkit-1"), { recursive: true });

    const ran = expectOnlyWritablePathsChanged();
    expect(ran.stderr).toContain(
      "/etc/polkit-1/rules.d is missing, so updates from Settings can't start",
    );
    expect(exists(sandbox, "etc/polkit-1")).toBe(false);
    expect(exists(sandbox, RULE_SOURCE)).toBe(true);
  });
});

describe("the exposure gate for the helper's units", () => {
  let sandbox: Sandbox;

  beforeEach(() => {
    sandbox = newSandbox();
  });

  afterEach(() => {
    sandbox.remove();
  });

  it("checks each unit, and passes at the limits", () => {
    const { ran } = installVersion(sandbox, "1.0.0", unattended, {
      env: {
        SHIM_EXPOSURES: "nothomealone-update.service=1.5 nothomealone-update-apply.service=3.0",
      },
    });

    for (const unit of ["nothomealone.service", ...HELPER_UNITS]) {
      expect(callsOf(sandbox, "systemd-analyze")).toContain(
        `systemd-analyze security --offline=yes --no-pager /etc/systemd/system/${unit}`,
      );
    }
    expect(ran.stdout).toContain("nothomealone-update.service's sandbox");
  });

  it.each([
    ["nothomealone-update.service", "1.6", "1.5"],
    ["nothomealone-update-apply.service", "3.1", "3.0"],
  ])("fails the install when %s scores %s, above %s", (unit, level, limit) => {
    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), unattended, {
      env: { SHIM_EXPOSURES: `${unit}=${level}` },
    });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(`${unit}'s exposure is ${level}, above ${limit}`);
    expect(callsOf(sandbox, "systemctl").some((line) => line.startsWith("systemctl start"))).toBe(
      false,
    );
  });

  it("fails --apply-update too, so the helper rolls back", () => {
    firstInstall(sandbox);

    const ran = install(sandbox, makeRelease(sandbox, { version: "2.0.0" }), ["--apply-update"], {
      env: { SHIM_EXPOSURES: "nothomealone-update-apply.service=3.1" },
    });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("nothomealone-update-apply.service's exposure is 3.1, above 3.0");
  });
});
