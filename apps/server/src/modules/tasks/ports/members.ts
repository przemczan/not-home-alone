import type { TaskActor, TaskPermission } from "../domain/task-permissions.ts";

/** A member of the family as tasks sees them: never a removed one. */
export interface Member {
  readonly memberId: string;
  readonly displayName: string;
  readonly role: "parent" | "child";
}

/** The family's members and their permission on tasks, which giving and approving a task need. */
export interface Members {
  /** The member, or undefined for a removed or unknown one. */
  find(memberId: string): Member | undefined;
  /** Every member who isn't removed, in no particular order. */
  list(): readonly Member[];
  /** The family's Parents who aren't removed, in no particular order: who approves a task. */
  parents(): readonly Member[];
  /** The member's permission on tasks now. */
  permissionOf(member: Omit<TaskActor, "permission">): TaskPermission;
}
