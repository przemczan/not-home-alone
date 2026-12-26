import { and, eq } from "drizzle-orm";
import type { AuditLog } from "../audit/audit-log.ts";
import type { AuditOrigin } from "../audit/audit-entry.ts";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { memberModulePermissions } from "../database/schema.ts";
import type { DomainEventBus } from "../events/domain-event-bus.ts";
import type { Caller } from "../http/caller.ts";
import { MemberPermissionChanged } from "./member-permission-changed.ts";
import type { ModuleDefinition, Permission } from "./module-definition.ts";
import type { ModuleRegistry } from "./module-registry.ts";

/** Who a permission is looked up for. */
export type PermissionHolder = Pick<Caller, "memberId" | "role" | "isAdmin">;

/** A member's permission on one module, with where it comes from. */
export interface MemberModulePermission {
  readonly key: string;
  readonly permission: Permission;
  /** Their role's default, as the module declares it. */
  readonly roleDefault: Permission;
  /** Whether a permission is set for the member, differing from the role's default. */
  readonly overridden: boolean;
}

/** Who changes a member's permissions, and from where, as the audit log records it. */
export interface PermissionChangeOrigin {
  readonly actorMemberId: string;
  readonly origin: AuditOrigin;
}

export interface ModulePermissionsDependencies {
  readonly registry: ModuleRegistry;
  readonly db: Db;
  /** The instance's family, whose members' permissions these are. */
  readonly familyId: string;
  readonly events: DomainEventBus;
  readonly clock: Clock;
  /** Where each change of a member's permissions is recorded. */
  readonly auditLog: Pick<AuditLog, "record">;
}

/**
 * Members' permissions on modules (docs/modules/decisions/0010-permissions-and-role-defaults.md):
 * the one place every check asks. Each member has their role's default, unless a Parent or an admin
 * set another for them (docs/accounts-and-access/decisions/0011-permissions-and-item-ownership.md).
 * Read from memory on every check, so a change takes effect at once with no restart.
 */
export class ModulePermissions {
  readonly #registry: ModuleRegistry;
  readonly #db: Db;
  readonly #familyId: string;
  readonly #events: DomainEventBus;
  readonly #clock: Clock;
  readonly #auditLog: Pick<AuditLog, "record">;
  /** Each member's permissions that differ from their role's default, by member, then module. */
  readonly #overrides = new Map<string, Map<string, Permission>>();

  /** Loads the family's permissions set per member. */
  constructor(dependencies: ModulePermissionsDependencies) {
    this.#registry = dependencies.registry;
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#events = dependencies.events;
    this.#clock = dependencies.clock;
    this.#auditLog = dependencies.auditLog;
    const rows = this.#db
      .select({
        memberId: memberModulePermissions.memberId,
        moduleKey: memberModulePermissions.moduleKey,
        permission: memberModulePermissions.permission,
      })
      .from(memberModulePermissions)
      .where(eq(memberModulePermissions.familyId, this.#familyId))
      .all();
    for (const row of rows) this.#remember(row.memberId, row.moduleKey, row.permission);
  }

  /**
   * The member's permission on the module: the one set for them, otherwise their role's default.
   * Being an admin changes nothing by itself, except on a module only admins have; an unknown
   * module is `none`.
   */
  permissionFor(member: PermissionHolder, moduleKey: string): Permission {
    const module = this.#registry.get(moduleKey);
    if (module === undefined) return "none";
    if (module.adminsOnly === true) return member.isAdmin ? "edit" : "none";
    return (
      this.#overrides.get(member.memberId)?.get(moduleKey) ?? this.#roleDefault(member, moduleKey)
    );
  }

  /**
   * The member's permission on every module one can be set on, in the order the registry has them:
   * a module only admins have isn't among them.
   */
  listFor(member: PermissionHolder): readonly MemberModulePermission[] {
    return this.#settable().map((module) => {
      const roleDefault = this.#roleDefault(member, module.key);
      const override = this.#overrides.get(member.memberId)?.get(module.key);
      return {
        key: module.key,
        permission: override ?? roleDefault,
        roleDefault,
        overridden: override !== undefined,
      };
    });
  }

