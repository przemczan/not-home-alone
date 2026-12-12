import { SignInFailed } from "../domain/errors.ts";
import { RECENT_SIGN_IN_MS } from "../domain/session.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { PasswordHasher } from "../ports/password-hasher.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { SignedIn } from "./session-starter.ts";

/**
 * Confirms a signed-in member's password: their session counts as a recent sign-in again, under a
 * new token, so a token seen before the confirmation can't use it.
 */
export class ConfirmSignIn {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #hasher: PasswordHasher;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly hasher: PasswordHasher;
    readonly tokens: TokenGenerator;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#hasher = dependencies.hasher;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
  }

  async execute(
    session: { readonly familyId: string; readonly sessionId: string; readonly memberId: string },
    password: string,
  ): Promise<SignedIn> {
    const member = this.#members.findById(session.familyId, session.memberId);
    if (member?.passwordHash == null) throw new SignInFailed();
    if (!(await this.#hasher.verify(member.passwordHash, password))) throw new SignInFailed();
    const token = this.#tokens.newToken();
    const tokenHash = this.#tokens.hashOf(token);
    const now = this.#clock.now();
    this.#sessions.renew(session.familyId, session.sessionId, tokenHash, now);
    return {
      token,
      member,
      sessionId: session.sessionId,
      recentSignInUntil: new Date(now.getTime() + RECENT_SIGN_IN_MS),
    };
  }
}
