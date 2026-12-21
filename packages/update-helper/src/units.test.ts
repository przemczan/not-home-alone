import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  APPLY_UNIT,
  BUILD_UNIT,
  BUILD_USER,
  GIT_CHECK_UNIT,
  helperPaths,
  SWITCH_UNIT,
  VERIFY_UNIT,
} from "./paths.ts";

// The helper's units as the installer installs them: the sandbox each step runs in
// (docs/installation/updates-and-backups.md#the-helper-service).
async function unitText(name: string): Promise<string> {
  return readFile(new URL(`../../../deploy/systemd/${name}`, import.meta.url), "utf8");
}

/** Every value a unit file gives a directive, in order, comments left out. */
function valuesOf(text: string, directive: string): string[] {
  return text
    .split("\n")
    .filter((line) => line.startsWith(`${directive}=`))
    .map((line) => line.slice(directive.length + 1));
}

/** A directive's one value; fails the test when it has none or several. */
function valueOf(text: string, directive: string): string {
  const values = valuesOf(text, directive);
  expect(values, directive).toHaveLength(1);
  return values[0] ?? "";
}

const NODE = "/opt/nothomealone/current/node/bin/node --disable-proto=delete";
const MAIN = "/usr/lib/nothomealone/helper/main.js";

/** What both units share: a root oneshot with the service's own hardening. */
const sharedHardening = {
  Type: "oneshot",
  NoNewPrivileges: "yes",
  AmbientCapabilities: "",
  ProtectSystem: "strict",
  ProtectHome: "yes",
  PrivateTmp: "yes",
  PrivateDevices: "yes",
  ProtectKernelTunables: "yes",
  ProtectKernelModules: "yes",
  ProtectKernelLogs: "yes",
  ProtectControlGroups: "yes",
  ProtectClock: "yes",
  ProtectHostname: "yes",
  ProtectProc: "invisible",
  ProcSubset: "pid",
  RestrictNamespaces: "yes",
  RestrictSUIDSGID: "yes",
  LockPersonality: "yes",
  SystemCallArchitectures: "native",
  StateDirectory: "nothomealone-update",
  StateDirectoryMode: "0755",
  UMask: "0022",
} as const;

describe.each([VERIFY_UNIT, APPLY_UNIT])("%s", (unit) => {
  it("runs as root, the service's sandbox around it", async () => {
    const text = await unitText(unit);
    for (const [directive, value] of Object.entries(sharedHardening)) {
      expect(valueOf(text, directive), directive).toBe(value);
    }
    expect(valuesOf(text, "User")).toEqual([]);
    expect(valuesOf(text, "SystemCallFilter")[0]).toBe("@system-service");
  });
});

describe("the verify unit", () => {
  it("runs the helper's verify with the release's Node, and starts apply only on success", async () => {
    const text = await unitText(VERIFY_UNIT);
    expect(valueOf(text, "ExecStart")).toBe(`${NODE} ${MAIN} verify`);
    expect(valueOf(text, "OnSuccess")).toBe(APPLY_UNIT);
    expect(valuesOf(text, "OnFailure")).toEqual([]);
    expect(valueOf(text, "TimeoutStartSec")).toBe("15min");
  });

  it("reads the service user's files, and can do nothing else as root", async () => {
    const text = await unitText(VERIFY_UNIT);
    expect(valueOf(text, "CapabilityBoundingSet")).toBe("CAP_DAC_READ_SEARCH");
    expect(valuesOf(text, "ReadWritePaths")).toEqual([]);
    expect(valuesOf(text, "SystemCallFilter")).toEqual(["@system-service", "~@privileged @mount"]);
  });

  it("has no network", async () => {
    const text = await unitText(VERIFY_UNIT);
    expect(valueOf(text, "PrivateNetwork")).toBe("yes");
    expect(valueOf(text, "IPAddressDeny")).toBe("any");
    expect(valuesOf(text, "IPAddressAllow")).toEqual([]);
    expect(valueOf(text, "RestrictAddressFamilies")).toBe("AF_UNIX");
  });
});

