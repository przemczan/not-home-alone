import type { Member } from "../domain/member.ts";
import type { MemberColour } from "../domain/profile.ts";

/** The profile fields a use case changes at once; each one left out stays. */
export type ProfileUpdate = Partial<
  Pick<
    Member,
    "displayName" | "username" | "language" | "timeZone" | "colour" | "customColour" | "birthday"
  >
>;

/**
 * The family's members; every call names the family it reads or changes. A removed member
 * (docs/accounts-and-access/decisions/0014-leaving-and-removing.md) is found by `list` alone, so
 * shared items keep their name; every other read answers them as no member.
 */
export interface MemberRepository {
  findById(familyId: string, memberId: string): Member | undefined;
  findByUsername(familyId: string, username: string): Member | undefined;
  /** Every member, removed ones too. */
  list(familyId: string): Member[];
  adminExists(familyId: string): boolean;
  /**
   * How many enabled members are admins: a disabled admin keeps the mark but counts for none, and a
   * removed one has lost it.
   */
  countAdmins(familyId: string): number;
  /** Throws `UsernameTaken` when the username is in use anywhere on the instance. */
  add(member: Member): void;
  /** Sets the member's own password, which clears a one-time password's `passwordChangeRequired`. */
  setPasswordHash(familyId: string, memberId: string, passwordHash: string): void;
  /** Sets a one-time password, which the member must replace at their next sign-in. */
  setOneTimePasswordHash(familyId: string, memberId: string, passwordHash: string): void;
  /** Removes the member's password, so they can't sign in until they set a new one. */
  clearPassword(familyId: string, memberId: string): void;
  setAdmin(familyId: string, memberId: string, isAdmin: boolean): void;
  /** The member's WebAuthn user handle; null until their first passkey ceremony. */
  findWebauthnUserId(familyId: string, memberId: string): Buffer | null;
  setWebauthnUserId(familyId: string, memberId: string, webauthnUserId: Buffer): void;
  /** Disables the member as of `disabledAt`, or enables them with null. */
  setDisabled(familyId: string, memberId: string, disabledAt: Date | null): void;
  /** The colours the family's members have, so a new member gets the first free one. */
  colours(familyId: string): MemberColour[];
  /** Whether the stored file is a member's avatar photo. */
  isAvatar(familyId: string, fileId: string): boolean;
  /** Throws `UsernameTaken` when a new username is in use anywhere on the instance. */
  updateProfile(familyId: string, memberId: string, update: ProfileUpdate): void;
  /** Sets the email waiting for its confirmation link, or drops it with null. */
  setPendingEmail(familyId: string, memberId: string, email: string | null): void;
  /**
   * Makes `email` the member's confirmed email and drops their pending one. Throws `EmailTaken`
   * when another member of the instance confirmed it first.
   */
  confirmEmail(familyId: string, memberId: string, email: string): void;
  /** Whether any member of the instance has confirmed the email. */
  confirmedEmailInUse(email: string): boolean;
  /** Removes both the confirmed and the pending email. */
  clearEmail(familyId: string, memberId: string): void;
  /** The stored file of the member's avatar photo, or null for their initials. */
  setAvatarFileId(familyId: string, memberId: string, fileId: string | null): void;
  /**
   * Marks the member removed as of `removedAt`, keeping only their display name, role and colours:
   * their password, emails, language, birthday, avatar, admin mark and passkey user handle go, and
   * their username becomes `username`, a placeholder that frees the old one.
   */
  markRemoved(familyId: string, memberId: string, username: string, removedAt: Date): void;
}
