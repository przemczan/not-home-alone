// The release signing public keys the repository pins, in deploy/keys/release-signing/: keys.json
// lists them, beside one SPKI PEM file per key (docs/installation/decisions/0013-release-signing.md).
//
//   node scripts/release/keys.ts    checks the pinned keys are enough to publish a release
import { createHash, createPublicKey, type KeyObject } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { jsonField, readJson } from "./json.ts";

export const pinnedKeysFolder = fileURLToPath(
  new URL("../../deploy/keys/release-signing/", import.meta.url),
);
export const KEYS_FILE = "keys.json";
export const MAINTAINER_GUIDE = "docs/installation/release-signing.md";

/**
 * - `active`: signs every release.
 * - `backup`: kept offline, signs nothing until the active key is lost or leaked.
 * - `previous`: the active key before a rotation, still signing beside the new one for 12 months.
 */
export const keyRoles = ["active", "backup", "previous"] as const;
export type KeyRole = (typeof keyRoles)[number];

export interface KeyEntry {
  /** The first 16 hex digits of the SHA-256 of the raw 32-byte public key. */
  readonly id: string;
  readonly role: KeyRole;
  /** `<id>.pem`, beside keys.json. */
  readonly file: string;
}

export interface PinnedKey extends KeyEntry {
  readonly publicKey: KeyObject;
}

export class KeysError extends Error {
  override readonly name = "KeysError";
}

const KEY_ID = /^[0-9a-f]{16}$/;

function isKeyRole(value: unknown): value is KeyRole {
  return keyRoles.some((role) => role === value);
}

/** The raw 32 bytes of an ed25519 public key; throws for any other kind of key. */
export function rawPublicKey(publicKey: KeyObject): Buffer {
  if (publicKey.asymmetricKeyType !== "ed25519") {
    throw new KeysError(
      `The key is ${publicKey.asymmetricKeyType ?? "not asymmetric"}, not ed25519.`,
    );
  }
  const { x } = publicKey.export({ format: "jwk" });
  if (x === undefined) throw new KeysError("The ed25519 key has no public part.");
  return Buffer.from(x, "base64url");
}

export function keyId(publicKey: KeyObject): string {
  return createHash("sha256").update(rawPublicKey(publicKey)).digest("hex").slice(0, 16);
}

function entryAt(value: unknown, index: number): KeyEntry {
  const path = `keys.json.keys[${index}]`;
  const id = jsonField(value, "id", path);
  const role = jsonField(value, "role", path);
  const file = jsonField(value, "file", path);
  if (typeof id !== "string" || !KEY_ID.test(id)) {
    throw new KeysError(`${path}.id must be 16 lower-case hex digits`);
  }
  if (!isKeyRole(role)) throw new KeysError(`${path}.role must be one of ${keyRoles.join(", ")}`);
  if (file !== `${id}.pem`) throw new KeysError(`${path}.file must be "${id}.pem"`);
  return { id, role, file };
}

/** Reads and checks keys.json's entries: well-formed, each id once, each file named for its id. */
export function parseKeysFile(json: unknown): KeyEntry[] {
  const keys = jsonField(json, "keys", "keys.json");
  if (!Array.isArray(keys)) throw new KeysError("keys.json.keys must be a list");
  const entries = keys.map((value: unknown, index) => entryAt(value, index));
  const ids = entries.map((entry) => entry.id);
  const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (repeated.length > 0) throw new KeysError(`keys.json lists ${repeated.join(", ")} twice`);
  return entries;
}

/** The entry with its public key read from `pem`; throws unless the key is ed25519 with that id. */
export function pinKey(entry: KeyEntry, pem: string): PinnedKey {
  let publicKey;
  try {
    publicKey = createPublicKey({ key: pem, format: "pem" });
  } catch {
    throw new KeysError(`${entry.file} is not a public key in PEM`);
  }
  const found = keyId(publicKey);
  if (found !== entry.id) {
    throw new KeysError(`${entry.file} holds the key ${found}, not ${entry.id}`);
  }
  return { ...entry, publicKey };
}

/** The keys a folder pins: its keys.json and the PEM file of each entry. */
export async function loadPinnedKeys(folder: string = pinnedKeysFolder): Promise<PinnedKey[]> {
  const entries = parseKeysFile(await readJson(join(folder, KEYS_FILE)));
  return Promise.all(
    entries.map(async (entry) => pinKey(entry, await readFile(join(folder, entry.file), "utf8"))),
  );
}

/**
 * Fails unless exactly one active key and at least one backup key are pinned, as a release must
 * pin them; a local build needs no keys.
 */
export function checkReleaseKeys(keys: readonly KeyEntry[]): void {
  const count = (role: KeyRole): number => keys.filter((key) => key.role === role).length;
  const problems = [
    ...(count("active") === 1 ? [] : [`${count("active")} active keys are pinned, not 1`]),
    ...(count("backup") >= 1 ? [] : ["no backup key is pinned"]),
  ];
  if (problems.length > 0) {
    throw new KeysError(
      `A release can't be published: ${problems.join(" and ")}. ` +
        `Make the keys as ${MAINTAINER_GUIDE} says.`,
    );
  }
}

if (import.meta.main) {
  try {
    const keys = await loadPinnedKeys();
    checkReleaseKeys(keys);
    for (const key of keys) process.stdout.write(`${key.role} ${key.id}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
