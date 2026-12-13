import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { answer, makeRelease, newSandbox, runScript, shimLog, type Sandbox } from "./harness.ts";

describe("the install test harness", () => {
  let sandbox: Sandbox;
  let script: string;

  beforeEach(() => {
    sandbox = newSandbox();
    script = join(sandbox.work, "probe.sh");
  });

  afterEach(() => {
    sandbox.remove();
  });

  function probe(body: string, env: Record<string, string> = {}) {
    writeFileSync(script, `set -euo pipefail\n${body}\n`);
    return runScript(sandbox, script, [], { env });
  }

  it("logs each shim's argv and answers from its default", () => {
    const ran = probe("id -u; uname -m; systemctl --version | head -1");

    expect(ran.stdout).toBe("0\nx86_64\nsystemd 256 (256.5-2)\n");
    expect(shimLog(sandbox)).toEqual(["id -u", "uname -m", "systemctl --version"]);
  });

  it("answers from the test's own answer first", () => {
    answer(sandbox, "uname", '[[ "$1" == -m ]] && { echo aarch64; exit 0; }');

    expect(probe("uname -m; uname -s").stdout).toBe("aarch64\nLinux\n");
  });

  it("keeps a ledger of owners that stat answers from", () => {
    const folder = join(sandbox.root, "var/lib/nothomealone");
    mkdirSync(join(folder, "db"), { recursive: true });

    const ran = probe(
      `chown -R nothomealone: "${folder}"; stat -c '%U:%G %a' "${folder}/db" "${sandbox.root}/var"`,
    );

    expect(ran.stdout).toBe("nothomealone:nothomealone 755\nroot:root 755\n");
  });

  it("answers a path's device from SHIM_DEVICES, the longest prefix winning", () => {
    mkdirSync(join(sandbox.root, "mnt/usb"), { recursive: true });

    const ran = probe(`stat -c %d "${sandbox.root}/mnt/usb" "${sandbox.root}/etc"`, {
      SHIM_DEVICES: `${sandbox.root}=2049;${sandbox.root}/mnt/usb=2065`,
    });

    expect(ran.stdout).toBe("2065\n2049\n");
  });

  it("runs systemd-run's command, found under the fake root, through the release's stub node", () => {
    const release = makeRelease(sandbox, { version: "1.2.3" });
    const installed = join(sandbox.root, "opt/nothomealone/1.2.3");
    mkdirSync(join(sandbox.root, "opt/nothomealone"), { recursive: true });
    probe(`cp -a "${release}" "${installed}"`);

    const ran = probe(
      "systemd-run --pipe --uid=nothomealone -p UMask=0077 /opt/nothomealone/1.2.3/node/bin/node --disable-proto=delete dist/cli.js setup-link",
    );

    expect(ran.stdout).toBe("https://home.example.org/setup#first-admin-token\n");
    expect(shimLog(sandbox).at(-1)).toBe(
      `node ${installed}/node/bin/node --disable-proto=delete dist/cli.js setup-link`,
    );
  });
});
