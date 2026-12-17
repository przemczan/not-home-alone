import { randomUUID } from "node:crypto";
import {
  GoogleAccountSignInNotOffered,
  SecondFactorRequired,
  SignInFailed,
} from "../domain/errors.ts";
import { GOOGLE_SIGN_IN_NONCE_LIFETIME_MS } from "../domain/google-sign-in-nonce.ts";
import { googleAccountSignInProvider, linkEmailOf, type SsoProvider } from "../domain/sso.ts";
import type {
  AuditOrigin,
  AuditRecorder,
  SsoSignInFailureReason,
} from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { GoogleIdTokenVerifier } from "../ports/google-id-token-verifier.ts";
import type { GoogleSignInNonceRepository } from "../ports/google-sign-in-nonce-repository.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import { SsoExchangeFailedError, type SsoIdentity } from "../ports/sso-protocol.ts";
import type { SsoLinkRepository, SsoProviderRepository } from "../ports/sso-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { SignInChallenges } from "./second-factor-sign-in.ts";
import type { SessionStarter, SignedIn } from "./session-starter.ts";
import type { SignInAttempts } from "./sign-in-attempts.ts";
import { signInMatchOf } from "./sso-links.ts";

/**
 * The native app's sign-in with a phone Google account
 * (docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md): Android's account
 * picker answers an ID token for the publisher's Google Web client carrying the server's nonce,
 * and the server matches its (issuer, subject) against the family's Google SSO links exactly as a
 * browser's Google sign-in does. It never links an identity nor makes a member.
 */

/** What both use cases need to know of the family's Google provider and the publisher's client. */
interface GoogleAccountSignInSetting {
  readonly providers: SsoProviderRepository;
  /**
   * The publisher's Google Web client, the one audience an ID token is accepted for: the
   * contracts' `publisherGoogleServerClientId` on the server; empty turns the sign-in off.
   */
  readonly googleServerClientId: string;
}

/** Issues the nonce the app passes to the account picker, while the family offers the sign-in. */
export class IssueGoogleSignInNonce {
  readonly #nonces: GoogleSignInNonceRepository;
  readonly #providers: SsoProviderRepository;
  readonly #attempts: SignInAttempts;
  readonly #tokens: TokenGenerator;
  readonly #clock: Clock;
  readonly #googleServerClientId: string;

  constructor(
    dependencies: GoogleAccountSignInSetting & {
      readonly nonces: GoogleSignInNonceRepository;
      readonly attempts: SignInAttempts;
      readonly tokens: TokenGenerator;
      readonly clock: Clock;
    },
  ) {
    this.#nonces = dependencies.nonces;
    this.#providers = dependencies.providers;
    this.#attempts = dependencies.attempts;
    this.#tokens = dependencies.tokens;
    this.#clock = dependencies.clock;
    this.#googleServerClientId = dependencies.googleServerClientId;
  }

  /**
   * Throws `SignInThrottled` while the address's failed sign-ins are over the limit, and
   * {@link GoogleAccountSignInNotOffered} while the family doesn't offer the sign-in.
   */
  execute(familyId: string, origin: AuditOrigin): string {
    this.#attempts.admitAddress(origin);
    const provider = googleAccountSignInProvider(
      this.#providers.list(familyId),
      this.#googleServerClientId,
    );
    if (provider === null) throw new GoogleAccountSignInNotOffered();
    const nonce = this.#tokens.newToken();
    this.#nonces.add({
      id: randomUUID(),
      familyId,
      nonceHash: this.#tokens.hashOf(nonce),
      expiresAt: new Date(this.#clock.now().getTime() + GOOGLE_SIGN_IN_NONCE_LIFETIME_MS),
      usedAt: null,
    });
    return nonce;
  }
}

/** The app's sign-in request: the account picker's ID token and the nonce it was asked with. */
export interface GoogleAccountSignInRequest {
  readonly idToken: string;
  readonly nonce: string;
}

/** Why a sign-in failed, with the Google provider and the member when known. */
interface Failure {
  readonly reason: SsoSignInFailureReason;
  readonly providerId: string | null;
  readonly memberId?: string;
}

/**
 * Signs the app in on a new own-device `app` session with a phone Google account's ID token. The
 * nonce is used up before the token is checked, so a replayed request finds it used. Every failure
 * is {@link SignInFailed}, counted against the address's failed sign-ins, its audit entry saying
 * why; a member who must confirm with a second factor is {@link SecondFactorRequired}, which isn't
 * a failure of proof, so it is neither counted nor recorded, and marks no link used.
 */
export class SignInWithGoogleAccount {
  readonly #nonces: GoogleSignInNonceRepository;
  readonly #providers: SsoProviderRepository;
  readonly #links: SsoLinkRepository;
  readonly #members: MemberRepository;
  readonly #verifier: GoogleIdTokenVerifier;
  readonly #challenges: SignInChallenges;
  readonly #starter: SessionStarter;
  readonly #attempts: SignInAttempts;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #googleServerClientId: string;

