import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadSecretKey, SECRET_KEY_BYTES, SecretKeyError } from "./secret-key.ts";

describe("loadSecretKey", () => {
  let root: string;
  let dataDir: string;
  let credentials: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "nothomealone-secret-key-"));
    dataDir = join(root, "data");
    credentials = join(root, "credentials");
    await mkdir(dataDir);
    await mkdir(credentials);
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("makes <DATA_DIR>/secret.key once, 32 random bytes readable by the owner alone", async () => {
    const first = loadSecretKey({ environment: {}, dataDir });
    expect(first).toHaveLength(SECRET_KEY_BYTES);
    const file = join(dataDir, "secret.key");
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    expect(await readFile(file)).toEqual(first);
    expect(loadSecretKey({ environment: {}, dataDir })).toEqual(first);
  });

  it("reads systemd's credential first, and makes no file of its own then", async () => {
    const key = Buffer.alloc(SECRET_KEY_BYTES, 7);
    await writeFile(join(credentials, "secret.key"), key);
    expect(loadSecretKey({ environment: { CREDENTIALS_DIRECTORY: credentials }, dataDir })).toEqual(
      key,
    );
    await expect(stat(join(dataDir, "secret.key"))).rejects.toThrow(/ENOENT/);
  });

  it("falls back to DATA_DIR when the credentials folder holds no secret key", () => {
    const key = loadSecretKey({ environment: { CREDENTIALS_DIRECTORY: credentials }, dataDir });
    expect(loadSecretKey({ environment: {}, dataDir })).toEqual(key);
  });

  it.each([0, 31, 33])("refuses a key of %i bytes", async (length) => {
    await writeFile(join(dataDir, "secret.key"), Buffer.alloc(length, 1));
    expect(() => loadSecretKey({ environment: {}, dataDir })).toThrow(
      new SecretKeyError(
        `The secret key ${join(dataDir, "secret.key")} has ${String(length)} bytes; it must have exactly 32.`,
      ),
    );
  });
});
