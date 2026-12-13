import type { Role } from "../domain/member.ts";
import type { AuditOrigin } from "./audit-recorder.ts";

/** A member's permission on a module: edit, view, or none, which hides the module from them. */
export type Permission = "edit" | "view" | "none";

/** The member whose permissions are read or set. */
export interface PermissionHolder {
  readonly memberId: string;
  readonly role: Role;
  readonly isAdmin: boolean;
}

/** A member's permission on one module, with their role's default and whether it differs. */
export interface MemberModulePermission {
  readonly key: string;
  readonly permission: Permission;
  readonly roleDefault: Permission;
  readonly overridden: boolean;
}

/**
 * Members' permissions on modules, which the platform keeps and every check asks
 * (docs/accounts-and-access/decisions/0011-permissions-and-item-ownership.md). Accounts decides
 * who may change whose.
 */
export interface ModulePermissionsPort {
  /** The member's permission on every module of the instance. */
  listFor(member: PermissionHolder): readonly MemberModulePermission[];
  /**
   * Sets the member's permission on the modules given, records it in the audit log, and tells the
   * member's open screens; answers every module's permission as it is now.
   */
  setFor(
    member: PermissionHolder,
    changes: Readonly<Record<string, Permission>>,
    by: { readonly actorMemberId: string; readonly origin: AuditOrigin },
  ): Promise<readonly MemberModulePermission[]>;
}
