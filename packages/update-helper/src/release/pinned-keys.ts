// The release signing keys an installed release pins, in its release-signing-keys/ folder:
// keys.json and one SPKI PEM file per key (docs/installation/decisions/0013-release-signing.md).
// The verify side of scripts/release/keys.ts.
import { createHash, createPublicKey, type KeyObject } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ReleaseRefusal } from "./refusal.ts";

export const KEYS_FILE = "keys.json";

export interface PinnedKey {
  /** The first 16 hex digits of the SHA-256 of the raw 32-byte public key. */
  readonly id: string;
  readonly publicKey: KeyObject;
}

/** Any problem with the pinned keys refuses the update as `no-pinned-keys`. */
class PinnedKeysError extends ReleaseRefusal {
  constructor(message: string) {
    super("no-pinned-keys", message);
  }
}

const KEY_ID = /^[0-9a-f]{16}$/;
const KEY_ROLES: readonly unknown[] = ["active", "backup", "previous"];

export function keyId(publicKey: KeyObject): string {
  if (publicKey.asymmetricKeyType !== "ed25519") {
    throw new PinnedKeysError(`The key is ${publicKey.asymmetricKeyType ?? "not asymmetric"}`);
  }
  const { x } = publicKey.export({ format: "jwk" });
  if (x === undefined) throw new PinnedKeysError("The ed25519 key has no public part");
  return createHash("sha256").update(Buffer.from(x, "base64url")).digest("hex").slice(0, 16);
}

function entryIds(json: unknown): string[] {
  const keys: unknown =
    typeof json === "object" && json !== null
      ? Object.getOwnPropertyDescriptor(json, "keys")?.value
      : undefined;
  if (!Array.isArray(keys)) throw new PinnedKeysError(`${KEYS_FILE} has no list of keys`);
  return keys.map((entry: unknown, index) => {
    const field = (name: string): unknown =>
      typeof entry === "object" && entry !== null
        ? Object.getOwnPropertyDescriptor(entry, name)?.value
        : undefined;
    const id = field("id");
    if (typeof id !== "string" || !KEY_ID.test(id) || field("file") !== `${id}.pem`) {
      throw new PinnedKeysError(`${KEYS_FILE} key ${index + 1} is not well-formed`);
    }
    if (!KEY_ROLES.includes(field("role"))) {
      throw new PinnedKeysError(`${KEYS_FILE} key ${index + 1} has no known role`);
    }
    return id;
  });
}

function pin(id: string, pem: string): PinnedKey {
  let publicKey;
  try {
    publicKey = createPublicKey({ key: pem, format: "pem" });
  } catch {
    throw new PinnedKeysError(`${id}.pem is not a public key in PEM`);
  }
  if (keyId(publicKey) !== id) throw new PinnedKeysError(`${id}.pem holds another key`);
  return { id, publicKey };
}

/**
 * The keys a release-signing-keys/ folder pins. Fails when the folder or keys.json is missing,
 * out of form or lists no key: a release that pins nothing can't vouch for its successor.
 */
export async function loadPinnedKeys(folder: string): Promise<PinnedKey[]> {
  let json: unknown;
  try {
    json = JSON.parse(await readFile(join(folder, KEYS_FILE), "utf8"));
  } catch {
    throw new PinnedKeysError(`${join(folder, KEYS_FILE)} can't be read as JSON`);
  }
  const ids = entryIds(json);
  if (ids.length === 0) throw new PinnedKeysError(`${KEYS_FILE} pins no key`);
  if (new Set(ids).size !== ids.length) throw new PinnedKeysError(`${KEYS_FILE} lists a key twice`);
  return Promise.all(ids.map(async (id) => pin(id, await readPem(folder, id))));
}

async function readPem(folder: string, id: string): Promise<string> {
  try {
    return await readFile(join(folder, `${id}.pem`), "utf8");
  } catch {
    throw new PinnedKeysError(`${join(folder, `${id}.pem`)} can't be read`);
  }
}
