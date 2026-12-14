import { apiVersions } from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assembleRelease, openApiAssets, tarballNames } from "./assemble.ts";
import { readBootstrapTemplate, renderBootstrap } from "./bootstrap.ts";
import { ffmpegSourceTarballs } from "./ffmpeg/build.ts";
import { parseSums } from "./checksums.ts";
import { sha256 } from "./download.ts";
import { loadPins } from "./pins.ts";
import { newTestKey } from "./test-keys.ts";

describe("openApiAssets", () => {
  it("carries every version that isn't retired, deprecated ones too", () => {
    const assets = openApiAssets(
      [
        { version: "v1", state: "retired" },
        { version: "v2", state: "deprecated", deprecation: "2027-01-01", sunset: "2028-01-01" },
        { version: "v3", state: "live" },
      ],
      { v1: "/v1.json", v2: "/v2.json", v3: "/v3.json" },
    );

    expect(assets).toEqual([
      { name: "openapi-v2.json", source: "/v2.json" },
      { name: "openapi-v3.json", source: "/v3.json" },
    ]);
  });

  it("refuses a served version with no OpenAPI file", () => {
    expect(() => openApiAssets([{ version: "v2", state: "live" }], { v1: "/v1.json" })).toThrow(
      "API version v2 is served but has no OpenAPI file",
    );
  });
});

describe("assembleRelease", () => {
  const sources = ["ffmpeg-9.1.tar.xz", "zlib-1.4.tar.gz"];
  let out: string;

  beforeEach(async () => {
    out = await mkdtemp(join(tmpdir(), "nothomealone-assemble-"));
  });

  afterEach(async () => {
    await rm(out, { recursive: true, force: true });
  });

  it("copies openapi-v1.json byte for byte, adds install.sh and lists every file in SHA256SUMS", async () => {
    for (const file of [...tarballNames("1.2.3"), ...sources])
      await writeFile(join(out, file), file);
    await writeFile(join(out, "SHA256SUMS.sig"), "a signature over an earlier SHA256SUMS");
    const bootstrap = renderBootstrap(
      await readBootstrapTemplate(),
      [newTestKey("active"), newTestKey("backup")],
      "owner/nothomealone",
    );

    const text = await assembleRelease({
      version: "1.2.3",
      out,
      sources,
      openApi: openApiAssets(apiVersions, openApiFiles),
      bootstrap,
    });

    const committed = await readFile(openApiFiles.v1);
    expect(await readFile(join(out, "openapi-v1.json"))).toEqual(committed);
    const installer = await readFile(join(out, "install.sh"), "utf8");
    expect(installer).toBe(bootstrap);
    expect(installer).not.toMatch(/@@[A-Z_]+@@/);
    expect((await stat(join(out, "install.sh"))).mode & 0o777).toBe(0o755);
    expect(parseSums(text)).toEqual([
      { name: "ffmpeg-9.1.tar.xz", sha256: sha256(Buffer.from("ffmpeg-9.1.tar.xz")) },
      { name: "install.sh", sha256: sha256(Buffer.from(bootstrap)) },
      {
        name: "nothomealone-1.2.3-linux-arm64.tar.gz",
        sha256: sha256(Buffer.from("nothomealone-1.2.3-linux-arm64.tar.gz")),
      },
      {
        name: "nothomealone-1.2.3-linux-x64.tar.gz",
        sha256: sha256(Buffer.from("nothomealone-1.2.3-linux-x64.tar.gz")),
      },
      { name: "openapi-v1.json", sha256: sha256(committed) },
      { name: "zlib-1.4.tar.gz", sha256: sha256(Buffer.from("zlib-1.4.tar.gz")) },
    ]);
    expect((await readdir(out)).toSorted()).toEqual([
      "SHA256SUMS",
      "ffmpeg-9.1.tar.xz",
      "install.sh",
      "nothomealone-1.2.3-linux-arm64.tar.gz",
      "nothomealone-1.2.3-linux-x64.tar.gz",
      "openapi-v1.json",
      "zlib-1.4.tar.gz",
    ]);
  });

  it("refuses a folder without both tarballs", async () => {
    await writeFile(join(out, "nothomealone-1.2.3-linux-x64.tar.gz"), "");

    await expect(
      assembleRelease({ version: "1.2.3", out, sources, openApi: [], bootstrap: "" }),
    ).rejects.toThrow(`${out} lacks nothomealone-1.2.3-linux-arm64.tar.gz, ${sources.join(", ")}`);
  });

  it("refuses a folder without ffmpeg's source tarballs, which the release must ship", async () => {
    for (const tarball of tarballNames("1.2.3")) await writeFile(join(out, tarball), tarball);
    await writeFile(join(out, "ffmpeg-9.1.tar.xz"), "");

    await expect(
      assembleRelease({ version: "1.2.3", out, sources, openApi: [], bootstrap: "" }),
    ).rejects.toThrow(`${out} lacks zlib-1.4.tar.gz`);
  });

  it("names the committed pins' source tarballs", async () => {
    expect(ffmpegSourceTarballs(await loadPins()).map((source) => source.name)).toEqual(sources);
  });
});
