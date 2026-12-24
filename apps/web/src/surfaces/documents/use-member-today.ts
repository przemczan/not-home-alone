import { useOwnProfile } from "../../api/profile.ts";
import { useSession } from "../../api/session.ts";
import { useTodayIn } from "../../shell/today.ts";

/**
 * Today in the member's own time zone, else the family's, as the server counts what expires soon
 * and when a reminder is due (docs/documents/spec.md, Expiring soon and expired).
 */
export function useMemberToday(): string {
  const session = useSession();
  const profile = useOwnProfile();
  const familyZone = session.data?.signedIn === true ? session.data.family.timeZone : undefined;
  return useTodayIn(profile.data?.timeZone ?? familyZone);
}
