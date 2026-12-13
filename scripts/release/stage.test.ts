import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sha256 } from "./download.ts";
import { loadPinnedKeys } from "./keys.ts";
import type { Pins } from "./pins.ts";
import {
  missingEntries,
  pruneBetterSqlite3,
  releaseName,
  requiredEntries,
  writeReleaseFiles,
} from "./stage.ts";
import { newTestKey, writePinnedKeys } from "./test-keys.ts";

const deployFolder = fileURLToPath(new URL("../../deploy/", import.meta.url));
const ARM64_PREBUILD = "the arm64 prebuild";

function pinsFor(prebuild: string): Pins {
  return {
    node: { version: "24.24.0", sha256: { x64: "a".repeat(64), arm64: "a".repeat(64) } },
    betterSqlite3: {
      version: "13.2.0",
      prebuildSha256: { x64: "b".repeat(64), arm64: sha256(Buffer.from(prebuild)) },
    },
  };
}

describe("the release folder", () => {
  let stage: string;

  beforeEach(async () => {
    stage = await mkdtemp(join(tmpdir(), "nothomealone-stage-"));
  });

  afterEach(async () => {
    await rm(stage, { recursive: true, force: true });
  });

  async function put(path: string, text = ""): Promise<void> {
    await mkdir(dirname(join(stage, path)), { recursive: true });
    await writeFile(join(stage, path), text);
  }

  it("is named for its version and architecture", () => {
    expect(releaseName("1.2.3", "arm64")).toBe("nothomealone-1.2.3-linux-arm64");
  });

  it("is complete with Node, the server and the release files", async () => {
    for (const entry of requiredEntries.filter(
      (path) => path.startsWith("node/") || path.startsWith("server/"),
    )) {
      await put(entry);
    }

    await writeReleaseFiles(stage, { version: "1.2.3", architecture: "arm64", deployFolder });

    expect(await missingEntries(stage)).toEqual([]);
    expect(await readFile(join(stage, "VERSION"), "utf8")).toBe("1.2.3\n");
    expect(await readFile(join(stage, "ARCH"), "utf8")).toBe("arm64\n");
    expect(await readFile(join(stage, "deploy/systemd/nothomealone.service"), "utf8")).toContain(
      "ExecStart=/opt/nothomealone/current/node/bin/node",
    );
  });

  it("carries the installer and the CLI wrapper, executable, and the files they install", async () => {
    await writeReleaseFiles(stage, { version: "1.2.3", architecture: "x64", deployFolder });

    for (const executable of ["installer/install.sh", "deploy/bin/nothomealone"]) {
      expect(requiredEntries).toContain(executable);
      expect((await stat(join(stage, executable))).mode & 0o777).toBe(0o755);
    }
    expect(await readFile(join(stage, "installer/install.sh"))).toEqual(
      await readFile(join(deployFolder, "installer/install.sh")),
    );
    expect(
      await readFile(join(stage, "deploy/keys/caddy/caddy-stable-archive-keyring.gpg")),
    ).toEqual(await readFile(join(deployFolder, "keys/caddy/caddy-stable-archive-keyring.gpg")));
    for (const file of [
      "deploy/proxy/caddy-site.caddyfile",
      "deploy/proxy/Caddyfile.example",
      "deploy/proxy/nginx.conf.example",
      "deploy/keys/caddy/caddy-copr.asc",
    ]) {
      expect((await stat(join(stage, file))).mode & 0o777).toBe(0o644);
    }
  });

  it("carries the pinned release signing keys", async () => {
    const deploy = await mkdtemp(join(tmpdir(), "nothomealone-deploy-"));
    try {
      await cp(deployFolder, deploy, { recursive: true });
      const keys = [newTestKey("active"), newTestKey("backup")];
      await writePinnedKeys(join(deploy, "keys", "release-signing"), keys);

      await writeReleaseFiles(stage, {
        version: "1.2.3",
        architecture: "x64",
        deployFolder: deploy,
      });

      const copied = join(stage, "release-signing-keys");
      expect((await readdir(copied)).toSorted()).toEqual(
        [...keys.map((key) => key.file), "keys.json"].toSorted(),
      );
      expect((await stat(join(copied, "keys.json"))).mode & 0o777).toBe(0o644);
      expect((await loadPinnedKeys(copied)).map((key) => key.id)).toEqual(
        keys.map((key) => key.id),
      );
    } finally {
      await rm(deploy, { recursive: true, force: true });
    }
  });

  it("names what it lacks", async () => {
    await put("node/bin/node");

    const missing = await missingEntries(stage);

    expect(missing).toContain("node/LICENSE");
    expect(missing).toContain("server/dist/web/index.html");
    expect(missing).not.toContain("node/bin/node");
  });
});

describe("pruneBetterSqlite3", () => {
  let packageFolder: string;

  beforeEach(async () => {
    packageFolder = await mkdtemp(join(tmpdir(), "nothomealone-sqlite-"));
    await mkdir(join(packageFolder, "prebuilds"));
    await mkdir(join(packageFolder, "lib"));
    await mkdir(join(packageFolder, "deps"));
    await mkdir(join(packageFolder, "src"));
    await mkdir(join(packageFolder, "build", "Release"), { recursive: true });
    await writeFile(join(packageFolder, "package.json"), JSON.stringify({ version: "13.2.0" }));
    await writeFile(join(packageFolder, "binding.gyp"), "{}");
    await writeFile(
      join(packageFolder, "build", "Release", "better_sqlite3.node"),
      "a local build",
    );
    await writeFile(join(packageFolder, "lib", "index.js"), "");
    for (const target of ["linux-arm64", "linux-x64", "linuxmusl-arm64", "win32-x64"]) {
      await writeFile(
        join(packageFolder, "prebuilds", `${target}.node`),
        `the ${target.replace("linux-", "")} prebuild`,
      );
    }
  });

  afterEach(async () => {
    await rm(packageFolder, { recursive: true, force: true });
  });

  it("keeps the pinned prebuild for the architecture alone", async () => {
    await pruneBetterSqlite3(packageFolder, "arm64", pinsFor(ARM64_PREBUILD));

    expect((await readdir(packageFolder)).toSorted()).toEqual(["lib", "package.json", "prebuilds"]);
    expect(await readdir(join(packageFolder, "prebuilds"))).toEqual(["linux-arm64.node"]);
  });

  it("refuses a prebuild whose hash isn't pinned", async () => {
    await expect(
      pruneBetterSqlite3(packageFolder, "arm64", pinsFor("another build")),
    ).rejects.toThrow(/prebuilds\/linux-arm64\.node has SHA-256 .* is pinned: refusing it/);
  });

  it("refuses a package of another version", async () => {
    await writeFile(join(packageFolder, "package.json"), JSON.stringify({ version: "13.3.0" }));

    await expect(
      pruneBetterSqlite3(packageFolder, "arm64", pinsFor(ARM64_PREBUILD)),
    ).rejects.toThrow("The deployed better-sqlite3 is 13.3.0, but 13.2.0 is pinned.");
  });
});
