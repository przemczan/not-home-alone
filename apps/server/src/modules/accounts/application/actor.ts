import {
  MemberNotFound,
  NotAllowed,
  RecentSignInRequired,
  SecondFactorEnrolmentRequired,
  type AccountsError,
} from "../domain/errors.ts";
import type { ManagedMember, Member, MemberManager, Role } from "../domain/member.ts";
import type { MemberRepository } from "../ports/member-repository.ts";

/** The signed-in member who acts. */
export interface Actor {
  readonly memberId: string;
  readonly familyId: string;
  readonly role: Role;
  readonly isAdmin: boolean;
  readonly recentSignInUntil: Date;
  /**
   * The member is marked admin but has no second factor or no recovery codes yet, so `isAdmin` is
   * false until they have both
   * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md); false when left out.
   */
  readonly secondFactorEnrolmentRequired?: boolean;
}

/**
 * The error for an action `rule` refuses the actor: `SecondFactorEnrolmentRequired` when they are
 * marked admin and the rule would let an admin, so they learn what lets them; `NotAllowed` otherwise.
 */
export function refusalOf(actor: Actor, rule: (actor: Actor) => boolean): AccountsError {
  if (actor.secondFactorEnrolmentRequired === true && rule({ ...actor, isAdmin: true })) {
    return new SecondFactorEnrolmentRequired();
  }
  return new NotAllowed();
}

/** Throws {@link refusalOf} when `rule` refuses the actor. */
export function assertAllowed(actor: Actor, rule: (actor: Actor) => boolean): void {
  if (!rule(actor)) throw refusalOf(actor, rule);
}

/** The actor's own member; a session that outlived its member answers `MemberNotFound`. */
export function ownMember(members: MemberRepository, actor: Actor): Member {
  const member = members.findById(actor.familyId, actor.memberId);
  if (member === undefined) throw new MemberNotFound();
  return member;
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
  assertAllowed(actor, (acting) => rule(acting, member));
  return member;
}
