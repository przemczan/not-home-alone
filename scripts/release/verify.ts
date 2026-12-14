// Checks a release folder as a server would before installing it: SHA256SUMS lists exactly the
// folder's files with their hashes, and SHA256SUMS.sig verifies against the pinned keys. Fails
// closed (docs/installation/decisions/0013-release-signing.md).
//
//   node scripts/release/verify.ts <folder> [--keys deploy/keys/release-signing]
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { checkSums, SUMS_FILE } from "./checksums.ts";
import { loadPinnedKeys, pinnedKeysFolder } from "./keys.ts";
import { SIGNATURES_FILE, verifySums } from "./signing.ts";

const USAGE = "Usage: node scripts/release/verify.ts <folder> [--keys <pinned keys folder>]";

export class VerifyError extends Error {
  override readonly name = "VerifyError";
}

async function readRequired(folder: string, name: string): Promise<Buffer> {
  try {
    return await readFile(join(folder, name));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      throw new VerifyError(`${folder} has no ${name}`);
    }
    throw error;
  }
}

/** The ids of the pinned keys that signed the release; throws on anything that doesn't check out. */
export async function verifyRelease(folder: string, keysFolder: string): Promise<string[]> {
  const sums = await readRequired(folder, SUMS_FILE);
  await checkSums(folder, sums.toString("utf8"));
  const signatures = await readRequired(folder, SIGNATURES_FILE);
  return verifySums(sums, signatures.toString("utf8"), await loadPinnedKeys(keysFolder));
}

async function main(): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      options: { keys: { type: "string" } },
      allowPositionals: true,
      strict: true,
    });
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const [folder, ...extra] = parsed.positionals;
  if (folder === undefined || extra.length > 0) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const signers = await verifyRelease(folder, parsed.values.keys ?? pinnedKeysFolder);
  process.stdout.write(`${folder}: ${SUMS_FILE} matches and is signed by ${signers.join(", ")}\n`);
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
