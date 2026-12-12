import type { Member } from "../domain/member.ts";

/** The family's members; every call names the family it reads or changes. */
export interface MemberRepository {
  findById(familyId: string, memberId: string): Member | undefined;
  findByUsername(familyId: string, username: string): Member | undefined;
  list(familyId: string): Member[];
  adminExists(familyId: string): boolean;
  /** Throws `UsernameTaken` when the username is in use anywhere on the instance. */
  add(member: Member): void;
  setPasswordHash(familyId: string, memberId: string, passwordHash: string): void;
}
