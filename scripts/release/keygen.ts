// Makes a release signing key pair: the private key goes to a file outside the repository, readable
// by its owner alone; the public key and its keys.json entry go to the pinned keys folder
// (docs/installation/release-signing.md).
//
//   node scripts/release/keygen.ts --role active|backup --private-out <path> [--keys-dir <folder>]
import { generateKeyPairSync } from "node:crypto";
import { chmod, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { KEYS_FILE, keyId, type KeyEntry, parseKeysFile, pinnedKeysFolder } from "./keys.ts";

const repository = fileURLToPath(new URL("../../", import.meta.url));
const USAGE =
  "Usage: node scripts/release/keygen.ts --role active|backup --private-out <path> [--keys-dir <folder>]";

export const newKeyRoles = ["active", "backup"] as const;
export type NewKeyRole = (typeof newKeyRoles)[number];

export class KeygenError extends Error {
  override readonly name = "KeygenError";
}

function isInside(folder: string, path: string): boolean {
  const fromFolder = relative(folder, path);
  return fromFolder === "" || (!fromFolder.startsWith("..") && !isAbsolute(fromFolder));
}

/** The path itself, with its parent's links resolved, so a link can't hide that it is inside. */
async function realPathOf(path: string): Promise<string> {
  const absolute = resolve(path);
  try {
    return join(await realpath(dirname(absolute)), basename(absolute));
  } catch {
    return absolute;
  }
}

async function readEntries(keysFolder: string): Promise<KeyEntry[]> {
  try {
    return parseKeysFile(JSON.parse(await readFile(join(keysFolder, KEYS_FILE), "utf8")));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
}

/** Makes the pair and pins its public key; returns the new key's id. */
export async function generateReleaseKey(options: {
  readonly role: NewKeyRole;
  readonly privateOut: string;
  readonly keysFolder: string;
  readonly repository: string;
}): Promise<string> {
  const privateOut = await realPathOf(options.privateOut);
  for (const folder of [options.repository, options.keysFolder]) {
    if (isInside(await realPathOf(folder), privateOut)) {
      throw new KeygenError(
        `Refusing to write the private key inside ${folder}: keep it outside the repository and the pinned keys folder.`,
      );
    }
  }
  const entries = await readEntries(options.keysFolder);
  if (options.role === "active" && entries.some((entry) => entry.role === "active")) {
    throw new KeygenError(
      `${KEYS_FILE} already pins an active key: set its role to "previous" first to rotate it.`,
    );
  }

  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const id = keyId(publicKey);
  const entry: KeyEntry = { id, role: options.role, file: `${id}.pem` };

  // "wx" refuses a file that is already there, so an existing key is never overwritten.
  await writeFile(privateOut, privateKey.export({ format: "pem", type: "pkcs8" }), {
    flag: "wx",
    mode: 0o600,
  });
  await chmod(privateOut, 0o600);
  await mkdir(options.keysFolder, { recursive: true });
  await writeFile(
    join(options.keysFolder, entry.file),
    publicKey.export({ format: "pem", type: "spki" }),
    { flag: "wx", mode: 0o644 },
  );
  await writeFile(
    join(options.keysFolder, KEYS_FILE),
    `${JSON.stringify({ keys: [...entries, entry] }, null, 2)}\n`,
    { mode: 0o644 },
  );
  return id;
}

function isNewKeyRole(value: string): value is NewKeyRole {
  return newKeyRoles.some((role) => role === value);
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        role: { type: "string" },
        "private-out": { type: "string" },
        "keys-dir": { type: "string", default: pinnedKeysFolder },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const { role, "private-out": privateOut } = values;
  if (role === undefined || !isNewKeyRole(role) || privateOut === undefined || privateOut === "") {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const id = await generateReleaseKey({
    role,
    privateOut,
    keysFolder: values["keys-dir"],
    repository,
  });
  process.stdout.write(
    `Made the ${role} key ${id}: its private key is in ${privateOut}, its public key in ` +
      `${join(values["keys-dir"], `${id}.pem`)}.\n`,
  );
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
