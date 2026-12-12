import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readRelease } from "./release.ts";

describe("readRelease", () => {
  let folder: string;
  let files: { versionFile: string; packageFile: string };

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-release-"));
    files = { versionFile: join(folder, "VERSION"), packageFile: join(folder, "package.json") };
    await writeFile(files.packageFile, JSON.stringify({ name: "nothomealone", version: "0.4.0" }));
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("reads the release's VERSION file", async () => {
    await writeFile(files.versionFile, "1.2.3\n");
    expect(readRelease(files)).toBe("1.2.3");
  });

  it("falls back to the root package.json's version without a VERSION file", () => {
    expect(readRelease(files)).toBe("0.4.0");
  });

  it("refuses an empty VERSION file", async () => {
    await writeFile(files.versionFile, "\n");
    expect(() => readRelease(files)).toThrow("is empty");
  });
});
