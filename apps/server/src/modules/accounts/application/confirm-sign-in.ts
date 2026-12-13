import { SignInFailed } from "../domain/errors.ts";
import { RECENT_SIGN_IN_MS } from "../domain/session.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { SignedIn } from "./session-starter.ts";
import type { SignInAttempt, SignInAttempts } from "./sign-in-attempts.ts";

/**
 * Confirms a signed-in member's password, within the sign-in limits: their session counts as a
 * recent sign-in again, under a new token, so a token seen before the confirmation can't use it.
 * Either outcome is a `sign-in.confirmed` audit entry.
 */
export class ConfirmSignIn {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #hasher: PasswordHasher;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;
  readonly #attempts: SignInAttempts;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly hasher: PasswordHasher;
    readonly tokens: TokenGenerator;
    readonly clock: Clock;
    readonly attempts: SignInAttempts;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#hasher = dependencies.hasher;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
    this.#attempts = dependencies.attempts;
    this.#audit = dependencies.audit;
  }

  async execute(
    session: { readonly familyId: string; readonly sessionId: string; readonly memberId: string },
    password: string,
    origin: AuditOrigin,
  ): Promise<SignedIn> {
    const member = this.#members.findById(session.familyId, session.memberId);
    if (member?.passwordHash == null) throw new SignInFailed();
    const attempt: SignInAttempt = { account: member.username, memberId: member.id, origin };
    this.#attempts.admit(attempt);
    if (!(await this.#hasher.verify(member.passwordHash, password))) {
      this.#attempts.failed(attempt);
      this.#record(member.id, "failed", origin);
      throw new SignInFailed();
    }
    this.#attempts.succeeded(attempt);
    const token = this.#tokens.newToken();
    const tokenHash = this.#tokens.hashOf(token);
    const now = this.#clock.now();
    this.#sessions.renew(session.familyId, session.sessionId, tokenHash, now);
    this.#record(member.id, "succeeded", origin);
    return {
      token,
      member,
      sessionId: session.sessionId,
      recentSignInUntil: new Date(now.getTime() + RECENT_SIGN_IN_MS),
    };
  }

  #record(memberId: string, outcome: "succeeded" | "failed", origin: AuditOrigin): void {
    this.#audit.record({
      type: "sign-in.confirmed",
      details: {},
      actor: { kind: "member", memberId },
      targetMemberId: memberId,
      outcome,
      origin,
    });
  }
}
