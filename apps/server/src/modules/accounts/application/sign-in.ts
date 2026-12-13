import { SignInFailed } from "../domain/errors.ts";
import { normalizeUsername, type Member } from "../domain/member.ts";
import type { AuditRecorder } from "../ports/audit-recorder.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import { PasswordHashingBusy, type PasswordHasher } from "../ports/password-hasher.ts";
import type { SignInChallenges, StartedChallenge } from "./second-factor-sign-in.ts";
import type { SessionStart, SessionStarter, SignedIn } from "./session-starter.ts";
import type { SignInAttempt, SignInAttempts } from "./sign-in-attempts.ts";

/** A sign-in's outcome: a session, or a challenge for the member's second factor. */
export type SignInOutcome =
  | { readonly kind: "signed-in"; readonly signedIn: SignedIn }
  | ({ readonly kind: "second-factor-required" } & StartedChallenge);

export interface SignInDependencies {
  readonly members: MemberRepository;
  readonly hasher: PasswordHasher;
  readonly starter: SessionStarter;
  readonly attempts: SignInAttempts;
  readonly challenges: SignInChallenges;
  readonly audit: AuditRecorder;
}

/**
 * Signs a member in with their username and password, within the sign-in limits. An unknown
 * username, a wrong password, a member without a password and a disabled member all fail the same
 * way, after the same work: a password check. Each outcome is an audit entry, never with the
 * username typed. A member with a second factor gets a challenge instead of a session
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md), which
 * `VerifySecondFactor` finishes; their sign-in is recorded then.
 */
export class SignIn {
  readonly #members: MemberRepository;
  readonly #hasher: PasswordHasher;
  readonly #starter: SessionStarter;
  readonly #attempts: SignInAttempts;
  readonly #challenges: SignInChallenges;
  readonly #audit: AuditRecorder;

  constructor(dependencies: SignInDependencies) {
    this.#members = dependencies.members;
    this.#hasher = dependencies.hasher;
    this.#starter = dependencies.starter;
    this.#attempts = dependencies.attempts;
    this.#challenges = dependencies.challenges;
    this.#audit = dependencies.audit;
  }

  async execute(
    familyId: string,
    credentials: { readonly username: string; readonly password: string },
    start: SessionStart,
  ): Promise<SignInOutcome> {
    const { username, password } = credentials;
    const { origin } = start;
    const member = this.#find(familyId, username);
    const attempt: SignInAttempt = {
      account: accountKeyOf(username),
      memberId: member?.id ?? null,
      origin,
    };
    this.#attempts.admit(attempt);
    if (member?.passwordHash == null || member.disabledAt !== null) {
      await this.#hasher.verifyDummy(password);
      throw this.#failed(attempt);
    }
    if (!(await this.#hasher.verify(member.passwordHash, password))) throw this.#failed(attempt);
    await this.#rehashIfOutdated(member, member.passwordHash, password);
    // Only a whole sign-in clears the account's failures: if the password alone did, wrong
    // second-factor codes would start from nothing with each new challenge and never lock it.
    if (this.#challenges.isRequiredFor(member)) {
      return {
        kind: "second-factor-required",
        ...this.#challenges.start(member, start.sharedDevice),
      };
    }
    this.#attempts.succeeded(attempt);
    const signedIn = this.#starter.start(member, start);
    this.#audit.record({
      type: "sign-in.succeeded",
      details: { sessionId: signedIn.sessionId, sharedDevice: signedIn.sharedDevice },
      actor: { kind: "member", memberId: member.id },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
    return { kind: "signed-in", signedIn };
  }

  /** Counts and records the failure; answers the error to throw. */
  #failed(attempt: SignInAttempt): SignInFailed {
    this.#attempts.failed(attempt);
    this.#audit.record({
      type: "sign-in.failed",
      details: {},
      actor: { kind: "anonymous" },
      targetMemberId: attempt.memberId,
      outcome: "failed",
      origin: attempt.origin,
    });
    return new SignInFailed();
  }

  #find(familyId: string, username: string): Member | undefined {
    try {
      return this.#members.findByUsername(familyId, normalizeUsername(username));
    } catch {
      // A username no member could have: as unknown as any other.
      return undefined;
    }
  }

  /** Brings a hash made with older parameters up to the current ones, while the password is known. */
  async #rehashIfOutdated(member: Member, passwordHash: string, password: string): Promise<void> {
    if (!this.#hasher.needsRehash(passwordHash)) return;
    try {
      this.#members.setPasswordHash(member.familyId, member.id, await this.#hasher.hash(password));
    } catch (error) {
      // The sign-in itself succeeded; the rehash waits for the next one.
      if (!(error instanceof PasswordHashingBusy)) throw error;
    }
  }
}

/**
 * The key the sign-in limits count an account by: its normalized username, or the username as
 * typed, trimmed and lowercased, when no member could have it, so it is limited like any other.
 */
export function accountKeyOf(username: string): string {
  try {
    return normalizeUsername(username);
  } catch {
    return username.trim().toLowerCase();
  }
}
