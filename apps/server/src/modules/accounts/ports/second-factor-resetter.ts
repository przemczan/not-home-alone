/**
 * Removes an admin's second factor and recovery codes when `reset-admin` resets them
 * (docs/accounts-and-access/decisions/0024-server-commands-in-audit-log.md), inside the reset's
 * transaction.
 */
export interface SecondFactorResetter {
  /** Answers whether the member had a second factor to reset. */
  resetFor(familyId: string, memberId: string): boolean;
}

/** Until second factors exist, no member has one to reset; the second-factor build replaces it. */
export const noSecondFactors: SecondFactorResetter = {
  resetFor: () => false,
};
