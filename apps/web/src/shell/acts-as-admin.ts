import type { SignedInMember } from "@nothomealone/contracts";

/**
 * Whether the member may act as an admin: marked admin and with a second factor. An admin without
 * one acts as a Parent until they add one in Account › Sign-in methods, as the server rules.
 */
export function actsAsAdmin(member: SignedInMember): boolean {
  return member.isAdmin && !member.secondFactorEnrolmentRequired;
}
