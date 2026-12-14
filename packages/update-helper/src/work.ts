import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { clearStaged } from "./journal.ts";
import type { HelperPaths } from "./paths.ts";

/** Where verify copies the downloads, and unpacks the release. */
export function workPaths(paths: HelperPaths) {
  return {
    downloads: join(paths.workFolder, "downloads"),
    unpacked: join(paths.workFolder, "release"),
  } as const;
}

/** Removes what verify staged: the work folder and staged.json. */
export async function clearWork(paths: HelperPaths): Promise<void> {
  await rm(paths.workFolder, { recursive: true, force: true });
  await clearStaged(paths);
}

/** An empty work folder, root's alone. */
export async function freshWork(paths: HelperPaths): Promise<void> {
  await clearWork(paths);
  await mkdir(workPaths(paths).downloads, { recursive: true, mode: 0o700 });
}
