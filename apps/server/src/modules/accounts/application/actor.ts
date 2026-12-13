import { MemberNotFound, NotAllowed, RecentSignInRequired } from "../domain/errors.ts";
import type { ManagedMember, Member, MemberManager, Role } from "../domain/member.ts";
import type { MemberRepository } from "../ports/member-repository.ts";

/** The signed-in member who acts. */
export interface Actor {
  readonly memberId: string;
  readonly familyId: string;
  readonly role: Role;
  readonly isAdmin: boolean;
  readonly recentSignInUntil: Date;
}

/**
 * Every management change needs a recent sign-in
 * (docs/accounts-and-access/decisions/0008-session-lifetimes.md); checked here as well as by the
 * route, so a use case is safe whoever calls it.
 */
export function assertRecentSignIn(actor: Actor, now: Date): void {
  if (actor.recentSignInUntil.getTime() <= now.getTime()) throw new RecentSignInRequired();
}

/**
 * The member of the actor's family the actor acts on, if `rule` lets them: `MemberNotFound` when
 * the family has no such member, `NotAllowed` when the rule refuses.
 */
export function memberToManage(
  members: MemberRepository,
  actor: Actor,
  memberId: string,
  rule: (actor: MemberManager, target: ManagedMember) => boolean,
): Member {
  const member = members.findById(actor.familyId, memberId);
  if (member === undefined) throw new MemberNotFound();
  if (!rule(actor, member)) throw new NotAllowed();
  return member;
}
