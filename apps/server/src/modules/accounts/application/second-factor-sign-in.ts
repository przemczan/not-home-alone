import { randomUUID } from "node:crypto";
import { PasskeyFailed, SecondFactorFailed, SignInChallengeInvalid } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import { normalizeRecoveryCode } from "../domain/recovery-code.ts";
import {
  isChallengeLive,
  secondStepMethods,
  secondStepRequired,
  SIGN_IN_CHALLENGE_LIFETIME_MS,
  SIGN_IN_CHALLENGE_MAX_FAILURES,
  type SecondFactorMethod,
  type SignInChallenge,
  type WebauthnChallengeKey,
} from "../domain/sign-in-methods.ts";
import { matchingTotpStep } from "../domain/totp.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { PasskeyAssertion } from "../ports/passkey-verifier.ts";
import type { RecoveryCodeHasher } from "../ports/second-factor-crypto.ts";
import type {
  RecoveryCodeRepository,
  SecondFactorRepository,
  SignInChallengeRepository,
} from "../ports/second-factor-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { PasskeyCeremonies, VerifiedPasskeyUse } from "./passkey-ceremonies.ts";
import type { SecondFactorKeeper } from "./second-factor-keeper.ts";
import type { SessionStarter, SignedIn } from "./session-starter.ts";
import type { SignInAttempt, SignInAttempts } from "./sign-in-attempts.ts";

/** A sign-in waiting for its second factor, as the browser learns of it. */
export interface PendingSecondFactor {
  readonly methods: readonly SecondFactorMethod[];
  readonly expiresAt: Date;
}

/** A sign-in whose password was right: the challenge's token goes to the browser's cookie. */
export interface StartedChallenge extends PendingSecondFactor {
  readonly challengeToken: string;
}

/**
 * How the member answers the second-factor step: a code, or a passkey's answer to the options
 * `StartPasskeySecondFactor` gave, with the challenge it names.
 */
export type SecondFactorAnswer =
  | { readonly method: "totp" | "recovery-code"; readonly code: string }
  | {
      readonly method: "passkey";
      readonly response: PasskeyAssertion;
      readonly challenge: WebauthnChallengeKey | undefined;
    };

/**
 * The sign-ins waiting for a second factor
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md): a challenge, known to
 * the browser only by its token, lasts 5 minutes and is void after 5 wrong codes.
 */
