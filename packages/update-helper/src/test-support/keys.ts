// Throwaway release signing keys for the helper's tests, as scripts/release/test-keys.ts makes them.
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { keyId, KEYS_FILE, type PinnedKey } from "../release/pinned-keys.ts";

export interface TestKey extends PinnedKey {
  readonly privateKey: KeyObject;
  readonly publicPem: string;
}

export function newTestKey(): TestKey {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    id: keyId(publicKey),
    publicKey,
    privateKey,
    publicPem: publicKey.export({ format: "pem", type: "spki" }).toString(),
  };
}

/** SHA256SUMS.sig's text: one line per key, each signing `sums`. */
export function signatureLines(sums: Uint8Array, keys: readonly TestKey[]): string {
  return keys
    .map((key) => `ed25519 ${key.id} ${sign(null, sums, key.privateKey).toString("base64")}\n`)
    .join("");
}

/** A release-signing-keys/ folder pinning the keys, each as `active`. */
export async function writePinnedKeys(folder: string, keys: readonly TestKey[]): Promise<void> {
  await mkdir(folder, { recursive: true });
  for (const key of keys) await writeFile(join(folder, `${key.id}.pem`), key.publicPem);
  await writeFile(
    join(folder, KEYS_FILE),
    JSON.stringify({ keys: keys.map(({ id }) => ({ id, role: "active", file: `${id}.pem` })) }),
  );
}