  constructor(
    dependencies: GoogleAccountSignInSetting & {
      readonly nonces: GoogleSignInNonceRepository;
      readonly links: SsoLinkRepository;
      readonly members: MemberRepository;
      readonly verifier: GoogleIdTokenVerifier;
      readonly challenges: SignInChallenges;
      readonly starter: SessionStarter;
      readonly attempts: SignInAttempts;
      readonly tokens: TokenGenerator;
      readonly transactions: TransactionRunner;
      readonly clock: Clock;
      readonly audit: AuditRecorder;
    },
  ) {
    this.#nonces = dependencies.nonces;
    this.#providers = dependencies.providers;
    this.#links = dependencies.links;
    this.#members = dependencies.members;
    this.#verifier = dependencies.verifier;
    this.#challenges = dependencies.challenges;
    this.#starter = dependencies.starter;
    this.#attempts = dependencies.attempts;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#googleServerClientId = dependencies.googleServerClientId;
  }

  /** Throws `SignInThrottled`, {@link SignInFailed} and {@link SecondFactorRequired}. */
  async execute(
    familyId: string,
    request: GoogleAccountSignInRequest,
    origin: AuditOrigin,
  ): Promise<SignedIn> {
    this.#attempts.admitAddress(origin);
    const providers = this.#providers.list(familyId);
    const provider = googleAccountSignInProvider(providers, this.#googleServerClientId);
    const knownProviderId =
      provider?.id ?? providers.find((each) => each.kind === "google")?.id ?? null;
    const used = this.#nonces.use(familyId, this.#tokens.hashOf(request.nonce), this.#clock.now());
    if (!used) return this.#failed({ reason: "flow-invalid", providerId: knownProviderId }, origin);
    if (provider === null) {
      return this.#failed({ reason: "provider-disabled", providerId: knownProviderId }, origin);
    }
    let identity: SsoIdentity;
    try {
      identity = await this.#verifier.verify(request.idToken, {
        audience: this.#googleServerClientId,
        nonce: request.nonce,
      });
    } catch (error) {
      if (error instanceof SsoExchangeFailedError) {
        return this.#failed({ reason: "provider-error", providerId: provider.id }, origin);
      }
      throw error;
    }
    if (identity.issuer !== provider.issuer || identity.subject === "") {
      return this.#failed({ reason: "provider-error", providerId: provider.id }, origin);
    }
    return this.#signIn(familyId, provider, identity, origin);
  }

  #signIn(
    familyId: string,
    provider: SsoProvider,
    identity: SsoIdentity,
    origin: AuditOrigin,
  ): SignedIn {
    const match = signInMatchOf({ links: this.#links, members: this.#members }, familyId, identity);
    if (match.kind === "unknown-identity" || match.link.providerId !== provider.id) {
      return this.#failed({ reason: "unknown-identity", providerId: provider.id }, origin);
    }
    const { link, member } = match;
    if (match.kind === "member-disabled") {
      const failure: Failure = {
        reason: "member-disabled",
        providerId: provider.id,
        memberId: member.id,
      };
      return this.#failed(failure, origin);
    }
    if (this.#challenges.isRequiredFor(member)) throw new SecondFactorRequired();
    return this.#transactions.run(() => {
      this.#links.markUsed(
        familyId,
        link.id,
        this.#clock.now(),
        linkEmailOf(provider.kind, identity),
      );
      const signedIn = this.#starter.start(member, { sharedDevice: false, client: "app", origin });
      this.#audit.record({
        type: "sign-in.succeeded",
        details: {
          method: "google-account",
          providerId: provider.id,
          sessionId: signedIn.sessionId,
          sharedDevice: false,
        },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return signedIn;
    });
  }

  /** Every failure looks the same to the app; the audit entry says why, never the token. */
  #failed(failure: Failure, origin: AuditOrigin): never {
    this.#attempts.failedAtAddress(origin);
    this.#audit.record({
      type: "sign-in.failed",
      details: {
        method: "google-account",
        ...(failure.providerId === null ? {} : { providerId: failure.providerId }),
        reason: failure.reason,
      },
      actor: { kind: "anonymous" },
      targetMemberId: failure.memberId ?? null,
      outcome: "failed",
      origin,
    });
    throw new SignInFailed();
  }
}

/** Sweeps the nonces used or expired; the server runs it every hour. */
export class RemoveEndedGoogleSignInNonces {
  readonly #nonces: GoogleSignInNonceRepository;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly nonces: GoogleSignInNonceRepository;
    readonly clock: Clock;
  }) {
    this.#nonces = dependencies.nonces;
    this.#clock = dependencies.clock;
  }

  /** Answers how many nonces it removed. */
  execute(familyId: string): number {
    return this.#nonces.removeEnded(familyId, this.#clock.now());
  }
}
