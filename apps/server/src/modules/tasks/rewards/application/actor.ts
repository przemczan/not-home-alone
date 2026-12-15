import type { RewardsActor } from "../domain/rewards-permissions.ts";
import type { Caller, Members } from "../ports/members.ts";

/** The signed-in member who reads or changes points and rewards, in their family, with their permission now. */
export interface Actor extends RewardsActor {
  readonly familyId: string;
}

/** The caller as rewards' rules need them: who they are and their permission on rewards now. */
export function actorOf(
  caller: Caller & { readonly familyId: string },
  members: Pick<Members, "permissionOf">,
): Actor {
  return {
    familyId: caller.familyId,
    memberId: caller.memberId,
    role: caller.role,
    permission: members.permissionOf(caller),
  };
}
