import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { newTestKey, writePinnedKeys } from "../test-support/keys.ts";
import { keyId, KEYS_FILE, loadPinnedKeys } from "./pinned-keys.ts";
import { ReleaseRefusal } from "./refusal.ts";

describe("loadPinnedKeys", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-keys-"));
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  async function expectNoPinnedKeys(): Promise<void> {
    const error: unknown = await loadPinnedKeys(folder).then(
      () => undefined,
      (refusal: unknown) => refusal,
    );
    expect(error).toBeInstanceOf(ReleaseRefusal);
    expect(error).toMatchObject({ reason: "no-pinned-keys" });
  }

  async function writeKeysJson(json: unknown): Promise<void> {
    await writeFile(join(folder, KEYS_FILE), JSON.stringify(json));
  }

  it("reads each key keys.json lists", async () => {
    const keys = [newTestKey(), newTestKey()];
    await writePinnedKeys(folder, keys);

    expect((await loadPinnedKeys(folder)).map((key) => key.id)).toEqual(keys.map((key) => key.id));
  });

  it("refuses a folder with no keys.json", async () => {
    await expectNoPinnedKeys();
  });

  it("refuses keys.json that isn't JSON or lists no key", async () => {
    await writeFile(join(folder, KEYS_FILE), "{");
    await expectNoPinnedKeys();
    await writeKeysJson({ keys: [] });
    await expectNoPinnedKeys();
    await writeKeysJson({ other: [] });
    await expectNoPinnedKeys();
  });

  it.each([
    ["a bad id", { id: "XYZ", role: "active", file: "XYZ.pem" }],
    ["a file not named for its id", { id: "0123456789abcdef", role: "active", file: "key.pem" }],
    ["an unknown role", { id: "0123456789abcdef", role: "spare", file: "0123456789abcdef.pem" }],
  ])("refuses an entry with %s", async (_case, entry) => {
    await writeKeysJson({ keys: [entry] });

    await expectNoPinnedKeys();
  });

  it("refuses a key listed twice", async () => {
    const key = newTestKey();
    await writePinnedKeys(folder, [key]);
    const entry = { id: key.id, role: "active", file: `${key.id}.pem` };
    await writeKeysJson({ keys: [entry, { ...entry, role: "backup" }] });

    await expectNoPinnedKeys();
  });

  it("refuses a missing PEM file, one that isn't a key, or one holding another key", async () => {
    const key = newTestKey();
    await writePinnedKeys(folder, [key]);
    await rm(join(folder, `${key.id}.pem`));
    await expectNoPinnedKeys();

    await writeFile(join(folder, `${key.id}.pem`), "not a key");
    await expectNoPinnedKeys();

    await writeFile(join(folder, `${key.id}.pem`), newTestKey().publicPem);
    await expectNoPinnedKeys();
  });

  it("refuses a key that isn't ed25519", async () => {
    const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const id = "0123456789abcdef";
    await writeKeysJson({ keys: [{ id, role: "active", file: `${id}.pem` }] });
    await writeFile(join(folder, `${id}.pem`), publicKey.export({ format: "pem", type: "spki" }));

    await expectNoPinnedKeys();
    expect(() => keyId(publicKey)).toThrow(ReleaseRefusal);
  });
});
