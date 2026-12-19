import type { Member } from "../domain/member.ts";
import type { AdminEnrolmentDue } from "../domain/sign-in-methods.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { AdminEnrolments } from "./admin-enrolments.ts";

/** What the app needs to know before it shows anything: who is signed in, or whether to set up. */
export class SessionStatus {
  readonly #members: MemberRepository;
  readonly #adminEnrolments: AdminEnrolments;

  constructor(members: MemberRepository, adminEnrolments: AdminEnrolments) {
    this.#members = members;
    this.#adminEnrolments = adminEnrolments;
  }

  signedInMember(familyId: string, memberId: string): Member | undefined {
    return this.#members.findById(familyId, memberId);
  }

  /** No admin exists yet: the instance waits for its first admin's set-up link. */
  needsSetup(familyId: string): boolean {
    return !this.#members.adminExists(familyId);
  }

  /** {@link AdminEnrolments.dueFor}. */
  adminEnrolmentDue(member: Member): AdminEnrolmentDue | null {
    return this.#adminEnrolments.dueFor(member);
  }
}