export class SignInChallenges {
  readonly #challenges: SignInChallengeRepository;
  readonly #factors: SecondFactorRepository;
  readonly #codes: RecoveryCodeRepository;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly challenges: SignInChallengeRepository;
    readonly factors: SecondFactorRepository;
    readonly codes: RecoveryCodeRepository;
    readonly tokens: TokenGenerator;
    readonly clock: Clock;
  }) {
    this.#challenges = dependencies.challenges;
    this.#factors = dependencies.factors;
    this.#codes = dependencies.codes;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
  }

  /**
   * Whether the member's sign-in with a password or SSO asks for a second step: an admin with any
   * second factor, or anyone with an authenticator app (0003).
   */
  isRequiredFor(member: Member): boolean {
    return secondStepRequired(member, this.#factors.listForMember(member.familyId, member.id));
  }

  /** @param ssoProviderId - the SSO provider of the sign-in's first step; null for a password. */
  start(
    member: Member,
    sharedDevice: boolean,
    ssoProviderId: string | null = null,
  ): StartedChallenge {
    const challengeToken = this.#tokens.newToken();
    const expiresAt = new Date(this.#clock.now().getTime() + SIGN_IN_CHALLENGE_LIFETIME_MS);
    this.#challenges.add({
      id: randomUUID(),
      familyId: member.familyId,
      memberId: member.id,
      tokenHash: Buffer.from(this.#tokens.hashOf(challengeToken)),
      sharedDevice,
      expiresAt,
      failedAttempts: 0,
      ssoProviderId,
    });
    return { challengeToken, methods: this.#methodsOf(member.familyId, member.id), expiresAt };
  }

  /** The live challenge the token opens, or undefined. */
  live(familyId: string, challengeToken: string): SignInChallenge | undefined {
    const tokenHash = Buffer.from(this.#tokens.hashOf(challengeToken));
    const challenge = this.#challenges.findByTokenHash(familyId, tokenHash);
    if (challenge === undefined || !isChallengeLive(challenge, this.#clock.now())) return undefined;
    return challenge;
  }

  /** What a signed-out session answers for the browser's challenge: null when none is live. */
  pending(familyId: string, challengeToken: string | undefined): PendingSecondFactor | null {
    if (challengeToken === undefined) return null;
    const challenge = this.live(familyId, challengeToken);
    if (challenge === undefined) return null;
    return {
      methods: this.#methodsOf(familyId, challenge.memberId),
      expiresAt: challenge.expiresAt,
    };
  }

  /** The member's factors, and recovery codes while any exist. */
  #methodsOf(familyId: string, memberId: string): SecondFactorMethod[] {
    return secondStepMethods(
      this.#factors.listForMember(familyId, memberId),
      this.#codes.hasAny(familyId, memberId),
    );
  }

  /** Sweeps the challenges that expired; the server runs it every hour. */
  removeExpired(familyId: string): number {
    return this.#challenges.removeExpired(familyId, this.#clock.now());
  }
}

/** Which second factor proved the sign-in; a recovery code also says how many are left. */
type Proof =
  | { readonly method: "totp" | "passkey" }
  | { readonly method: "recovery-code"; readonly remaining: number };

/**
 * Finishes a sign-in that waits for its second factor, within the sign-in limits: a code counts as
 * an attempt on the member's account like their password. An authenticator app's code works once
 * and never for a step before the last one used; a recovery code works once; a passkey answers a
 * challenge bound to the member, once. A wrong answer is recorded, and the 5th voids the
 * challenge; the right one starts the session the password asked for. No audit entry holds a code
 * or a passkey's credential.
 */
export class VerifySecondFactor {
  readonly #challenges: SignInChallenges;
  readonly #challengeRepository: SignInChallengeRepository;
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #codes: RecoveryCodeRepository;
  readonly #codeHasher: RecoveryCodeHasher;
  readonly #keeper: SecondFactorKeeper;
  readonly #passkeys: PasskeyCeremonies;
  readonly #starter: SessionStarter;
  readonly #attempts: SignInAttempts;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly challenges: SignInChallenges;
    readonly challengeRepository: SignInChallengeRepository;
    readonly members: MemberRepository;
    readonly factors: SecondFactorRepository;
    readonly codes: RecoveryCodeRepository;
    readonly codeHasher: RecoveryCodeHasher;
    readonly keeper: SecondFactorKeeper;
    readonly passkeys: PasskeyCeremonies;
    readonly starter: SessionStarter;
    readonly attempts: SignInAttempts;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#challenges = dependencies.challenges;
    this.#challengeRepository = dependencies.challengeRepository;
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#codes = dependencies.codes;
    this.#codeHasher = dependencies.codeHasher;
    this.#keeper = dependencies.keeper;
    this.#passkeys = dependencies.passkeys;
    this.#starter = dependencies.starter;
    this.#attempts = dependencies.attempts;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  /**
   * Throws `SignInChallengeInvalid` without a live challenge or for the wrong code that voids it,
   * `SignInThrottled` when a limit refuses the attempt, and `SecondFactorFailed` for a wrong code
   * or a refused passkey.
   */
  async execute(
    familyId: string,
    challengeToken: string,
    answer: SecondFactorAnswer,
    origin: AuditOrigin,
  ): Promise<SignedIn> {
    const challenge = this.#challenges.live(familyId, challengeToken);
    if (challenge === undefined) throw new SignInChallengeInvalid();
    const member = this.#members.findById(familyId, challenge.memberId);
    if (member === undefined || member.disabledAt !== null) {
      this.#challengeRepository.remove(familyId, challenge.id);
      throw new SignInChallengeInvalid();
    }
    const attempt: SignInAttempt = { account: member.username, memberId: member.id, origin };
    this.#attempts.admit(attempt);
    // A passkey is checked before the transaction, as its verification is asynchronous.
    const passkeyUse = answer.method === "passkey" ? await this.#passkeyUse(member, answer) : null;

    const signedIn = this.#transactions.run(() => {
      const proof =
        answer.method === "passkey" ? this.#provePasskey(passkeyUse) : this.#prove(member, answer);
      if (proof === null) return null;
      this.#challengeRepository.remove(familyId, challenge.id);
      const started = this.#starter.start(member, { sharedDevice: challenge.sharedDevice, origin });
      this.#record(member, origin, {
        type: "sign-in.succeeded",
        details: {
          sessionId: started.sessionId,
          sharedDevice: started.sharedDevice,
          secondFactor: proof.method,
          ...(challenge.ssoProviderId === null
            ? {}
            : { method: "sso" as const, providerId: challenge.ssoProviderId }),
        },
      });
      if (proof.method === "recovery-code") {
        this.#record(member, origin, {
          type: "recovery-code.used",
          details: { remaining: proof.remaining },
        });
      }
      return started;
    });
    if (signedIn === null) throw this.#failed(member, challenge, answer.method, attempt);
    this.#attempts.succeeded(attempt);
    return signedIn;
  }

  /** The member's passkey use the answer verifies; null for a refused one. */
  async #passkeyUse(
    member: Member,
    answer: Extract<SecondFactorAnswer, { readonly method: "passkey" }>,
  ): Promise<VerifiedPasskeyUse | null> {
    try {
      const challenge = this.#passkeys.use(member.familyId, answer.challenge, "second-factor");
      if (challenge.memberId !== member.id) return null;
      return await this.#passkeys.verifyAssertion(
        member.familyId,
        challenge,
        answer.response,
        member.id,
      );
    } catch (error) {
      if (error instanceof PasskeyFailed) return null;
      throw error;
    }
  }

  #provePasskey(use: VerifiedPasskeyUse | null): Proof | null {
    if (use === null) return null;
    this.#passkeys.recordUse(use);
    return { method: "passkey" };
  }

  /** Which second factor the code proves, after using it up; null when it proves none. */
  #prove(
    member: Member,
    answer: Exclude<SecondFactorAnswer, { readonly method: "passkey" }>,
  ): Proof | null {
    const now = this.#clock.now();
    if (answer.method === "totp") {
      for (const factor of this.#factors.listForMember(member.familyId, member.id)) {
        const secret = this.#keeper.totpSecretOf(factor);
        if (secret === null) continue;
        const step = matchingTotpStep(secret, answer.code, now, factor.lastUsedStep);
        // markUsed decides last, so a code another request used first fails here.
        if (step !== null && this.#factors.markUsed(member.familyId, factor.id, step, now)) {
          return { method: "totp" };
        }
      }
      return null;
    }
    const code = normalizeRecoveryCode(answer.code);
    if (code === null) return null;
    if (!this.#codes.use(member.familyId, member.id, this.#codeHasher.hashOf(code), now)) {
      return null;
    }
    return {
      method: "recovery-code",
      remaining: this.#codes.countUnused(member.familyId, member.id),
    };
  }

  /**
   * Counts and records the wrong code, voiding the challenge on the 5th; answers the error, which
   * for the 5th is the void challenge's, so the browser goes back to the password.
   */
  #failed(
    member: Member,
    challenge: SignInChallenge,
    method: SecondFactorMethod,
    attempt: SignInAttempt,
  ): SecondFactorFailed | SignInChallengeInvalid {
    this.#attempts.failed(attempt);
    const failures = this.#challengeRepository.recordFailure(member.familyId, challenge.id);
    const challengeVoided = failures >= SIGN_IN_CHALLENGE_MAX_FAILURES;
    if (challengeVoided) this.#challengeRepository.remove(member.familyId, challenge.id);
    this.#audit.record({
      type: "sign-in.second-factor-failed",
      details: { method, challengeVoided },
      actor: { kind: "anonymous" },
      targetMemberId: member.id,
      outcome: "failed",
      origin: attempt.origin,
    });
    return challengeVoided
      ? new SignInChallengeInvalid()
      : new SecondFactorFailed("wrong-code", { duringSignIn: true });
  }

  #record(
    member: Member,
    origin: AuditOrigin,
    event:
      | {
          readonly type: "sign-in.succeeded";
          readonly details: {
            readonly sessionId: string;
            readonly sharedDevice: boolean;
            readonly secondFactor: SecondFactorMethod;
            readonly method?: "sso";
            readonly providerId?: string;
          };
        }
      | { readonly type: "recovery-code.used"; readonly details: { readonly remaining: number } },
  ): void {
    this.#audit.record({
      ...event,
      actor: { kind: "member", memberId: member.id },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
  }
}