  /**
   * Sets the member's permission on each module given, skipping unknown modules, those only admins
   * have and those already at that permission. One that matches the role's default removes the
   * member's own, so they follow any later change to the default. Saves the changes with one audit
   * entry, calling each changed module's `accessLost` (for none) and `permissionChanged` in the same
   * transaction, then publishes a {@link MemberPermissionChanged} for each changed module.
   *
   * @returns the member's permission on every module, as it is now.
   */
  async setFor(
    member: PermissionHolder,
    changes: Readonly<Record<string, Permission>>,
    { actorMemberId, origin }: PermissionChangeOrigin,
  ): Promise<readonly MemberModulePermission[]> {
    const changed = Object.entries(changes)
      .filter(([moduleKey]) => this.#settable().some(({ key }) => key === moduleKey))
      .map(([moduleKey, after]) => ({
        moduleKey,
        before: this.permissionFor(member, moduleKey),
        after,
        roleDefault: this.#roleDefault(member, moduleKey),
      }))
      .filter(({ before, after }) => before !== after);
    if (changed.length === 0) return this.listFor(member);

    const at = this.#clock.now();
    const overridesBefore = new Map(this.#overrides.get(member.memberId));
    try {
      this.#db.transaction(
        () => {
          for (const { moduleKey, after, roleDefault } of changed) {
            if (after === roleDefault) this.#deleteRow(member.memberId, moduleKey);
            else this.#upsertRow(member.memberId, moduleKey, after, at, actorMemberId);
            // Before the hooks, so a module reading permissions in them reads the new ones.
            if (after === roleDefault) this.#overrides.get(member.memberId)?.delete(moduleKey);
            else this.#remember(member.memberId, moduleKey, after);
          }
          // In the change's transaction, so what reaches the module with no session stops at once
          // and what a module works out from permissions commits with them.
          for (const { moduleKey, after } of changed) {
            const module = this.#registry.get(moduleKey);
            const context = { tx: this.#db, familyId: this.#familyId, memberId: member.memberId };
            if (after === "none") module?.accessLost?.(context);
            module?.permissionChanged?.(context);
          }
          this.#auditLog.record({
            type: "member.permissions-changed",
            details: {
              changes: changed.map(({ moduleKey, before, after }) => ({
                module: moduleKey,
                before,
                after,
              })),
            },
            actor: { kind: "member", memberId: actorMemberId },
            targetMemberId: member.memberId,
            outcome: "succeeded",
            origin,
          });
        },
        { behavior: "immediate" },
      );
    } catch (error) {
      // The change rolled back, so the permissions held in memory go back with it.
      this.#overrides.set(member.memberId, overridesBefore);
      throw error;
    }

    for (const { moduleKey, after } of changed) {
      await this.#events.publish(
        new MemberPermissionChanged({
          memberId: member.memberId,
          moduleKey,
          permission: after,
          byMemberId: actorMemberId,
          at,
        }),
      );
    }
    return this.listFor(member);
  }

  /**
   * Deletes the permissions set for a member being removed, in the removal's open transaction;
   * call {@link forget} once it commits.
   */
  deleteForMember(memberId: string): void {
    this.#db
      .delete(memberModulePermissions)
      .where(
        and(
          eq(memberModulePermissions.familyId, this.#familyId),
          eq(memberModulePermissions.memberId, memberId),
        ),
      )
      .run();
  }

  /** Forgets the permissions set for a removed member, whose rows are gone. */
  forget(memberId: string): void {
    this.#overrides.delete(memberId);
  }

  #settable(): readonly ModuleDefinition[] {
    return this.#registry.all().filter((module) => module.adminsOnly !== true);
  }

  #roleDefault(member: PermissionHolder, moduleKey: string): Permission {
    return this.#registry.get(moduleKey)?.roleDefaults[member.role] ?? "none";
  }

  #remember(memberId: string, moduleKey: string, permission: Permission): void {
    let overrides = this.#overrides.get(memberId);
    if (overrides === undefined) {
      overrides = new Map();
      this.#overrides.set(memberId, overrides);
    }
    overrides.set(moduleKey, permission);
  }

  #upsertRow(
    memberId: string,
    moduleKey: string,
    permission: Permission,
    at: Date,
    byMemberId: string,
  ): void {
    this.#db
      .insert(memberModulePermissions)
      .values({
        familyId: this.#familyId,
        memberId,
        moduleKey,
        permission,
        changedAt: at,
        changedByMemberId: byMemberId,
      })
      .onConflictDoUpdate({
        target: [
          memberModulePermissions.familyId,
          memberModulePermissions.memberId,
          memberModulePermissions.moduleKey,
        ],
        set: { permission, changedAt: at, changedByMemberId: byMemberId },
      })
      .run();
  }

  #deleteRow(memberId: string, moduleKey: string): void {
    this.#db
      .delete(memberModulePermissions)
      .where(
        and(
          eq(memberModulePermissions.familyId, this.#familyId),
          eq(memberModulePermissions.memberId, memberId),
          eq(memberModulePermissions.moduleKey, moduleKey),
        ),
      )
      .run();
  }
}
