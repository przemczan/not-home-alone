import type { Language } from "@nothomealone/translations";
import { memberTimeZone, type ListMembers } from "./modules/accounts/index.ts";
import type {
  NotificationRecipient,
  NotificationRecipients,
} from "./platform/notifications/index.ts";

/**
 * The family's members as notifications reach them, read from accounts and the family's time zone
 * at each delivery; a removed member is never one.
 */
export function accountRecipients(
  listMembers: () => ListMembers,
  familyId: string,
  defaultLanguage: Language,
  familyTimeZone: () => string,
): NotificationRecipients {
  const current = (): NotificationRecipient[] => {
    const familyZone = familyTimeZone();
    return listMembers()
      .execute(familyId)
      .filter((member) => member.removedAt === null)
      .map((member) => ({
        memberId: member.id,
        role: member.role,
        isAdmin: member.isAdmin,
        language: member.language ?? defaultLanguage,
        disabled: member.disabledAt !== null,
        timeZone: memberTimeZone(member, familyZone),
        email: member.email,
      }));
  };
  return {
    find: (memberIds) => current().filter((member) => memberIds.includes(member.memberId)),
    admins: () => current().filter((member) => member.isAdmin),
  };
}
