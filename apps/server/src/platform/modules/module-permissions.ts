import type { Caller } from "../http/caller.ts";
import type { Permission } from "./module-definition.ts";
import type { ModuleRegistry } from "./module-registry.ts";

/** Who a permission is looked up for. */
export type PermissionHolder = Pick<Caller, "role" | "isAdmin">;

/**
 * Members' permissions on modules (docs/modules/decisions/0010-permissions-and-role-defaults.md):
 * the one place every check asks, and where part 4 adds the admin's changes per member.
 */
export class ModulePermissions {
  readonly #registry: ModuleRegistry;

  constructor(registry: ModuleRegistry) {
    this.#registry = registry;
  }

  /**
   * The member's permission on the module: their role's default, as the module declares it. Being
   * an admin changes nothing by itself; an unknown module is `none`.
   */
  permissionFor(member: PermissionHolder, moduleKey: string): Permission {
    return this.#registry.get(moduleKey)?.roleDefaults[member.role] ?? "none";
  }
}
