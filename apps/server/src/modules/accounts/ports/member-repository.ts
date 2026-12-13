import type { Member } from "../domain/member.ts";

/** The family's members; every call names the family it reads or changes. */
export interface MemberRepository {
  findById(familyId: string, memberId: string): Member | undefined;
  findByUsername(familyId: string, username: string): Member | undefined;
  list(familyId: string): Member[];
  adminExists(familyId: string): boolean;
  /** How many enabled members are admins: a disabled admin keeps the mark but counts for none. */
  countAdmins(familyId: string): number;
  /** Throws `UsernameTaken` when the username is in use anywhere on the instance. */
  add(member: Member): void;
  /** Sets the member's own password, which clears a one-time password's `passwordChangeRequired`. */
  setPasswordHash(familyId: string, memberId: string, passwordHash: string): void;
  /** Sets a one-time password, which the member must replace at their next sign-in. */
  setOneTimePasswordHash(familyId: string, memberId: string, passwordHash: string): void;
  setAdmin(familyId: string, memberId: string, isAdmin: boolean): void;
  /** Disables the member as of `disabledAt`, or enables them with null. */
  setDisabled(familyId: string, memberId: string, disabledAt: Date | null): void;
}
