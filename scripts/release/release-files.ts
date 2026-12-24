// Which app each file of a release belongs to, and the carrying over of an app's files from an earlier
// release when Release doesn't bump it (docs/installation/decisions/0025-one-release-for-both-apps.md).
// The earlier release is verified against its signed SHA256SUMS first, so only files signed before
// are carried over; the new release's SHA256SUMS lists and signs them again. Built-in modules only,
// so the job runs it with no install.
//
//   node scripts/release/release-files.ts --app web|mobile --from <earlier release folder> --to <folder>
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SUMS_FILE } from "./checksums.ts";
import { pinnedKeysFolder } from "./keys.ts";
import { SIGNATURES_FILE } from "./signing.ts";
import { verifyRelease } from "./verify.ts";

const USAGE =
  "Usage: node scripts/release/release-files.ts --app web|mobile --from <folder> --to <folder>";

type App = "web" | "mobile";

/** The mobile app's files: the signed APK, the Play bundle and the APK's R8 mapping, as Release names them. */
const MOBILE_FILE = /^nothomealone-\d+\.\d+\.\d+(?:-beta\.\d+)?(?:\.(?:apk|aab)|-mapping\.txt)$/;

/** The app a release file belongs to; null for SHA256SUMS and its signatures, which cover both. */
export function appOfFile(name: string): App | null {
  if (name === SUMS_FILE || name === SIGNATURES_FILE) return null;
  return MOBILE_FILE.test(name) ? "mobile" : "web";
}

/** Copies the app's files from a verified release folder; returns their names. */
export async function carryFiles(options: {
  readonly app: App;
  readonly from: string;
  readonly to: string;
  readonly keysFolder: string;
}): Promise<string[]> {
  await verifyRelease(options.from, options.keysFolder);
  const names = (await readdir(options.from)).filter((name) => appOfFile(name) === options.app);
  if (names.length === 0) {
    throw new Error(`${options.from} holds no file of the ${options.app} app`);
  }
  await mkdir(options.to, { recursive: true });
  for (const name of names) await copyFile(join(options.from, name), join(options.to, name));
  return names.toSorted();
}

async function main(): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      options: { app: { type: "string" }, from: { type: "string" }, to: { type: "string" } },
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  const { app, from, to } = values;
  if ((app !== "web" && app !== "mobile") || from === undefined || to === undefined) {
    process.stderr.write(`${USAGE}\n`);
    return 2;
  }
  const names = await carryFiles({ app, from, to, keysFolder: pinnedKeysFolder });
  process.stdout.write(`Carried over:\n${names.map((name) => `  ${name}\n`).join("")}`);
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
