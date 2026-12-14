import { existsSync, readFileSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import type { DataPaths } from "./paths.ts";

const OWNER_ONLY = 0o600;

/**
 * A restore stopped between its first and last rename: the data is part old, part restored, so
 * nothing may run on it until the same restore runs again to the end.
 */
export class InterruptedRestoreError extends Error {
  override readonly name = "InterruptedRestoreError";
  /** The restore's source, as the marker names it. */
  readonly source: string;

  constructor(source: string) {
    super(`A restore was interrupted; run restore ${source} again`);
    this.source = source;
  }
}

/** Throws {@link InterruptedRestoreError} while a restore's marker is in the data folder. */
export function assertNoInterruptedRestore(paths: Pick<DataPaths, "restoreMarker">): void {
  if (!existsSync(paths.restoreMarker)) return;
  throw new InterruptedRestoreError(readFileSync(paths.restoreMarker, "utf8").trim());
}

/** Written right before a restore's swap; names the source to run again if it stops midway. */
export async function writeRestoreMarker(
  paths: Pick<DataPaths, "restoreMarker">,
  source: string,
): Promise<void> {
  await writeFile(paths.restoreMarker, `${source}\n`, { mode: OWNER_ONLY, flush: true });
}

export async function removeRestoreMarker(paths: Pick<DataPaths, "restoreMarker">): Promise<void> {
  await rm(paths.restoreMarker, { force: true });
}
