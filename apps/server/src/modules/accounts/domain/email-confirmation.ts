import { EmailConfirmationInvalid } from "./errors.ts";
import type { Member } from "./member.ts";

/**
 * docs/accounts-and-access/decisions/0027-confirmed-email.md: a confirmation link works once,
 * within 24 hours.
 */
export const EMAIL_CONFIRMATION_LIFETIME_MS = 24 * 60 * 60 * 1000;

/**
 * A single-use link sent to an email the member typed; the token itself is never stored, only its
 * SHA-256. A newer link for the member voids it.
 */
export interface EmailConfirmation {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  /** The address the link was sent to, which must still be the member's pending email. */
  readonly email: string;
  readonly tokenHash: Uint8Array;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
}

/** The link's path on the instance; the token rides in the fragment, which no request carries. */
export function emailConfirmationPath(token: string): string {
  return `/confirm-email#${token}`;
}

/**
 * Throws `EmailConfirmationInvalid` unless the link can confirm `member`'s pending email now: unused,
 * unexpired, and sent to the email still pending. A link whose email is no longer pending counts as
 * used, since a newer email took its place.
 */
export function assertConfirms(
  confirmation: EmailConfirmation,
  member: Pick<Member, "pendingEmail" | "disabledAt"> | undefined,
  now: Date,
): void {
  if (confirmation.usedAt !== null) throw new EmailConfirmationInvalid("used");
  if (now.getTime() >= confirmation.expiresAt.getTime()) {
    throw new EmailConfirmationInvalid("expired");
  }
  if (member === undefined || member.disabledAt !== null) {
    throw new EmailConfirmationInvalid("unknown");
  }
  if (member.pendingEmail !== confirmation.email) throw new EmailConfirmationInvalid("used");
}
