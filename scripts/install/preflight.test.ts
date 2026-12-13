import { afterEach, describe, expect, it } from "vitest";
import { listTree, makeRelease, newSandbox, shimLog, type Sandbox } from "./harness.ts";
import { expectRefused, install, origin, unattended } from "./steps.ts";

const osRelease = (fields: Record<string, string>) =>
  Object.entries(fields)
    .map(([key, value]) => `${key}="${value}"\n`)
    .join("");

const raspberryPiOs64 = osRelease({
  PRETTY_NAME: "Debian GNU/Linux 13 (trixie)",
  NAME: "Debian GNU/Linux",
  VERSION_ID: "13",
  VERSION_CODENAME: "trixie",
  ID: "debian",
});
const arm64 = { SHIM_MACHINE: "aarch64", SHIM_DPKG_ARCH: "arm64" };

let sandbox: Sandbox;

afterEach(() => {
  sandbox.remove();
});

/** Runs a release's installer on a fresh system with an os-release, and the root before it. */
function run(
  options: {
    osRelease?: string;
    args?: readonly string[];
    env?: Record<string, string>;
    architecture?: "x64" | "arm64";
    tty?: readonly string[] | null;
  } = {},
) {
  sandbox = newSandbox(options.osRelease === undefined ? {} : { osRelease: options.osRelease });
  const release = makeRelease(sandbox, {
    version: "1.0.0",
    architecture: options.architecture ?? "x64",
  });
  const before = listTree(sandbox.root);
  const ran = install(sandbox, release, options.args ?? unattended, {
    env: options.env ?? {},
    tty: options.tty ?? null,
  });
  return { ran, before };
}

describe("the systems the preflight accepts", () => {
  const accepted: [string, string, Record<string, string>?, ("x64" | "arm64")?][] = [
    [
      "Debian 12",
      osRelease({ PRETTY_NAME: "Debian GNU/Linux 12 (bookworm)", ID: "debian", VERSION_ID: "12" }),
    ],
    [
      "Debian 13",
      osRelease({ PRETTY_NAME: "Debian GNU/Linux 13 (trixie)", ID: "debian", VERSION_ID: "13" }),
    ],
    ["64-bit Raspberry Pi OS", raspberryPiOs64, arm64, "arm64"],
    [
      "Ubuntu 24.04",
      osRelease({
        PRETTY_NAME: "Ubuntu 24.04.1 LTS",
        ID: "ubuntu",
        ID_LIKE: "debian",
        VERSION_ID: "24.04",
      }),
    ],
    ["Fedora 40", osRelease({ PRETTY_NAME: "Fedora Linux 40", ID: "fedora", VERSION_ID: "40" })],
    [
      "RHEL 9",
      osRelease({ PRETTY_NAME: "Red Hat Enterprise Linux 9.4", ID: "rhel", VERSION_ID: "9.4" }),
    ],
    [
      "AlmaLinux 9",
      osRelease({
        PRETTY_NAME: "AlmaLinux 9.5",
        ID: "almalinux",
        ID_LIKE: "rhel centos fedora",
        VERSION_ID: "9.5",
      }),
    ],
    [
      "Rocky Linux 9",
      osRelease({
        PRETTY_NAME: "Rocky Linux 9.5",
        ID: "rocky",
        ID_LIKE: "rhel centos fedora",
        VERSION_ID: "9.5",
      }),
    ],
  ];

  it.each(accepted)("installs on %s", (_name, text, env = {}, architecture = "x64") => {
    const { ran } = run({ osRelease: text, env, architecture });

    expect(ran.status, ran.stderr).toBe(0);
  });

  it("asks dpkg for the userland on apt systems only", () => {
    run({
      osRelease: osRelease({ PRETTY_NAME: "Fedora Linux 40", ID: "fedora", VERSION_ID: "40" }),
    });
    expect(shimLog(sandbox).some((line) => line.startsWith("dpkg"))).toBe(false);
    sandbox.remove();

    run();
    expect(shimLog(sandbox)).toContain("dpkg --print-architecture");
  });
});

