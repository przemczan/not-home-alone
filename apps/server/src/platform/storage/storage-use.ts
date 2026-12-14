import type { StorageUse } from "@nothomealone/contracts";
import type { Db } from "../database/open.ts";
import type { ModuleRegistry } from "../modules/module-registry.ts";

export interface StorageUseDependencies {
  /** Every registered module, on or off: a switched-off module's files still take space. */
  readonly registry: Pick<ModuleRegistry, "all">;
  readonly db: Db;
  readonly familyId: string;
}

/**
 * How much space each module's files take, per member, for Settings › Files: asks every module that
 * declares files, largest first, and each module's members largest first.
 */
export function readStorageUse({ registry, db, familyId }: StorageUseDependencies): StorageUse {
  const modules = registry.all().flatMap((module) => {
    if (module.files === undefined) return [];
    const members = module.files
      .storageUse({ tx: db, familyId })
      .map(({ memberId, bytes, fileCount }) => ({ memberId, bytes, fileCount }))
      .toSorted((a, b) => b.bytes - a.bytes || a.memberId.localeCompare(b.memberId));
    const totalBytes = members.reduce((total, member) => total + member.bytes, 0);
    return [{ key: module.key, totalBytes, members }];
  });
  return {
    modules: modules.toSorted((a, b) => b.totalBytes - a.totalBytes || a.key.localeCompare(b.key)),
  };
}
