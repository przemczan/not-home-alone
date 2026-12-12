import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { openApiFiles } from "./openapi-files.ts";

const packageFolder = new URL("../", import.meta.url);

interface Manifest {
  readonly files: readonly string[];
  readonly exports: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

describe("openApiFiles", () => {
  it("is the committed file, which the package ships beside its built entry", async () => {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the package's own manifest.
    const manifest = JSON.parse(
      await readFile(new URL("package.json", packageFolder), "utf8"),
    ) as Manifest;
    const builtEntry = manifest.exports["./openapi-files"]?.["default"];

    // The released server installs the package's `files` alone and loads its built entry, from
    // where the file is the same `../openapi.json` as from the sources.
    expect(builtEntry).toBe("./dist/openapi-files.js");
    expect(manifest.files).toContain("dist");
    expect(manifest.files).toContain("openapi.json");
    expect(
      fileURLToPath(new URL("../openapi.json", new URL(builtEntry ?? "", packageFolder))),
    ).toBe(openApiFiles.v1);
    await expect(readFile(openApiFiles.v1, "utf8")).resolves.toContain('"openapi": "3.1.0"');
  });
});