describe("the preflight refuses, changing nothing", () => {
  const refused: [string, string, string][] = [
    [
      "32-bit Raspberry Pi OS by name",
      osRelease({
        PRETTY_NAME: "Raspbian GNU/Linux 13 (trixie)",
        ID: "raspbian",
        ID_LIKE: "debian",
        VERSION_ID: "13",
      }),
      "Raspberry Pi OS (32-bit) is not supported: install 64-bit Raspberry Pi OS (Lite or Desktop) on a Raspberry Pi 4 or 5.",
    ],
    [
      "Ubuntu 22.04",
      osRelease({ PRETTY_NAME: "Ubuntu 22.04.5 LTS", ID: "ubuntu", VERSION_ID: "22.04" }),
      "Ubuntu 22.04.5 LTS is too old",
    ],
    [
      "Fedora 39",
      osRelease({ PRETTY_NAME: "Fedora Linux 39", ID: "fedora", VERSION_ID: "39" }),
      "Fedora Linux 39 is too old",
    ],
    [
      "RHEL 8",
      osRelease({ PRETTY_NAME: "Red Hat Enterprise Linux 8.10", ID: "rhel", VERSION_ID: "8.10" }),
      "is too old",
    ],
    [
      "an unknown system",
      osRelease({ PRETTY_NAME: "Arch Linux", ID: "arch" }),
      "Arch Linux is not supported",
    ],
    [
      "an unknown ID that is ID_LIKE=debian",
      osRelease({
        PRETTY_NAME: "Linux Mint 22",
        ID: "linuxmint",
        ID_LIKE: "ubuntu debian",
        VERSION_ID: "22",
      }),
      "Linux Mint 22 is not supported",
    ],
    [
      "a system with no VERSION_ID",
      osRelease({ PRETTY_NAME: "Debian GNU/Linux forky/sid", ID: "debian" }),
      "has no VERSION_ID",
    ],
  ];

  it.each(refused)("refuses %s", (_name, text, message) => {
    const { ran, before } = run({ osRelease: text });

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain(message);
  });

  it("refuses a 64-bit kernel under an armhf userland", () => {
    const { ran, before } = run({
      osRelease: raspberryPiOs64,
      architecture: "arm64",
      env: { SHIM_MACHINE: "aarch64", SHIM_DPKG_ARCH: "armhf" },
    });

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain(
      "This system runs a 64-bit kernel with a 32-bit (armhf) userland: install a 64-bit system, such as 64-bit Raspberry Pi OS.",
    );
  });

  it("refuses a release of another architecture", () => {
    const { ran, before } = run({ architecture: "arm64" });

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("this release is for linux-arm64, but this system is linux-x64");
  });

  it("refuses a 32-bit machine", () => {
    const { ran, before } = run({ env: { SHIM_MACHINE: "armv7l" } });

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("the armv7l architecture is not supported");
  });

  const refusedHosts: [string, Record<string, string>, string][] = [
    ["systemd 251", { SHIM_SYSTEMD_VERSION: "251" }, "systemd 251 is too old"],
    ["musl", { SHIM_LIBC: "musl" }, "built for glibc"],
    ["a user other than root", { SHIM_UID: "1000" }, "run it as root"],
    ["too little space for /opt", { SHIM_DF_AVAILABLE_KB: "400000" }, "/opt has 390 MB free"],
    [
      "too little space for /var/lib",
      { SHIM_DF_AVAILABLE_KB: "1000000" },
      "/var/lib has 976 MB free",
    ],
    [
      "an update from Settings running",
      { SHIM_ACTIVE_UNITS: "nothomealone-update-apply.service" },
      "an update from Settings is running (nothomealone-update-apply.service)",
    ],
  ];

  it.each(refusedHosts)("refuses %s", (_name, env, message) => {
    const { ran, before } = run({ env });

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain(message);
  });

  const refusedOptions: [string, string[], string, (1 | 2)?][] = [
    [
      "an http origin",
      ["--yes", "--public-origin", "http://home.example.org"],
      "is not an https origin",
    ],
    [
      "an origin with a path",
      ["--yes", "--public-origin", `${origin}/family`],
      "is not an https origin",
    ],
    ["no origin with --yes", ["--yes"], "--yes needs --public-origin"],
    [
      "Caddy with an IPv4 address",
      ["--yes", "--with-caddy", "--public-origin", "https://192.168.1.10"],
      "--with-caddy needs",
    ],
    [
      "Caddy with an IPv6 address",
      ["--yes", "--with-caddy", "--public-origin", "https://[fd00::1]"],
      "--with-caddy needs",
    ],
    [
      "Caddy with localhost",
      ["--yes", "--with-caddy", "--public-origin", "https://localhost"],
      "--with-caddy needs",
    ],
    [
      "Caddy on port 8443",
      ["--yes", "--with-caddy", "--public-origin", `${origin}:8443`],
      "--with-caddy needs",
    ],
    [
      "a language other than pl or en",
      [...unattended, "--language", "de"],
      "--language must be pl or en",
      2,
    ],
    ["an unknown option", [...unattended, "--frobnicate"], "unknown option: --frobnicate", 2],
    ["--purge without --uninstall", ["--purge"], "--purge goes with --uninstall", 2],
    [
      "--apply-update with an origin",
      ["--apply-update", "--public-origin", origin],
      "--apply-update takes no other option",
      2,
    ],
  ];

  it.each(refusedOptions)("refuses %s", (_name, args, message, status = 1) => {
    const { ran, before } = run({ args });

    expectRefused(sandbox, before, ran, status);
    expect(ran.stderr).toContain(message);
  });

  it("refuses a first install with no terminal to ask the origin on", () => {
    const { ran, before } = run({ args: [] });

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("no terminal to ask the public address on");
  });

  it("refuses when the terminal ends before a valid origin", () => {
    const { ran, before } = run({ args: [], tty: ["http://home.example.org"] });

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("no public address given");
  });

  it("refuses a release with no valid VERSION", () => {
    sandbox = newSandbox();
    const release = makeRelease(sandbox, { version: "1.0", architecture: "x64" });
    const before = listTree(sandbox.root);

    const ran = install(sandbox, release);

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain('VERSION "1.0" is not a version');
  });

  it("refuses a release without its server", () => {
    sandbox = newSandbox();
    const release = makeRelease(sandbox, { version: "1.0.0", omit: ["server/dist/main.js"] });
    const before = listTree(sandbox.root);

    const ran = install(sandbox, release);

    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("this release has no server/dist/main.js");
  });
});
