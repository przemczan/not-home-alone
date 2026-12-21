// Git mode (docs/installation/git-mode.md): what the installer's --update-from-git and --branch do
// on a first install and an upgrade, and how `nothomealone update` builds and installs the branch.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  answer,
  listTree,
  makeRelease,
  newSandbox,
  ownerOf,
  runScript,
  shimLog,
  type Sandbox,
  wrapperScript,
} from "./harness.ts";
import {
  exists,
  expectRefused,
  firstInstall,
  installVersion,
  lineIndex,
  modeOf,
  readText,
  unattended,
} from "./steps.ts";

const REPOSITORY = "git@github.com:owner/nothomealone.git";
const BRANCH = "feature/git-mode";
const gitOptions = [...unattended, "--update-from-git", REPOSITORY, `--branch=${BRANCH}`];
const BUILD_DIR = "var/lib/nothomealone-build";
const GUARANTEE =
  "Anyone who can push a branch to this repository can run code as root on this instance.";
const GIB_KB = 1024 * 1024;

/** /proc/meminfo under the fake root, with memory and swap in KiB. */
function fakeMemory(memoryKb: number, swapKb = 0): void {
  mkdirSync(join(sandbox.root, "proc"), { recursive: true });
  writeFileSync(
    join(sandbox.root, "proc/meminfo"),
    `MemTotal:       ${memoryKb} kB\nMemFree:         1000 kB\nSwapTotal:      ${swapKb} kB\n`,
  );
}

/** A release's installer, outside the fake root, not run yet. */
function releaseInstaller(): string {
  return join(makeRelease(sandbox, { version: "1.0.0" }), "installer/install.sh");
}

let sandbox: Sandbox;
beforeEach(() => {
  sandbox = newSandbox();
});
afterEach(() => {
  sandbox.remove();
});

describe("a first install in git mode", () => {
  it("writes the keys and selected-branch, installs git, makes the build folder and runs the first check", () => {
    fakeMemory(8 * GIB_KB);
    const { ran } = installVersion(sandbox, "1.0.0", [...gitOptions, "--branches", "feature/*"], {
      env: { SHIM_GIT: "missing" },
    });

    const config = readText(sandbox, "etc/nothomealone/config.env");
    expect(config).toContain("\nNOTHOMEALONE_UPDATE_SOURCE=git\n");
    expect(config).toContain(`\nNOTHOMEALONE_UPDATE_REPOSITORY=${REPOSITORY}\n`);
    expect(config).toContain(`\nNOTHOMEALONE_UPDATE_BRANCH=${BRANCH}\n`);
    expect(config).toContain("\nNOTHOMEALONE_UPDATE_BRANCHES=feature/*\n");
    expect(modeOf(sandbox, BUILD_DIR)).toBe("750");
    const selected = `${BUILD_DIR}/selected-branch`;
    expect(readText(sandbox, selected)).toBe(`${BRANCH}\n`);
    expect(modeOf(sandbox, selected)).toBe("640");
    expect(ownerOf(sandbox, selected)).toBe("nothomealone-build:nothomealone-build");
    expect(ownerOf(sandbox, BUILD_DIR)).toBe("nothomealone-build:nothomealone-build");
    const log = shimLog(sandbox);
    lineIndex(log, "apt-get install -y -q git");
    // The check runs once the service does, and its failure fails nothing.
    const started = lineIndex(log, "systemctl start nothomealone.service");
    lineIndex(log, "systemctl start nothomealone-update-git-check.service", started);
    expect(log).not.toContain("systemctl start nothomealone-update-build.service");
    expect(ran.stderr).toContain("The check found no commit");
    expect(ran.stdout).toContain("sudo -u nothomealone-build ssh -T git@github.com");
    // Said before anything changes, and in the summary.
    expect(ran.stderr).toContain(GUARANTEE);
    expect(ran.stdout).toContain(
      `${GUARANTEE}\n--branches feature/* narrows that to the branches it matches; main is always allowed.`,
    );
  });

  it("refuses under 2 GiB of memory plus swap, even with --yes, before changing anything", () => {
    fakeMemory(GIB_KB, GIB_KB / 2);
    const installer = releaseInstaller();
    const before = listTree(sandbox.root);
    const ran = runScript(sandbox, installer, gitOptions);
    expectRefused(sandbox, before, ran);
    expect(ran.stderr).toContain("needs 2 GiB of memory plus swap");
  });

  it("refuses one option without the other, as bad usage", () => {
    const ran = runScript(sandbox, releaseInstaller(), [
      ...unattended,
      "--update-from-git",
      REPOSITORY,
    ]);
    expect(ran.status).toBe(2);
  });

  it.each([
    ["--update-from-git", "file:///srv/repo.git"],
    ["--branch", "-x"],
    ["--branch", "a..b"],
    // The branch it starts on must be one it may be on.
    ["--branches", "release/*"],
  ])("refuses %s %s as bad usage", (option, value) => {
    const options = { "--update-from-git": REPOSITORY, "--branch": BRANCH, [option]: value };
    const ran = runScript(sandbox, releaseInstaller(), [
      ...unattended,
      ...Object.entries(options).flat(),
    ]);
    expect(ran.status).toBe(2);
  });
});

