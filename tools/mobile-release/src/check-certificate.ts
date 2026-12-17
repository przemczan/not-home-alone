// Checks that a built APK is signed by the release key alone, from apksigner's output.
//
//   node tools/mobile-release/src/check-certificate.ts <apksigner --print-certs output file>
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import {
  certificatesInApksignerOutput,
  isPlaceholder,
  RELEASE_CERTIFICATE_PATH,
  readReleaseCertificate,
} from "./release-certificate.ts";

const USAGE =
  "Usage: node tools/mobile-release/src/check-certificate.ts <apksigner --print-certs output file>";

/** The problem with the signers, against the committed fingerprint; null when there is none. */
export function certificateProblem(expected: string, signers: readonly string[]): string | null {
  if (isPlaceholder(expected)) {
    return `${RELEASE_CERTIFICATE_PATH} holds the placeholder; set it first: docs/mobile-app/releasing.md`;
  }
  if (signers.length !== 1) {
    return `The APK should have exactly one signer, the release key; it has ${signers.length}`;
  }
  if (signers[0] !== expected) {
    return `The APK is signed by ${signers[0]}, not the release certificate ${expected} of ${RELEASE_CERTIFICATE_PATH}`;
  }
  return null;
}

async function main(): Promise<number> {
  let positionals;
  try {
    ({ positionals } = parseArgs({ allowPositionals: true, strict: true }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const [file] = positionals;
  if (file === undefined || positionals.length !== 1) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const expected = await readReleaseCertificate(process.cwd());
  const signers = certificatesInApksignerOutput(await readFile(file, "utf8"));
  const problem = certificateProblem(expected, signers);
  if (problem !== null) {
    process.stderr.write(`${problem}\n`);
    return 1;
  }
  process.stdout.write(`Signed by the release certificate ${expected}\n`);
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
