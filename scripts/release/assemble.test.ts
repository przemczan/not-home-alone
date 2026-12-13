import { apiVersions } from "@nothomealone/contracts";
import { openApiFiles } from "@nothomealone/contracts/openapi-files";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assembleRelease, openApiAssets, tarballNames } from "./assemble.ts";
import { parseSums } from "./checksums.ts";
import { sha256 } from "./download.ts";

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
  let out: string;

  beforeEach(async () => {
    out = await mkdtemp(join(tmpdir(), "nothomealone-assemble-"));
  });

  afterEach(async () => {
    await rm(out, { recursive: true, force: true });
  });

  it("copies openapi-v1.json byte for byte and lists every file in SHA256SUMS", async () => {
    for (const tarball of tarballNames("1.2.3")) await writeFile(join(out, tarball), tarball);
    await writeFile(join(out, "SHA256SUMS.sig"), "a signature over an earlier SHA256SUMS");

    const text = await assembleRelease({
      version: "1.2.3",
      out,
      openApi: openApiAssets(apiVersions, openApiFiles),
    });

    const committed = await readFile(openApiFiles.v1);
    expect(await readFile(join(out, "openapi-v1.json"))).toEqual(committed);
    expect(parseSums(text)).toEqual([
      {
        name: "nothomealone-1.2.3-linux-arm64.tar.gz",
        sha256: sha256(Buffer.from("nothomealone-1.2.3-linux-arm64.tar.gz")),
      },
      {
        name: "nothomealone-1.2.3-linux-x64.tar.gz",
        sha256: sha256(Buffer.from("nothomealone-1.2.3-linux-x64.tar.gz")),
      },
      { name: "openapi-v1.json", sha256: sha256(committed) },
    ]);
    expect((await readdir(out)).toSorted()).toEqual([
      "SHA256SUMS",
      "nothomealone-1.2.3-linux-arm64.tar.gz",
      "nothomealone-1.2.3-linux-x64.tar.gz",
      "openapi-v1.json",
    ]);
  });

  it("refuses a folder without both tarballs", async () => {
    await writeFile(join(out, "nothomealone-1.2.3-linux-x64.tar.gz"), "");

    await expect(assembleRelease({ version: "1.2.3", out, openApi: [] })).rejects.toThrow(
      `${out} lacks nothomealone-1.2.3-linux-arm64.tar.gz`,
    );
  });
});
