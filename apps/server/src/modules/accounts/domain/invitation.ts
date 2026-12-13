import type { Role } from "./member.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

/** docs/accounts-and-access/decisions/0004-joining.md: an invitation lasts 1, 7 or 30 days. */
export const invitationLifetimesInDays = [1, 7, 30] as const;
export type InvitationLifetimeInDays = (typeof invitationLifetimesInDays)[number];
export const DEFAULT_INVITATION_LIFETIME_IN_DAYS: InvitationLifetimeInDays = 7;

/**
 * A single-use invitation to join the family with a preset role; never as an admin. Like a set-up
 * link, only its token's SHA-256 is stored.
 */
export interface Invitation {
  readonly id: string;
  readonly familyId: string;
  readonly tokenHash: Uint8Array;
  readonly role: Role;
  /** The admin who made it; null once they are no longer a member. */
  readonly createdBy: string | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  readonly usedByMemberId: string | null;
  readonly revokedAt: Date | null;
}

export function invitationExpiresAt(createdAt: Date, lifetime: InvitationLifetimeInDays): Date {
  return new Date(createdAt.getTime() + lifetime * DAY_MS);
}

/** Unused, unrevoked and unexpired: open to accept, to list and to revoke. */
export function isUsable(invitation: Invitation, now: Date): boolean {
  return (
    invitation.usedAt === null &&
    invitation.revokedAt === null &&
    now.getTime() < invitation.expiresAt.getTime()
  );
}

/** The invitation as the invitee opens it; the token rides in the fragment, which no request carries. */
export function invitationUrl(publicOrigin: string, token: string): string {
  return `${publicOrigin}/join#${token}`;
}