describe("an upgrade", () => {
  it("warns and ignores the git options, keeping config.env as it is", () => {
    firstInstall(sandbox);
    const config = readText(sandbox, "etc/nothomealone/config.env");
    expect(config).toContain("\n# NOTHOMEALONE_UPDATE_SOURCE=release\n");

    const { ran } = installVersion(sandbox, "1.1.0", gitOptions);
    expect(ran.stderr).toContain("--update-from-git and --branch are only used on a first install");
    expect(readText(sandbox, "etc/nothomealone/config.env")).toBe(config);
    expect(exists(sandbox, BUILD_DIR)).toBe(false);
    expect(shimLog(sandbox)).not.toContain("systemctl start nothomealone-update-git-check.service");

    // Which branches may be chosen is root's to change in config.env, never an update's.
    const refused = runScript(sandbox, releaseInstaller(), [
      ...gitOptions,
      "--branches",
      "feature/*",
    ]);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("--branches is only used on a first install");
  });
});

function update(args: readonly string[] = []) {
  return runScript(sandbox, wrapperScript, ["update", ...args]);
}

/** Every `systemctl start` so far, in order. */
function unitStarts(): string[] {
  return shimLog(sandbox).filter((line) => line.startsWith("systemctl start"));
}

describe("nothomealone update in git mode", () => {
  const BUILT = "1.1.0-dev+abcdef0";
  const TOP = `nothomealone-${BUILT}-linux-x64`;
  const COMMIT = "abcdef0123456789abcdef0123456789abcdef01";

  /**
   * A running git-mode install, as the installer leaves it: release 1.0.0 with its stub Node, the
   * helper and config.env; and the records git mode's check and build units leave.
   */
  function builtHost(): void {
    const at = (path: string) => join(sandbox.root, path);
    const files = {
      "opt/nothomealone/current/VERSION": "1.0.0\n",
      "opt/nothomealone/current/server/dist/cli.js": "// stand-in\n",
      "usr/lib/nothomealone/helper/main.js": "// stand-in\n",
      "etc/nothomealone/config.env": `NOTHOMEALONE_UPDATE_SOURCE=git\nNOTHOMEALONE_UPDATE_REPOSITORY=${REPOSITORY}\nNOTHOMEALONE_UPDATE_BRANCH=${BRANCH}\n`,
      [`${BUILD_DIR}/out/built.json`]: JSON.stringify({ version: BUILT, tarball: `${TOP}.tar.gz` }),
    };
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(at(path), ".."), { recursive: true });
      writeFileSync(at(path), text);
    }
    mkdirSync(at("opt/nothomealone/current/node/bin"), { recursive: true });
    writeFileSync(
      at("opt/nothomealone/current/node/bin/node"),
      `#!/usr/bin/env bash\nexec "${join(sandbox.shims, "dispatch")}" node "$0" "$@"\n`,
      { mode: 0o755 },
    );
    mkdirSync(at("run/nothomealone"), { recursive: true });
    mkdirSync(at("var/lib/nothomealone-update"), { recursive: true });
    writeFileSync(
      at(`${BUILD_DIR}/head.json`),
      JSON.stringify(
        { commit: COMMIT, branch: BRANCH, version: BUILT, checkedAt: "x", failure: null },
        null,
        2,
      ),
    );
    const stage = join(sandbox.work, "stage");
    mkdirSync(join(stage, TOP, "server/drizzle/meta"), { recursive: true });
    writeFileSync(join(stage, TOP, "server/drizzle/meta/_journal.json"), '{"entries":[]}\n');
    spawnSync("tar", ["-czf", at(`${BUILD_DIR}/out/${TOP}.tar.gz`), "-C", stage, TOP]);
    // Verify finishes the request it finds, as the helper's status does once apply ends.
    answer(
      sandbox,
      "systemctl",
      `if [[ "$1 $2" == "start nothomealone-update.service" ]]; then
  id="$(grep -oE '[0-9a-f]{8}-[0-9a-f-]{27}' "$NOTHOMEALONE_ROOT/run/nothomealone/update-requests/update.json")"
  printf '{"requestId":"%s","state":"succeeded","reason":null,"toVersion":"${BUILT}","detail":null}\\n' "$id" >"$NOTHOMEALONE_ROOT/var/lib/nothomealone-update/status.json"
  exit 0
fi`,
    );
  }

  it("starts the check and the build units, checks the migrations as the service user, and has verify install the build", () => {
    builtHost();
    // The selected branch, not config.env's, is checked; the check went back to head.json's.
    writeFileSync(join(sandbox.root, BUILD_DIR, "selected-branch"), "feature/gone\n");
    const ran = update();

    expect(ran.status, ran.stderr).toBe(0);
    expect(ran.stderr).toContain("==> Checking feature/gone of");
    expect(ran.stderr).toContain(
      `feature/gone is gone from ${REPOSITORY}, so the check selected ${BRANCH}`,
    );
    expect(ran.stdout).toContain("state: succeeded");
    const log = shimLog(sandbox);
    const check = lineIndex(log, "systemctl start nothomealone-update-git-check.service");
    const build = lineIndex(log, "systemctl start nothomealone-update-build.service", check);
    const guard = lineIndex(log, "systemd-run --pipe --wait --quiet --uid=nothomealone", build);
    expect(log[guard]).toMatch(
      /dist\/cli\.js check-migrations --running-journal \/run\/nothomealone-journal\.\w+\/_journal\.json$/,
    );
    lineIndex(log, "systemctl start nothomealone-update.service", guard);
    // Root runs nothing of the branch: the only Node calls are the running release's CLI.
    expect(
      log
        .filter((line) => line.startsWith("node "))
        .every((line) => line.includes("dist/cli.js check-migrations")),
    ).toBe(true);
    const request = JSON.parse(
      readFileSync(join(sandbox.root, "run/nothomealone/update-requests/update.json"), "utf8"),
    );
    expect(request).toMatchObject({ format: 1, version: BUILT });
  });

  it("refuses --version and installer options, and runs nothing", () => {
    builtHost();
    expect(update(["--version", "1.2.0"]).status).toBe(2);
    expect(update(["--with-caddy"]).status).toBe(2);
    expect(unitStarts()).toEqual([]);
  });

  it("refuses while updates from Settings are off", () => {
    builtHost();
    writeFileSync(join(sandbox.root, "etc/nothomealone/update-from-ui-off"), "off\n");
    const ran = update();
    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain("sudo nothomealone update-from-ui on");
    expect(unitStarts()).toEqual([]);
  });
});
