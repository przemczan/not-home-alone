/**
 * Removes an admin's second factor and recovery codes when `reset-admin` resets them
 * (docs/accounts-and-access/decisions/0024-server-commands-in-audit-log.md), inside the reset's
 * transaction.
 */
export interface SecondFactorResetter {
  /** Answers whether the member had a second factor to reset. */
  resetFor(familyId: string, memberId: string): boolean;
}
