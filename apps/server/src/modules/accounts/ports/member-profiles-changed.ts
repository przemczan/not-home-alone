/**
 * Tells the modules a member joined the family or their profile birthday changed, so they re-sync
 * what they work out from it, such as birthday reminders
 * (docs/accounts-and-access/decisions/0020-profile-birthday.md,
 * docs/modules/decisions/0014-member-change-hooks.md).
 */
export interface MemberProfilesChanged {
  /**
   * Runs in the change's open transaction, on the connection accounts' transactions run on, so a
   * failure rolls the change back.
   */
  changed(familyId: string, memberIds: readonly string[]): void;
}
