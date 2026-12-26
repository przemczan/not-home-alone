import type { TaskActor, TaskViewer } from "../domain/task-permissions.ts";
import type { Members } from "../ports/members.ts";

/** Who reads the family's tasks: a member, or an integration session, whose `memberId` is null. */
export interface Viewer extends TaskViewer {
  readonly familyId: string;
}

/** The signed-in member who reads or changes tasks, in their family, with their permission now. */
export interface Actor extends TaskActor {
  readonly familyId: string;
}

/** The caller as tasks' rules need them: who they are and their permission on tasks now. */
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
