import { randomBytes } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";
import { RESTORED_SECRET_KEY } from "./backups/layout.ts";

/** The instance's secret key is exactly this long (docs/installation/decisions/0008). */
export const SECRET_KEY_BYTES = 32;

const SECRET_KEY_FILE = "secret.key";
const OWNER_ONLY = 0o600;

/** The secret key is unreadable or not {@link SECRET_KEY_BYTES} long: the server refuses to start. */
export class SecretKeyError extends Error {
  override readonly name = "SecretKeyError";
}

/**
 * The instance's secret key, which seals second factors' secrets and keys recovery codes'
 * HMACs: systemd's `$CREDENTIALS_DIRECTORY/secret.key` when given, else `<DATA_DIR>/secret.key`,
 * made once, readable by the service's user alone, when neither exists. The server and the
 * server commands load it the same way.
 */
export function loadSecretKey(options: SecretKeyOptions): Buffer {
  const source = secretKeySource(options);
  if (source.kind === "data-folder" && !existsSync(source.path)) createSecretKey(source.path);
  return readSecretKey(source.path);
}

export interface SecretKeyOptions {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly dataDir: string;
}

/**
 * Where the key is read from: a credential is given by systemd or as a Docker secret and can't be
 * written by the service's user, so a restore replaces only a key in the data folder.
 */
export type SecretKeySource =
  | { readonly kind: "credential"; readonly path: string }
  | { readonly kind: "data-folder"; readonly path: string };

export function secretKeySource(options: SecretKeyOptions): SecretKeySource {
  const credentials = options.environment["CREDENTIALS_DIRECTORY"];
  if (credentials !== undefined && credentials !== "") {
    const fromCredentials = join(credentials, SECRET_KEY_FILE);
    if (existsSync(fromCredentials)) return { kind: "credential", path: fromCredentials };
  }
  return { kind: "data-folder", path: join(options.dataDir, SECRET_KEY_FILE) };
}

export function readSecretKey(path: string): Buffer {
  let key: Buffer;
  try {
    key = readFileSync(path);
  } catch (error) {
    throw new SecretKeyError(`The secret key ${path} can't be read: ${String(error)}`);
  }
  if (key.length !== SECRET_KEY_BYTES) {
    throw new SecretKeyError(
      `The secret key ${path} has ${String(key.length)} bytes; it must have exactly ${String(SECRET_KEY_BYTES)}.`,
    );
  }
  return key;
}

/**
 * A restore leaves a differing backup key as `<DATA_DIR>/restored-secret.key` when the key is a
 * credential it can't write. Started with the old key, the server couldn't read members' second
 * factors and would seal new ones with the wrong key, so it refuses until the key is in place; a
 * leftover that matches is removed.
 */
export function assertNoPendingRestoredKey(dataDir: string, key: Buffer): void {
  const pending = join(dataDir, RESTORED_SECRET_KEY);
  if (!existsSync(pending)) return;
  if (readSecretKey(pending).equals(key)) {
    rmSync(pending, { force: true });
    return;
  }
  throw new SecretKeyError(
    `A restore left the backup's secret key as ${pending}: put it in place of the secret key given to the server before starting it.`,
  );
}

/** `wx` fails when another process made the file first, which then is the key both read. */
function createSecretKey(path: string): void {
  let descriptor: number;
  try {
    descriptor = openSync(path, "wx", OWNER_ONLY);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") return;
    throw new SecretKeyError(`The secret key ${path} can't be made: ${String(error)}`);
  }
  try {
    writeSync(descriptor, randomBytes(SECRET_KEY_BYTES));
  } finally {
    closeSync(descriptor);
  }
}
