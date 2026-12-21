import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sha256 } from "./download.ts";
import { loadPinnedKeys } from "./keys.ts";
import type { Pins } from "./pins.ts";
import {
  checkFfmpegFolder,
  ffmpegFiles,
  installFfmpeg,
  missingEntries,
  pruneBetterSqlite3,
  releaseName,
  requiredEntries,
  writeReleaseFiles,
} from "./stage.ts";
import { newTestKey, writePinnedKeys } from "./test-keys.ts";

const deployFolder = fileURLToPath(new URL("../../deploy/", import.meta.url));
const ARM64_PREBUILD = "the arm64 prebuild";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";

/** packages/update-helper/dist/ as tsc leaves it: JavaScript and the declarations, left out. */
const builtHelperFiles: Readonly<Record<string, string>> = {
  "main.js": "// the helper's entry\n",
  "main.d.ts": "export {};\n",
  "release/check.js": "// a module of it\n",
  "release/check.d.ts": "export {};\n",
};

function pinsFor(prebuild: string): Pins {
  return {
    node: { version: "24.24.0", sha256: { x64: "a".repeat(64), arm64: "a".repeat(64) } },
    betterSqlite3: {
      version: "13.2.0",
      prebuildSha256: { x64: "b".repeat(64), arm64: sha256(Buffer.from(prebuild)) },
    },
    ffmpeg: { version: "9.1", sourceSha256: "c".repeat(64) },
    zlib: { version: "1.4", sourceSha256: "d".repeat(64) },
    ffmpegBuildContainer: { image: "debian:bullseye", digest: `sha256:${"e".repeat(64)}` },
    mapAssets: {
      pairsWithBasemaps: "5.7.2",
      commit: "f".repeat(40),
      archive: `https://codeload.github.com/protomaps/basemaps-assets/tar.gz/${"f".repeat(40)}`,
      archiveSha256: "f".repeat(64),
    },
  };
}

