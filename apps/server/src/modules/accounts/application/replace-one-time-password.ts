import { NotAllowed, PasswordRejected } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import { passwordRejections } from "../domain/password-rules.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";

/** The signed-in member replacing their one-time password, in the session they signed in with. */
export interface PasswordChanger {
  readonly familyId: string;
  readonly memberId: string;
  readonly sessionId: string;
}

/**
 * The member replaces the one-time password they signed in with by their own, which must differ
 * from it. Only while they must; their other sessions end, the current one goes on.
 */
export class ReplaceOneTimePassword {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #notifier: SessionEndedNotifier;
  readonly #hasher: PasswordHasher;
  readonly #transactions: TransactionRunner;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly notifier: SessionEndedNotifier;
    readonly hasher: PasswordHasher;
    readonly transactions: TransactionRunner;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#notifier = dependencies.notifier;
    this.#hasher = dependencies.hasher;
    this.#transactions = dependencies.transactions;
    this.#audit = dependencies.audit;
  }

  /** Answers the member as they are now, with no password change required. */
  async execute(changer: PasswordChanger, password: string, origin: AuditOrigin): Promise<Member> {
    const member = this.#members.findById(changer.familyId, changer.memberId);
    if (member?.passwordHash == null || !member.passwordChangeRequired) throw new NotAllowed();
    const rejections = passwordRejections(password);
    if (rejections.length > 0) throw new PasswordRejected(rejections);
    if (await this.#hasher.verify(member.passwordHash, password)) {
      throw new PasswordRejected(["unchanged"]);
    }
    const passwordHash = await this.#hasher.hash(password);

    const ended = this.#transactions.run(() => {
      this.#members.setPasswordHash(member.familyId, member.id, passwordHash);
      const others = this.#sessions
        .listForMember(member.familyId, member.id)
        .filter((session) => session.id !== changer.sessionId);
      for (const session of others) this.#sessions.remove(member.familyId, session.id);
      this.#audit.record({
        type: "password.changed",
        details: { reason: "one-time-password-replaced" },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return others.map((session) => session.id);
    });
    for (const sessionId of ended) this.#notifier.sessionEnded(sessionId);
    return { ...member, passwordHash, passwordChangeRequired: false };
  }
}
