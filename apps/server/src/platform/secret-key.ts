import { randomBytes } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, writeSync } from "node:fs";
import { join } from "node:path";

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
export function loadSecretKey(options: {
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly dataDir: string;
}): Buffer {
  const credentials = options.environment["CREDENTIALS_DIRECTORY"];
  const fromCredentials =
    credentials === undefined || credentials === ""
      ? undefined
      : join(credentials, SECRET_KEY_FILE);
  if (fromCredentials !== undefined && existsSync(fromCredentials)) {
    return readSecretKey(fromCredentials);
  }
  const inDataDir = join(options.dataDir, SECRET_KEY_FILE);
  if (!existsSync(inDataDir)) createSecretKey(inDataDir);
  return readSecretKey(inDataDir);
}

function readSecretKey(path: string): Buffer {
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
