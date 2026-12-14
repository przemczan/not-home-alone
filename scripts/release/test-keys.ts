// Throwaway signing keys for the release scripts' tests.
import { generateKeyPairSync, type KeyObject } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type KeyRole, keyId, KEYS_FILE, type PinnedKey } from "./keys.ts";

export interface TestKey extends PinnedKey {
  readonly privateKey: KeyObject;
  readonly privatePem: string;
  readonly publicPem: string;
}

export function newTestKey(role: KeyRole = "active"): TestKey {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const id = keyId(publicKey);
  return {
    id,
    role,
    file: `${id}.pem`,
    publicKey,
    privateKey,
    privatePem: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    publicPem: publicKey.export({ format: "pem", type: "spki" }).toString(),
  };
}

/** Writes a pinned keys folder, keys.json and a PEM per key, as deploy/keys/release-signing/. */
export async function writePinnedKeys(folder: string, keys: readonly TestKey[]): Promise<void> {
  await mkdir(folder, { recursive: true });
  for (const key of keys) await writeFile(join(folder, key.file), key.publicPem);
  await writeFile(
    join(folder, KEYS_FILE),
    JSON.stringify({ keys: keys.map(({ id, role, file }) => ({ id, role, file })) }),
  );
}
