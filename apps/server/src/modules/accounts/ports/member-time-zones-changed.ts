/**
 * Tells the modules a member's own time zone changed, so they re-time the reminders worked out in
 * it (docs/accounts-and-access/decisions/0025-member-time-zone.md).
 */
export interface MemberTimeZonesChanged {
  /**
   * Runs in the change's open transaction, on the connection accounts' transactions run on, so a
   * failure rolls the change back.
   */
  changed(familyId: string, memberIds: readonly string[]): void;
}