describe("the release folder", () => {
  let stage: string;
  let builtHelper: string;

  beforeEach(async () => {
    stage = await mkdtemp(join(tmpdir(), "nothomealone-stage-"));
    builtHelper = await mkdtemp(join(tmpdir(), "nothomealone-helper-"));
    for (const [path, text] of Object.entries(builtHelperFiles)) {
      await mkdir(dirname(join(builtHelper, path)), { recursive: true });
      await writeFile(join(builtHelper, path), text, { mode: 0o664 });
    }
  });

  afterEach(async () => {
    await rm(stage, { recursive: true, force: true });
    await rm(builtHelper, { recursive: true, force: true });
  });

  /** The release files of 1.2.3 for an architecture, from this repository's deploy/ folder. */
  function release(architecture: "x64" | "arm64", repository: string | null = "owner/name") {
    return {
      version: "1.2.3",
      architecture,
      repository,
      commit: COMMIT,
      branch: null,
      ffmpegRecipe: null,
      deployFolder,
      builtHelper,
    };
  }

  async function put(path: string, text = ""): Promise<void> {
    await mkdir(dirname(join(stage, path)), { recursive: true });
    await writeFile(join(stage, path), text);
  }

  it("is named for its version and architecture", () => {
    expect(releaseName("1.2.3", "arm64")).toBe("nothomealone-1.2.3-linux-arm64");
  });

  it("is complete with Node, ffmpeg, the server, the map's assets and the release files", async () => {
    for (const entry of requiredEntries.filter((path) =>
      ["node/", "ffmpeg/", "server/", "map-assets/"].some((folder) => path.startsWith(folder)),
    )) {
      await put(entry);
    }

    await writeReleaseFiles(stage, release("arm64"));

    expect(await missingEntries(stage)).toEqual([]);
    expect(await readFile(join(stage, "VERSION"), "utf8")).toBe("1.2.3\n");
    expect(await readFile(join(stage, "ARCH"), "utf8")).toBe("arm64\n");
    expect(await readFile(join(stage, "deploy/systemd/nothomealone.service"), "utf8")).toContain(
      "ExecStart=/opt/nothomealone/current/node/bin/node",
    );
  });

  it("carries the installer and the CLI wrapper, executable, and the files they install", async () => {
    await writeReleaseFiles(stage, release("x64"));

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

      await writeReleaseFiles(stage, { ...release("x64"), deployFolder: deploy });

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

  it("carries the update helper's units and polkit rule", async () => {
    await writeReleaseFiles(stage, release("x64"));

    for (const file of [
      "deploy/systemd/nothomealone-update.service",
      "deploy/systemd/nothomealone-update-apply.service",
      "deploy/systemd/nothomealone-update-git-check.service",
      "deploy/systemd/nothomealone-update-build.service",
      "deploy/systemd/nothomealone-update-switch.service",
      "deploy/polkit/50-nothomealone-update.rules",
    ]) {
      expect(requiredEntries).toContain(file);
      expect(await readFile(join(stage, file))).toEqual(
        await readFile(join(deployFolder, file.slice("deploy/".length))),
      );
      expect((await stat(join(stage, file))).mode & 0o777).toBe(0o644);
    }
  });

  it("carries the helper's built JavaScript as helper/, 0644, loaded as ES modules", async () => {
    await writeReleaseFiles(stage, release("x64"));

    expect(requiredEntries).toContain("helper/main.js");
    const files = await readdir(join(stage, "helper"), { recursive: true });
    expect(files.toSorted()).toEqual(["main.js", "package.json", "release", "release/check.js"]);
    for (const file of ["main.js", "release/check.js"]) {
      expect(await readFile(join(stage, "helper", file), "utf8")).toBe(builtHelperFiles[file]);
      expect((await stat(join(stage, "helper", file))).mode & 0o777).toBe(0o644);
    }
    expect(JSON.parse(await readFile(join(stage, "helper/package.json"), "utf8"))).toEqual({
      type: "module",
    });
  });

  it("refuses a helper that wasn't built", async () => {
    await rm(join(builtHelper, "main.js"));

    await expect(writeReleaseFiles(stage, release("x64"))).rejects.toThrow(
      /has no main\.js: build packages\/update-helper first/,
    );
  });

  it("names the repository in REPOSITORY, and writes none for a local build", async () => {
    await writeReleaseFiles(stage, release("x64", "nothomealone/nothomealone"));
    expect(await readFile(join(stage, "REPOSITORY"), "utf8")).toBe("nothomealone/nothomealone\n");
    expect((await stat(join(stage, "REPOSITORY"))).mode & 0o777).toBe(0o644);

    await rm(join(stage, "REPOSITORY"));
    await writeReleaseFiles(stage, release("x64", null));
    await expect(stat(join(stage, "REPOSITORY"))).rejects.toThrow(/ENOENT/);
  });

  it("names the commit in COMMIT, and the branch in BRANCH only for a development build", async () => {
    await writeReleaseFiles(stage, release("x64"));
    expect(await readFile(join(stage, "COMMIT"), "utf8")).toBe(`${COMMIT}\n`);
    await expect(stat(join(stage, "BRANCH"))).rejects.toThrow(/ENOENT/);

    await writeReleaseFiles(stage, { ...release("x64"), branch: "feature/week" });
    expect(await readFile(join(stage, "BRANCH"), "utf8")).toBe("feature/week\n");
    expect((await stat(join(stage, "BRANCH"))).mode & 0o777).toBe(0o644);
  });

  it("carries ffmpeg's build beside Node, with its licences and configure line", async () => {
    const build = await mkdtemp(join(tmpdir(), "nothomealone-ffmpeg-"));
    try {
      for (const { path } of ffmpegFiles) {
        await mkdir(dirname(join(build, path)), { recursive: true });
        await writeFile(join(build, path), path, { mode: 0o600 });
      }
      await writeFile(join(build, "bin", "ffplay"), "not shipped");

      await installFfmpeg(build, stage);

      for (const { path, mode } of ffmpegFiles) {
        expect(requiredEntries).toContain(`ffmpeg/${path}`);
        expect(await readFile(join(stage, "ffmpeg", path), "utf8")).toBe(path);
        expect((await stat(join(stage, "ffmpeg", path))).mode & 0o777).toBe(mode);
      }
      expect((await readdir(join(stage, "ffmpeg", "bin"))).toSorted()).toEqual([
        "ffmpeg",
        "ffprobe",
      ]);
    } finally {
      await rm(build, { recursive: true, force: true });
    }
  });

  it("writes FFMPEG_RECIPE only when the recipe is known", async () => {
    await writeReleaseFiles(stage, release("x64"));
    await expect(stat(join(stage, "FFMPEG_RECIPE"))).rejects.toThrow(/ENOENT/);

    await writeReleaseFiles(stage, { ...release("x64"), ffmpegRecipe: "abc123" });
    expect(await readFile(join(stage, "FFMPEG_RECIPE"), "utf8")).toBe("abc123\n");
  });

  it("refuses an ffmpeg folder that lacks a file, naming it", async () => {
    await put("bin/ffmpeg");

    await expect(checkFfmpegFolder(stage)).rejects.toThrow(/lacks bin\/ffprobe/);
  });

  it("names what it lacks", async () => {
    await put("node/bin/node");

    const missing = await missingEntries(stage);

    expect(missing).toContain("node/LICENSE");
    expect(missing).toContain("ffmpeg/bin/ffprobe");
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
