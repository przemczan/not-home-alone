import type { Db } from "../database/open.ts";
import type { ModuleRegistry } from "./module-registry.ts";

export interface MemberTimeZonesChangeDependencies {
  readonly registry: ModuleRegistry;
  /** The connection the change's transaction runs on, so every module's writes are part of it. */
  readonly db: Db;
}

/**
 * Tells every module, switched off or not, that members' time zones changed, so each re-times the
 * reminders it worked out in them (docs/modules/decisions/0013-module-contract-as-built.md). Runs
 * in the change's open transaction: a handler that throws rolls the change back.
 */
export class MemberTimeZonesChange {
  readonly #registry: ModuleRegistry;
  readonly #db: Db;

  constructor(dependencies: MemberTimeZonesChangeDependencies) {
    this.#registry = dependencies.registry;
    this.#db = dependencies.db;
  }

  changed(familyId: string, memberIds: readonly string[]): void {
    if (memberIds.length === 0) return;
    for (const module of this.#registry.all()) {
      module.memberTimeZonesChanged?.({ tx: this.#db, familyId, memberIds });
    }
  }
}
