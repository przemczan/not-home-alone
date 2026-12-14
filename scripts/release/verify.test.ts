import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeSums } from "./checksums.ts";
import { signRelease } from "./sign.ts";
import { newTestKey, type TestKey, writePinnedKeys } from "./test-keys.ts";
import { verifyRelease } from "./verify.ts";

const verifyScript = fileURLToPath(new URL("./verify.ts", import.meta.url));
const TARBALL = "nothomealone-1.2.3-linux-x64.tar.gz";

describe("a signed release folder", () => {
  let root: string;
  let release: string;
  let keysFolder: string;
  let active: TestKey;
  let backup: TestKey;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "nothomealone-verify-"));
    release = join(root, "release");
    keysFolder = join(root, "keys");
    active = newTestKey("active");
    backup = newTestKey("backup");
    await writePinnedKeys(keysFolder, [active, backup]);
    await mkdir(release);
    await writeFile(join(release, TARBALL), "the x64 tarball");
    await writeFile(join(release, "openapi-v1.json"), "{}\n");
    await writeSums(release);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  function sign(keys: readonly TestKey[], append = false): Promise<string[]> {
    return signRelease({
      folder: release,
      keysFolder,
      sources: keys.map((key) => ({ name: `the ${key.role} key`, pem: key.privatePem })),
      append,
    });
  }

  function runVerify(): { status: number | null; stdout: string; stderr: string } {
    const result = spawnSync(process.execPath, [verifyScript, release, "--keys", keysFolder], {
      encoding: "utf8",
    });
    return { status: result.status, stdout: result.stdout, stderr: result.stderr };
  }

  it("verifies once signed", async () => {
    await sign([active]);

    await expect(verifyRelease(release, keysFolder)).resolves.toEqual([active.id]);
    expect(runVerify()).toMatchObject({ status: 0 });
  });

  it("takes a line added with --append, up to 4", async () => {
    await sign([active]);

    await expect(sign([backup], true)).resolves.toEqual([backup.id]);
    await expect(verifyRelease(release, keysFolder)).resolves.toEqual([active.id, backup.id]);
    await expect(sign([active], true)).rejects.toThrow(`signs with ${active.id} twice`);
  });

  it("refuses to append to lines over an earlier SHA256SUMS", async () => {
    await sign([active]);
    await writeFile(join(release, "install.sh"), "added after signing");
    await writeSums(release);

    await expect(sign([backup], true)).rejects.toThrow(
      `The signature by ${active.id} doesn't verify`,
    );
  });

  it("refuses to sign with a key that isn't pinned", async () => {
    const stranger = newTestKey();

    await expect(sign([stranger])).rejects.toThrow(
      `the active key holds the key ${stranger.id}, which ${keysFolder} doesn't pin`,
    );
  });

  it("refuses to sign SHA256SUMS that doesn't match the folder", async () => {
    await writeFile(join(release, "install.sh"), "an extra file");

    await expect(sign([active])).rejects.toThrow("not listed: install.sh");
  });

  it("never names the private key in an error", async () => {
    const [, firstLine = ""] = active.privatePem.split("\n");
    const broken = active.privatePem.replace(firstLine, firstLine.slice(0, -4));

    const error: unknown = await signRelease({
      folder: release,
      keysFolder,
      sources: [{ name: "RELEASE_SIGNING_KEY", pem: broken }],
      append: false,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toContain("RELEASE_SIGNING_KEY doesn't hold a private key in PEM");
    expect(String(error)).not.toContain(firstLine.slice(0, -4));
  });

  describe("fails closed", () => {
    beforeEach(async () => {
      await sign([active]);
    });

    it("without SHA256SUMS.sig", async () => {
      await rm(join(release, "SHA256SUMS.sig"));

      await expect(verifyRelease(release, keysFolder)).rejects.toThrow("has no SHA256SUMS.sig");
      expect(runVerify()).toMatchObject({
        status: 1,
        stderr: expect.stringContaining("SHA256SUMS.sig"),
      });
    });

    it("with a tampered file", async () => {
      await writeFile(join(release, TARBALL), "another tarball");

      await expect(verifyRelease(release, keysFolder)).rejects.toThrow(`changed: ${TARBALL}`);
      expect(runVerify().status).toBe(1);
    });

    it("with a missing file", async () => {
      await rm(join(release, "openapi-v1.json"));

      await expect(verifyRelease(release, keysFolder)).rejects.toThrow("missing: openapi-v1.json");
      expect(runVerify().status).toBe(1);
    });

    it("with an unlisted file", async () => {
      await writeFile(join(release, "install.sh"), "an extra file");

      await expect(verifyRelease(release, keysFolder)).rejects.toThrow("not listed: install.sh");
      expect(runVerify().status).toBe(1);
    });

    it("with a pinned key's failing signature beside a good one", async () => {
      const signatures = await readFile(join(release, "SHA256SUMS.sig"), "utf8");
      await writeFile(
        join(release, "SHA256SUMS.sig"),
        `${signatures}${signatures.replace(active.id, backup.id)}`,
      );

      await expect(verifyRelease(release, keysFolder)).rejects.toThrow(
        `The signature by ${backup.id} doesn't verify`,
      );
      expect(runVerify().status).toBe(1);
    });

    it("with no signature by a pinned key", async () => {
      await writePinnedKeys(keysFolder, [backup]);

      await expect(verifyRelease(release, keysFolder)).rejects.toThrow(
        "holds no signature by a pinned key",
      );
      expect(runVerify().status).toBe(1);
    });

    it("with SHA256SUMS changed after signing", async () => {
      await writeFile(join(release, "notes.txt"), "added after signing");
      await writeSums(release);

      await expect(verifyRelease(release, keysFolder)).rejects.toThrow(
        `The signature by ${active.id} doesn't verify`,
      );
      expect(runVerify().status).toBe(1);
    });
  });
});
