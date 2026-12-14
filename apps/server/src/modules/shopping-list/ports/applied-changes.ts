/**
 * The offline changes each member sent that were applied, by the id the device made for each: a
 * tick's, untick's or edit's `Idempotency-Key`, or an added item's id. Kept per member, so one
 * member's id never stands for another's change.
 */
export interface AppliedChanges {
  /** Whether the member's change with this id was applied and is still remembered. */
  wasApplied(familyId: string, memberId: string, changeId: string): boolean;
  /**
   * Remembers that the member's change with this id, not remembered yet, was applied at
   * `appliedAt`, and forgets the family's changes applied more than 30 days before it.
   */
  record(familyId: string, memberId: string, changeId: string, appliedAt: Date): void;
}
