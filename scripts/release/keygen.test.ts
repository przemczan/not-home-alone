import { createPrivateKey, createPublicKey } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { generateReleaseKey } from "./keygen.ts";
import { keyId, loadPinnedKeys } from "./keys.ts";

describe("generateReleaseKey", () => {
  let root: string;
  let repository: string;
  let keysFolder: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "nothomealone-keygen-"));
    repository = join(root, "repository");
    keysFolder = join(repository, "deploy", "keys", "release-signing");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("writes the private key alone-readable and pins the public key", async () => {
    const privateOut = join(root, "active.pem");

    const id = await generateReleaseKey({ role: "active", privateOut, keysFolder, repository });

    expect((await stat(privateOut)).mode & 0o777).toBe(0o600);
    const privateKey = createPrivateKey(await readFile(privateOut, "utf8"));
    expect(keyId(createPublicKey(privateKey))).toBe(id);
    const [pinned] = await loadPinnedKeys(keysFolder);
    expect(pinned).toMatchObject({ id, role: "active", file: `${id}.pem` });
  });

  it("adds a backup key beside the active one", async () => {
    const active = await generateReleaseKey({
      role: "active",
      privateOut: join(root, "active.pem"),
      keysFolder,
      repository,
    });
    const backup = await generateReleaseKey({
      role: "backup",
      privateOut: join(root, "backup.pem"),
      keysFolder,
      repository,
    });

    expect((await loadPinnedKeys(keysFolder)).map(({ id, role }) => ({ id, role }))).toEqual([
      { id: active, role: "active" },
      { id: backup, role: "backup" },
    ]);
  });

  it("refuses a private key path inside the repository", async () => {
    await expect(
      generateReleaseKey({
        role: "active",
        privateOut: join(repository, "active.pem"),
        keysFolder,
        repository,
      }),
    ).rejects.toThrow(`Refusing to write the private key inside ${repository}`);
  });

  it("never overwrites an existing file", async () => {
    const privateOut = join(root, "active.pem");
    await writeFile(privateOut, "an older key");

    await expect(
      generateReleaseKey({ role: "backup", privateOut, keysFolder, repository }),
    ).rejects.toThrow(/EEXIST/);
    expect(await readFile(privateOut, "utf8")).toBe("an older key");
  });

  it("refuses a second active key", async () => {
    await generateReleaseKey({
      role: "active",
      privateOut: join(root, "first.pem"),
      keysFolder,
      repository,
    });

    await expect(
      generateReleaseKey({
        role: "active",
        privateOut: join(root, "second.pem"),
        keysFolder,
        repository,
      }),
    ).rejects.toThrow('set its role to "previous" first');
  });
});
