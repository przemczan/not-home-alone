import type { ModuleDiskSpace } from "../platform/modules/index.ts";

/**
 * The data volume of a module test whose modules write nothing beside the storage port: ample free
 * space, no reserve and a free space check that does nothing.
 */
export const unusedDiskSpace: ModuleDiskSpace = {
  freeBytes: async () => Number.MAX_SAFE_INTEGER,
  reserveBytes: () => 0,
  checkFreeSpace: async () => undefined,
};
