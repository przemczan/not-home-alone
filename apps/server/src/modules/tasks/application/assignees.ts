import { AssigneeNotAllowed } from "../domain/errors.ts";
import type { Member, Members } from "../ports/members.ts";

/**
 * Throws `AssigneeNotAllowed` unless the member may be given a task: still in the family, with view
 * or edit on tasks (docs/tasks/decisions/0005-giving-tasks.md). Being an admin adds nothing to a
 * module permission, so it isn't asked.
 */
export function checkAssignee(members: Members, memberId: string): void {
  if (!mayBeGiven(members, memberId)) throw new AssigneeNotAllowed();
}

/** Whether the member may be given a task, by the rules of {@link checkAssignee}. */
export function mayBeGiven(members: Members, memberId: string): boolean {
  const member = members.find(memberId);
  return member !== undefined && maySeeTasks(members, member);
}

/** The members a task may be given to: those with view or edit on tasks, by display name. */
export class ListAssignees {
  readonly #members: Members;

  constructor(members: Members) {
    this.#members = members;
  }

  execute(): Member[] {
    return this.#members
      .list()
      .filter((member) => maySeeTasks(this.#members, member))
      .toSorted(
        (a, b) =>
          a.displayName.localeCompare(b.displayName) ||
          (a.memberId < b.memberId ? -1 : a.memberId > b.memberId ? 1 : 0),
      );
  }
}

function maySeeTasks(members: Members, member: Member): boolean {
  return members.permissionOf({ ...member, isAdmin: false }) !== "none";
}
