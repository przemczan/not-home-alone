import type { AppliedChanges } from "../ports/applied-changes.ts";
import type { Actor } from "./actor.ts";

/**
 * Whether the member sent this change before and it was applied, so it must apply nothing again
 * (docs/live-updates/decisions/0007-shopping-list-offline-queue.md); a change without an id is
 * never a repeat.
 */
export function isRepeat(
  applied: AppliedChanges,
  actor: Actor,
  changeId: string | undefined,
): boolean {
  return changeId !== undefined && applied.wasApplied(actor.familyId, actor.memberId, changeId);
}

/**
 * Remembers the member's change as applied, when it has an id: called in the change's transaction
 * once it succeeded, so a refused change is never remembered and may be sent again.
 */
export function rememberApplied(
  applied: AppliedChanges,
  actor: Actor,
  changeId: string | undefined,
  at: Date,
): void {
  if (changeId !== undefined) applied.record(actor.familyId, actor.memberId, changeId, at);
}
