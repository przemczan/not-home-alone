import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { answer, deployFolder, makeRelease, newSandbox, shimLog, type Sandbox } from "./harness.ts";
import {
  install,
  installVersion,
  lineIndex,
  modeOf,
  readBytes,
  readText,
  unattended,
} from "./steps.ts";

const withCaddy = [...unattended, "--with-caddy"];

const fedora40 = 'PRETTY_NAME="Fedora Linux 40"\nID=fedora\nVERSION_ID=40\n';
const rocky9 =
  'PRETTY_NAME="Rocky Linux 9.5"\nID="rocky"\nID_LIKE="rhel centos fedora"\nVERSION_ID="9.5"\n';

const deployBytes = (path: string) => readFileSync(join(deployFolder, path));

let sandbox: Sandbox;

afterEach(() => {
  sandbox.remove();
});

describe("--with-caddy", () => {
  it("adds Caddy's apt repository with the pinned keyring on Debian", () => {
    sandbox = newSandbox();

    installVersion(sandbox, "1.0.0", withCaddy);

    expect(readBytes(sandbox, "usr/share/keyrings/caddy-stable-archive-keyring.gpg")).toEqual(
      deployBytes("keys/caddy/caddy-stable-archive-keyring.gpg"),
    );
    expect(modeOf(sandbox, "usr/share/keyrings/caddy-stable-archive-keyring.gpg")).toBe("644");
    expect(readText(sandbox, "etc/apt/sources.list.d/caddy-stable.sources")).toBe(
      [
        "Types: deb",
        "URIs: https://dl.cloudsmith.io/public/caddy/stable/deb/debian",
        "Suites: any-version",
        "Components: main",
        "Signed-By: /usr/share/keyrings/caddy-stable-archive-keyring.gpg",
        "",
      ].join("\n"),
    );
    const log = shimLog(sandbox);
    const update = lineIndex(log, "apt-get update");
    lineIndex(log, "apt-get install -y -q caddy", update);
    expect(log.some((line) => line.startsWith("dnf"))).toBe(false);
  });

  it.each([
    ["Fedora", fedora40, "fedora"],
    ["Rocky Linux", rocky9, "epel"],
  ])("adds the @caddy/caddy COPR with the pinned key on %s", (_name, osRelease, chroot) => {
    sandbox = newSandbox({ osRelease });

    installVersion(sandbox, "1.0.0", withCaddy);

    expect(readBytes(sandbox, "etc/pki/rpm-gpg/RPM-GPG-KEY-caddy-copr")).toEqual(
      deployBytes("keys/caddy/caddy-copr.asc"),
    );
    const repo = readText(sandbox, "etc/yum.repos.d/caddy.repo");
    expect(repo).toContain(
      `\nbaseurl=https://download.copr.fedorainfracloud.org/results/@caddy/caddy/${chroot}-$releasever-$basearch/\n`,
    );
    expect(repo).toContain("\ngpgcheck=1\n");
    expect(repo).toContain("\nrepo_gpgcheck=0\n");
    expect(repo).toContain("\ngpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-caddy-copr\n");
    const log = shimLog(sandbox);
    lineIndex(log, "dnf install -y -q caddy");
    expect(log.some((line) => line.startsWith("apt-get"))).toBe(false);
  });

  it("writes its own site for the domain and port, with no placeholder left", () => {
    sandbox = newSandbox();

    installVersion(sandbox, "1.0.0", withCaddy);

    const site = readText(sandbox, "etc/caddy/sites/nothomealone.caddyfile");
    expect(site).toContain("\nhome.example.org {\n");
    expect(site).toContain("reverse_proxy 127.0.0.1:8470 {");
    expect(site).not.toContain("@@");
  });

  it("serves the LISTEN_PORT config.env sets", () => {
    sandbox = newSandbox();
    installVersion(sandbox, "1.0.0");
    const config = join(sandbox.root, "etc/nothomealone/config.env");
    writeFileSync(config, `${readFileSync(config, "utf8")}LISTEN_PORT=9100\n`);

    const { ran } = installVersion(sandbox, "2.0.0", ["--yes", "--with-caddy"]);

    expect(readText(sandbox, "etc/caddy/sites/nothomealone.caddyfile")).toContain(
      "reverse_proxy 127.0.0.1:9100 {",
    );
    const log = shimLog(sandbox);
    expect(log.some((line) => line.includes("http://127.0.0.1:9100/api/v1/health"))).toBe(true);
    expect(ran.status).toBe(0);
  });

  it("adds the import line once, keeping the Caddyfile's other lines", () => {
    sandbox = newSandbox();
    const original = ":80 {\n\troot * /usr/share/caddy\n\tfile_server\n}";
    mkdirSync(join(sandbox.root, "etc/caddy"), { recursive: true });
    writeFileSync(join(sandbox.root, "etc/caddy/Caddyfile"), original);

    installVersion(sandbox, "1.0.0", withCaddy);
    installVersion(sandbox, "2.0.0", ["--yes", "--with-caddy"]);

    expect(readText(sandbox, "etc/caddy/Caddyfile")).toBe(
      `${original}\nimport /etc/caddy/sites/*.caddyfile # added by the NotHomeAlone installer\n`,
    );
  });

  it("makes the Caddyfile when there is none", () => {
    sandbox = newSandbox();

    installVersion(sandbox, "1.0.0", withCaddy);

    expect(readText(sandbox, "etc/caddy/Caddyfile")).toBe(
      "import /etc/caddy/sites/*.caddyfile # added by the NotHomeAlone installer\n",
    );
  });

  it("validates, then enables Caddy when it isn't running, or reloads it when it is", () => {
    sandbox = newSandbox();

    installVersion(sandbox, "1.0.0", withCaddy);
    let log = shimLog(sandbox);
    const validate = lineIndex(
      log,
      "caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile",
    );
    lineIndex(log, "systemctl enable --now caddy", validate);

    installVersion(sandbox, "2.0.0", ["--yes", "--with-caddy"], {
      env: { SHIM_ACTIVE_UNITS: "caddy.service" },
    });
    log = shimLog(sandbox);
    expect(log[lineIndex(log, "systemctl reload caddy")]).toBe("systemctl reload caddy");
    expect(log.filter((line) => line === "systemctl enable --now caddy")).toHaveLength(1);
  });

  it("fails when caddy validate fails", () => {
    sandbox = newSandbox();
    answer(
      sandbox,
      "caddy",
      '[[ "$1" == validate ]] && { echo "Error: adapting config" >&2; exit 1; }',
    );

    const ran = install(sandbox, makeRelease(sandbox, { version: "1.0.0" }), withCaddy);

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("caddy validate failed");
  });

  it("prints no proxy examples once Caddy is set up, and rewrites its site on an upgrade", () => {
    sandbox = newSandbox();

    const first = installVersion(sandbox, "1.0.0", withCaddy).ran;
    expect(first.stdout).not.toContain("proxy_pass");
    writeFileSync(join(sandbox.root, "etc/caddy/sites/nothomealone.caddyfile"), "stale\n");

    const upgrade = installVersion(sandbox, "2.0.0", ["--yes"]).ran;
    expect(upgrade.stdout).not.toContain("proxy_pass");
    expect(readText(sandbox, "etc/caddy/sites/nothomealone.caddyfile")).toContain(
      "home.example.org {",
    );
  });

  it("prints the Caddy and nginx examples without it", () => {
    sandbox = newSandbox();

    const { ran } = installVersion(sandbox, "1.0.0");

    expect(ran.stdout).toContain(
      readFileSync(join(deployFolder, "proxy/Caddyfile.example"), "utf8"),
    );
    expect(ran.stdout).toContain(
      readFileSync(join(deployFolder, "proxy/nginx.conf.example"), "utf8"),
    );
    expect(shimLog(sandbox).some((line) => /^(caddy|apt-get|dnf) /.test(line))).toBe(false);
  });
});
