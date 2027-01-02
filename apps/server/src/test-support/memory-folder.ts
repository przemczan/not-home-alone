import { accessSync, constants } from "node:fs";
import { tmpdir } from "node:os";

/** Linux's folder kept in memory. A container gives it 64 MB unless told otherwise. */
const LINUX_MEMORY_FOLDER = "/dev/shm";

/**
 * Where a test that syncs its files many times makes its folder: in memory, where a sync never
 * waits for a busy disk, or the temporary folder on a system without one. For small data only.
 */
export function memoryFolder(): string {
  try {
    accessSync(LINUX_MEMORY_FOLDER, constants.W_OK);
    return LINUX_MEMORY_FOLDER;
  } catch {
    return tmpdir();
  }
}
