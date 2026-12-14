import { createPublicKey, generateKeyPairSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkReleaseKeys,
  type KeyEntry,
  keyId,
  KeysError,
  loadPinnedKeys,
  parseKeysFile,
  pinKey,
} from "./keys.ts";

/** RFC 8032's first ed25519 test vector's public key. */
const RFC_8032_PUBLIC_KEY = [
  "-----BEGIN PUBLIC KEY-----",
  "MCowBQYDK2VwAyEA11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=",
  "-----END PUBLIC KEY-----",
  "",
].join("\n");

function newPublicPem(): { id: string; pem: string } {
  const { publicKey } = generateKeyPairSync("ed25519");
  return {
    id: keyId(publicKey),
    pem: publicKey.export({ format: "pem", type: "spki" }).toString(),
  };
}

function entry(id: string, role: KeyEntry["role"]): KeyEntry {
  return { id, role, file: `${id}.pem` };
}

describe("keyId", () => {
  it("is the first 16 hex digits of the SHA-256 of the raw public key", () => {
    expect(keyId(createPublicKey(RFC_8032_PUBLIC_KEY))).toBe("21fe31dfa154a261");
  });

  it("refuses a key that isn't ed25519", () => {
    const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });

    expect(() => keyId(publicKey)).toThrow(KeysError);
  });
});

describe("parseKeysFile", () => {
  it("reads well-formed entries", () => {
    const keys = [entry("21fe31dfa154a261", "active"), entry("0123456789abcdef", "backup")];

    expect(parseKeysFile({ keys })).toEqual(keys);
  });

  it("refuses an id twice, an unknown role and a file not named for its id", () => {
    const id = "21fe31dfa154a261";

    expect(() => parseKeysFile({ keys: [entry(id, "active"), entry(id, "backup")] })).toThrow(
      `keys.json lists ${id} twice`,
    );
    expect(() => parseKeysFile({ keys: [{ id, role: "spare", file: `${id}.pem` }] })).toThrow(
      "keys.json.keys[0].role must be one of active, backup, previous",
    );
    expect(() => parseKeysFile({ keys: [{ id, role: "active", file: "../key.pem" }] })).toThrow(
      `keys.json.keys[0].file must be "${id}.pem"`,
    );
  });
});

describe("pinKey", () => {
  it("pins a key whose PEM has its id", () => {
    expect(pinKey(entry("21fe31dfa154a261", "active"), RFC_8032_PUBLIC_KEY).id).toBe(
      "21fe31dfa154a261",
    );
  });

  it("refuses a PEM of another key", () => {
    const other = newPublicPem();

    expect(() => pinKey(entry("21fe31dfa154a261", "active"), other.pem)).toThrow(
      `21fe31dfa154a261.pem holds the key ${other.id}, not 21fe31dfa154a261`,
    );
  });
});

describe("loadPinnedKeys", () => {
  let folder: string;

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "nothomealone-keys-"));
  });

  afterEach(async () => {
    await rm(folder, { recursive: true, force: true });
  });

  it("reads keys.json and each key's PEM", async () => {
    const key = newPublicPem();
    await writeFile(join(folder, `${key.id}.pem`), key.pem);
    await writeFile(join(folder, "keys.json"), JSON.stringify({ keys: [entry(key.id, "active")] }));

    const [pinned, ...others] = await loadPinnedKeys(folder);

    expect(others).toEqual([]);
    expect(pinned?.id).toBe(key.id);
    expect(pinned?.publicKey.asymmetricKeyType).toBe("ed25519");
  });

  it("reads the committed keys", async () => {
    await expect(loadPinnedKeys()).resolves.toBeInstanceOf(Array);
  });
});

describe("checkReleaseKeys", () => {
  const active = entry("1111111111111111", "active");
  const backup = entry("2222222222222222", "backup");

  it("accepts one active key and a backup key", () => {
    expect(() => {
      checkReleaseKeys([active, backup, entry("3333333333333333", "previous")]);
    }).not.toThrow();
  });

  it("refuses no backup key", () => {
    expect(() => {
      checkReleaseKeys([active]);
    }).toThrow(
      /no backup key is pinned\. Make the keys as docs\/installation\/release-signing\.md/,
    );
  });

  it("refuses two active keys, and none", () => {
    expect(() => {
      checkReleaseKeys([active, entry("3333333333333333", "active"), backup]);
    }).toThrow("2 active keys are pinned, not 1");
    expect(() => {
      checkReleaseKeys([]);
    }).toThrow("0 active keys are pinned, not 1 and no backup key is pinned");
  });
});
