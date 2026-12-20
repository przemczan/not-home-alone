import type { Language } from "@nothomealone/translations";
import type { ListMembers } from "./modules/accounts/index.ts";
import type { ModuleMember, ModuleMembers, ModulePermissions } from "./platform/modules/index.ts";

/**
 * The family's members as modules read them, from accounts and the module permissions at each
 * call; a removed member is never one.
 */
export function accountMembers(
  listMembers: () => ListMembers,
  permissions: () => ModulePermissions,
  familyId: string,
  defaultLanguage: Language,
): ModuleMembers {
  const current = (): ModuleMember[] =>
    listMembers()
      .execute(familyId)
      .filter((member) => member.removedAt === null)
      .map((member) => ({
        memberId: member.id,
        displayName: member.displayName,
        role: member.role,
        disabled: member.disabledAt !== null,
        birthday: member.birthday,
        joinedAt: member.createdAt,
        language: member.language ?? defaultLanguage,
      }));
  return {
    find: (memberId) => current().find((member) => member.memberId === memberId),
    list: current,
    parents: () => current().filter((member) => member.role === "parent"),
    permissionFor: (member, moduleKey) => permissions().permissionFor(member, moduleKey),
  };
}
