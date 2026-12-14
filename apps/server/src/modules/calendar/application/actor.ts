import type { CalendarActor } from "../domain/event-permissions.ts";
import type { Members } from "../ports/members.ts";

/** The signed-in member who reads or changes events, in their family, with their permission now. */
export interface Actor extends CalendarActor {
  readonly familyId: string;
}

/** The caller as the calendar's rules need them: who they are and their permission on it now. */
export function actorOf(
  caller: Omit<Actor, "permission">,
  members: Pick<Members, "permissionOf">,
): Actor {
  return {
    familyId: caller.familyId,
    memberId: caller.memberId,
    role: caller.role,
    isAdmin: caller.isAdmin,
    permission: members.permissionOf(caller),
  };
}
