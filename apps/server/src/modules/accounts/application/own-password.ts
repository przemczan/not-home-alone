import { LastSignInMethod, PasswordRejected, SessionNotFound } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import { passwordRejections } from "../domain/password-rules.ts";
import type { SessionLifetimes } from "../domain/session.ts";
import { isLastSignInMethod } from "../domain/sign-in-methods.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, ownMember, type Actor } from "./actor.ts";
import { renewalToken, signedInWith, type SignedIn } from "./session-starter.ts";
import type { SignInMethodCounter } from "./sign-in-method-count.ts";

/** The signed-in member acting on their own password, in the session they act from. */
export interface OwnSessionActor extends Actor {
  readonly sessionId: string;
}

/**
 * The member sets a new password of their own (docs/accounts-and-access/decisions/0001-sign-in-methods.md),
 * which follows the password rules and differs from the old one. Their other sessions end, and this
 * one goes on under a new token, so a token seen before the change no longer works.
 */
export class ChangePassword {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #hasher: PasswordHasher;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #lifetimes: () => SessionLifetimes;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly notifier: SessionEndedNotifier;
    readonly hasher: PasswordHasher;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly lifetimes: () => SessionLifetimes;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#notifier = dependencies.notifier;
    this.#hasher = dependencies.hasher;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#lifetimes = dependencies.lifetimes;
  }

  /** Answers the current session under its new token, for its cookie. */
  async execute(actor: OwnSessionActor, password: string, origin: AuditOrigin): Promise<SignedIn> {
    assertRecentSignIn(actor, this.#clock.now());
    const member = ownMember(this.#members, actor);
    const rejections = passwordRejections(password);
    if (rejections.length > 0) throw new PasswordRejected(rejections);
    if (
      member.passwordHash !== null &&
      (await this.#hasher.verify(member.passwordHash, password))
    ) {
      throw new PasswordRejected(["unchanged"]);
    }
    const passwordHash = await this.#hasher.hash(password);

    const { signedIn, ended } = this.#transactions.run(() => {
      const now = this.#clock.now();
      const current = this.#sessions.findById(member.familyId, actor.sessionId);
      if (current === undefined) throw new SessionNotFound();
      this.#members.setPasswordHash(member.familyId, member.id, passwordHash);
      const others = this.#sessions
        .listForMember(member.familyId, member.id)
        .filter((session) => session.id !== current.id);
      for (const session of others) this.#sessions.remove(member.familyId, session.id);
      const { token, tokenHash } = renewalToken(current, this.#tokens);
      // A new token for a browser, but the same recent sign-in: changing a password proves no more
      // than before.
      this.#sessions.renew(member.familyId, current.id, tokenHash, current.recentSignInAt);
      this.#sessions.updateLastUsed(member.familyId, current.id, now);
      this.#audit.record({
        type: "password.changed",
        details: { reason: "changed", sessionsEnded: others.length },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      const renewed = { ...current, tokenHash, lastUsedAt: now };
      const changed: Member = { ...member, passwordHash, passwordChangeRequired: false };
      return {
        signedIn: signedInWith(renewed, changed, token, this.#lifetimes(), now),
        ended: others.map((session) => session.id),
      };
    });
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    return signedIn;
  }
}

/**
 * The member removes their password, only while another way of signing in is left
 * (docs/accounts-and-access/decisions/0001-sign-in-methods.md), such as a linked SSO sign-in.
 */
export class RemovePassword {
  readonly #members: MemberRepository;
  readonly #counter: SignInMethodCounter;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly counter: SignInMethodCounter;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#counter = dependencies.counter;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  execute(actor: Actor, origin: AuditOrigin): void {
    assertRecentSignIn(actor, this.#clock.now());
    this.#transactions.run(() => {
      const member = ownMember(this.#members, actor);
      if (member.passwordHash === null) return;
      if (isLastSignInMethod(this.#counter.countFor(member), "password")) {
        throw new LastSignInMethod();
      }
      this.#members.clearPassword(member.familyId, member.id);
      this.#audit.record({
        type: "password.removed",
        details: {},
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
    });
  }
}
