// Signs a release folder's SHA256SUMS with one or more pinned ed25519 keys, writing SHA256SUMS.sig
// (docs/installation/decisions/0013-release-signing.md). Built-in modules only, so the signing job
// runs it with no install. The private key is read from an environment variable or a file, and is
// never written or printed.
//
//   node scripts/release/sign.ts [--folder dist/release] [--keys deploy/keys/release-signing]
//     (--key-env NAME | --key-file path) [...] [--append]
import { createPrivateKey, createPublicKey, type KeyObject } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { checkSums, SUMS_FILE } from "./checksums.ts";
import { keyId, loadPinnedKeys, pinnedKeysFolder } from "./keys.ts";
import {
  formatSignatures,
  MAX_SIGNATURES,
  parseSignatures,
  type Signature,
  SIGNATURES_FILE,
  signSums,
  verifySums,
} from "./signing.ts";

const USAGE =
  "Usage: node scripts/release/sign.ts [--folder dist/release] [--keys <pinned keys folder>] " +
  "(--key-env NAME | --key-file path) [...] [--append]";

export class SignError extends Error {
  override readonly name = "SignError";
}

/** Where a private key comes from, as the error names it: never the key itself. */
export interface KeySource {
  readonly name: string;
  readonly pem: string;
}

function privateKeyOf(source: KeySource): KeyObject {
  let privateKey;
  try {
    privateKey = createPrivateKey({ key: source.pem, format: "pem" });
  } catch {
    throw new SignError(`${source.name} doesn't hold a private key in PEM`);
  }
  if (privateKey.asymmetricKeyType !== "ed25519") {
    throw new SignError(`${source.name} doesn't hold an ed25519 key`);
  }
  return privateKey;
}

async function readExisting(file: string): Promise<Signature[]> {
  try {
    return parseSignatures(await readFile(file, "utf8"));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
}

/**
 * Signs `<folder>/SHA256SUMS` once its files match it, with keys the folder `keysFolder` pins.
 * `append` keeps the lines already in SHA256SUMS.sig, such as when adding an offline key's line;
 * a kept line by a pinned key must still verify. Returns the ids of the keys that signed now.
 */
export async function signRelease(options: {
  readonly folder: string;
  readonly keysFolder: string;
  readonly sources: readonly KeySource[];
  readonly append: boolean;
}): Promise<string[]> {
  const sums = await readFile(join(options.folder, SUMS_FILE));
  await checkSums(options.folder, sums.toString("utf8"));
  const pinnedKeys = await loadPinnedKeys(options.keysFolder);
  const privateKeys = options.sources.map((source) => {
    const privateKey = privateKeyOf(source);
    const id = keyId(createPublicKey(privateKey));
    if (!pinnedKeys.some((key) => key.id === id)) {
      throw new SignError(
        `${source.name} holds the key ${id}, which ${options.keysFolder} doesn't pin`,
      );
    }
    return privateKey;
  });

  const signaturesFile = join(options.folder, SIGNATURES_FILE);
  const existing = options.append ? await readExisting(signaturesFile) : [];
  const added = signSums(sums, privateKeys);
  const all = [...existing, ...added];
  if (all.length > MAX_SIGNATURES) {
    throw new SignError(
      `${SIGNATURES_FILE} would hold ${all.length} lines, at most ${MAX_SIGNATURES}`,
    );
  }
  const text = formatSignatures(all);
  // Never writes a file a verifier would refuse: a key that signed twice, or a kept line over an
  // earlier SHA256SUMS.
  verifySums(sums, text, pinnedKeys);
  await writeFile(signaturesFile, text, { mode: 0o644 });
  return added.map((signature) => signature.keyId);
}

async function readSources(
  envNames: readonly string[],
  files: readonly string[],
): Promise<KeySource[]> {
  const fromEnv = envNames.map((name) => {
    const pem = process.env[name];
    if (pem === undefined || pem === "")
      throw new SignError(`The environment variable ${name} is not set`);
    return { name, pem };
  });
  const fromFiles = await Promise.all(
    files.map(async (file) => ({ name: file, pem: await readFile(file, "utf8") })),
  );
  return [...fromEnv, ...fromFiles];
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        folder: { type: "string", default: "dist/release" },
        keys: { type: "string", default: pinnedKeysFolder },
        "key-env": { type: "string", multiple: true, default: [] },
        "key-file": { type: "string", multiple: true, default: [] },
        append: { type: "boolean", default: false },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  if (values["key-env"].length + values["key-file"].length === 0) {
    process.stderr.write(`Give at least one --key-env or --key-file.\n${USAGE}\n`);
    return 2;
  }
  const signers = await signRelease({
    folder: values.folder,
    keysFolder: values.keys,
    sources: await readSources(values["key-env"], values["key-file"]),
    append: values.append,
  });
  process.stdout.write(`Signed ${join(values.folder, SUMS_FILE)} with ${signers.join(", ")}\n`);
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
