import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeSums } from "./checksums.ts";
import { appOfFile, carryFiles } from "./release-files.ts";
import { signRelease } from "./sign.ts";
import { newTestKey, type TestKey, writePinnedKeys } from "./test-keys.ts";

describe("appOfFile", () => {
  it.each([
    ["nothomealone-0.4.0.apk", "mobile"],
    ["nothomealone-0.4.0.aab", "mobile"],
    ["nothomealone-0.4.0-mapping.txt", "mobile"],
    ["nothomealone-0.5.0-beta.1.apk", "mobile"],
    ["nothomealone-1.2.3-beta.1-linux-x64.tar.gz", "web"],
    ["nothomealone-1.2.3-linux-x64.tar.gz", "web"],
    ["install.sh", "web"],
    ["image-digest.txt", "web"],
    ["SHA256SUMS", null],
    ["SHA256SUMS.sig", null],
  ])("gives %s to %s", (name, app) => {
    expect(appOfFile(name)).toBe(app);
  });
});

describe("carryFiles", () => {
  let root: string;
  let from: string;
  let keysFolder: string;
  let key: TestKey;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "nothomealone-carry-"));
    from = join(root, "earlier");
    keysFolder = join(root, "keys");
    key = newTestKey("active");
    await writePinnedKeys(keysFolder, [key]);
    await mkdir(from);
    await writeFile(join(from, "nothomealone-1.2.3-linux-x64.tar.gz"), "the tarball");
    await writeFile(join(from, "install.sh"), "#!/bin/bash\n");
    await writeFile(join(from, "nothomealone-0.4.0.apk"), "the apk");
    await writeFile(join(from, "nothomealone-0.4.0.aab"), "the bundle");
    await writeFile(join(from, "nothomealone-0.4.0-mapping.txt"), "the mapping");
    await writeSums(from);
    await signRelease({
      folder: from,
      keysFolder,
      sources: [{ name: "the active key", pem: key.privatePem }],
      append: false,
    });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("copies only the app's files, never the earlier SHA256SUMS", async () => {
    const to = join(root, "release");
    expect(await carryFiles({ app: "mobile", from, to, keysFolder })).toEqual([
      "nothomealone-0.4.0-mapping.txt",
      "nothomealone-0.4.0.aab",
      "nothomealone-0.4.0.apk",
    ]);
    await carryFiles({ app: "web", from, to, keysFolder });
    expect((await readdir(to)).toSorted()).toEqual([
      "install.sh",
      "nothomealone-0.4.0-mapping.txt",
      "nothomealone-0.4.0.aab",
      "nothomealone-0.4.0.apk",
      "nothomealone-1.2.3-linux-x64.tar.gz",
    ]);
  });

  it("refuses an earlier release whose files don't match its signed SHA256SUMS", async () => {
    await writeFile(join(from, "nothomealone-0.4.0.apk"), "another apk");
    const to = join(root, "release");
    await expect(carryFiles({ app: "mobile", from, to, keysFolder })).rejects.toThrow(
      "SHA256SUMS doesn't match",
    );
    await expect(readdir(to)).rejects.toThrow("ENOENT");
  });
});