describe("the apply unit", () => {
  it("runs the helper's apply with the release's Node, and starts nothing after it", async () => {
    const text = await unitText(APPLY_UNIT);
    expect(valueOf(text, "ExecStart")).toBe(`${NODE} ${MAIN} apply`);
    expect(valuesOf(text, "OnSuccess")).toEqual([]);
    expect(valueOf(text, "TimeoutStartSec")).toBe("45min");
  });

  it("has the file capabilities the installer needs, and no others", async () => {
    const text = await unitText(APPLY_UNIT);
    expect(valueOf(text, "CapabilityBoundingSet").split(" ").toSorted()).toEqual([
      "CAP_CHOWN",
      "CAP_DAC_OVERRIDE",
      "CAP_DAC_READ_SEARCH",
      "CAP_FOWNER",
    ]);
  });

  it("writes the install's paths alone", async () => {
    const text = await unitText(APPLY_UNIT);
    expect(
      valuesOf(text, "ReadWritePaths")
        .flatMap((value) => value.split(" "))
        .toSorted(),
    ).toEqual(
      [
        "/opt/nothomealone",
        "/usr/local/bin",
        "/usr/lib/nothomealone",
        "/etc/systemd/system",
        "/usr/lib/sysusers.d",
        "-/etc/sysusers.d",
        "-/etc/polkit-1/rules.d",
        "/etc/nothomealone",
        "/var/lib/nothomealone",
      ].toSorted(),
    );
  });

  it("talks to localhost only, and to systemd over its socket", async () => {
    const text = await unitText(APPLY_UNIT);
    expect(valuesOf(text, "PrivateNetwork")).toEqual([]);
    expect(valueOf(text, "IPAddressAllow")).toBe("localhost");
    expect(valueOf(text, "IPAddressDeny")).toBe("any");
    expect(valueOf(text, "RestrictAddressFamilies").split(" ")).toContain("AF_UNIX");
  });

  it("keeps chown, which the installer needs, and filters the other privileged calls", async () => {
    const filters = valuesOf(await unitText(APPLY_UNIT), "SystemCallFilter");
    expect(filters).toHaveLength(2);
    const denied = (filters[1] ?? "").replace(/^~/, "").split(" ");
    expect(denied).not.toContain("@privileged");
    expect(denied).not.toContain("@chown");
    for (const group of ["@clock", "@module", "@mount", "@raw-io", "@reboot", "@swap"]) {
      expect(denied).toContain(group);
    }
  });
});

// Git mode's units (docs/installation/git-mode.md#what-runs): the build user, nothing from the app,
// the network the fetch and the build need, and the app's data and key out of reach.
describe.each([
  [GIT_CHECK_UNIT, "git-check"],
  [BUILD_UNIT, "build"],
  [SWITCH_UNIT, "switch"],
])("%s", (unit, command) => {
  it("runs the helper's command as the build user, with nothing the app gives, sandboxed", async () => {
    const text = await unitText(unit);
    expect(valueOf(text, "ExecStart")).toBe(`${NODE} ${MAIN} ${command}`);
    expect(text).not.toContain("%i");
    expect(valueOf(text, "User")).toBe(BUILD_USER);
    expect(valueOf(text, "Group")).toBe(BUILD_USER);
    expect(valueOf(text, "EnvironmentFile")).toBe("/etc/nothomealone/config.env");
    const hardening = {
      Type: "oneshot",
      StateDirectory: BUILD_USER,
      StateDirectoryMode: "0750",
      UMask: "0027",
      NoNewPrivileges: "yes",
      CapabilityBoundingSet: "",
      AmbientCapabilities: "",
      ProtectSystem: "strict",
      ProtectHome: "yes",
      PrivateTmp: "yes",
      PrivateDevices: "yes",
      RestrictSUIDSGID: "yes",
      RestrictAddressFamilies: "AF_UNIX AF_INET AF_INET6",
      OOMScoreAdjust: "800",
    };
    for (const [directive, value] of Object.entries(hardening)) {
      expect(valueOf(text, directive), directive).toBe(value);
    }
    expect(valueOf(text, "InaccessiblePaths").split(" ")).toEqual([
      "-/var/lib/nothomealone",
      "-/etc/nothomealone/credentials",
    ]);
    expect(valuesOf(text, "ReadWritePaths")).toEqual([]);
    expect(valuesOf(text, "OnSuccess")).toEqual([]);
  });
});

describe("the switch unit", () => {
  it("reads the app's switch request folder only through a read-only bind", async () => {
    const paths = helperPaths();
    const text = await unitText(SWITCH_UNIT);
    expect(valueOf(text, "BindReadOnlyPaths")).toBe(
      `-${paths.branchSwitchRequestFolder}:${paths.branchSwitchRequestMount}`,
    );
    expect(valuesOf(text, "BindPaths")).toEqual([]);
  });
});
