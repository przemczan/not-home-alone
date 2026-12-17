// Writes a release folder's SHA256SUMS, listing every file in it, for releases assembled outside
// assemble.ts, such as the app's mobile-v releases (docs/mobile-app/releasing.md). Built-in modules
// only, so the signing job runs it with no install.
//
//   node scripts/release/write-sums.ts --folder <release folder>
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SUMS_FILE, writeSums } from "./checksums.ts";

const USAGE = "Usage: node scripts/release/write-sums.ts --folder <release folder>";

async function main(): Promise<number> {
  let folder: string | undefined;
  try {
    ({
      values: { folder },
    } = parseArgs({ options: { folder: { type: "string" } }, strict: true }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }
  if (folder === undefined) {
    process.stderr.write(`Give --folder.\n${USAGE}\n`);
    return 2;
  }
  process.stdout.write(await writeSums(folder));
  process.stdout.write(`Wrote ${join(folder, SUMS_FILE)}\n`);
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
