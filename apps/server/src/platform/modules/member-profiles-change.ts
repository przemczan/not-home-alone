import type { Db } from "../database/open.ts";
import type { ModuleRegistry } from "./module-registry.ts";

export interface MemberProfilesChangeDependencies {
  readonly registry: ModuleRegistry;
  /** The connection the change's transaction runs on, so every module's writes are part of it. */
  readonly db: Db;
}

/**
 * Tells every module, switched off or not, that members joined the family or their profile
 * birthday changed, so each re-syncs what it works out from their profiles, such as birthday
 * reminders (docs/modules/decisions/0014-member-change-hooks.md). Runs in the change's open
 * transaction: a handler that throws rolls the change back.
 */
export class MemberProfilesChange {
  readonly #registry: ModuleRegistry;
  readonly #db: Db;

  constructor(dependencies: MemberProfilesChangeDependencies) {
    this.#registry = dependencies.registry;
    this.#db = dependencies.db;
  }

  changed(familyId: string, memberIds: readonly string[]): void {
    if (memberIds.length === 0) return;
    for (const module of this.#registry.all()) {
      module.memberProfilesChanged?.({ tx: this.#db, familyId, memberIds });
    }
  }
}
