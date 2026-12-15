import { randomUUID } from "node:crypto";
import {
  APP_SIGN_IN_CODE_LIFETIME_MS,
  appLinkWith,
  hasExpired,
  isAllowedRedirectUri,
  verifierMatches,
  type AppSignInCode,
} from "../domain/app-sign-in-code.ts";
import { AppSignInCodeInvalid, AppSignInRedirectInvalid } from "../domain/errors.ts";
import type { AppSignInCodeRepository } from "../ports/app-sign-in-code-repository.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { SessionEndedNotifier } from "../ports/session-ended-notifier.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { SessionStarter, SignedIn } from "./session-starter.ts";
import type { SignInAttempts } from "./sign-in-attempts.ts";

/**
 * The native app's sign-in (docs/accounts-and-access/decisions/0016-mobile-app-sign-in.md): a
 * signed-in member confirms in the browser, the server sends a one-time code to the app's link,
 * and the app swaps it with its PKCE verifier for a bearer token on a new `app` session.
 */

/** The app's request, as `/app-sign-in` received it; S256 is the only method the contract allows. */
export interface AppSignInRequest {
  readonly redirectUri: string;
  readonly codeChallenge: string;
  readonly state: string;
}

/** Issues the one-time code a signed-in member confirmed, and answers the app link that carries it. */
export class IssueAppSignInCode {
  readonly #codes: AppSignInCodeRepository;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #allowedRedirectUris: readonly string[];

  constructor(dependencies: {
    readonly codes: AppSignInCodeRepository;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    /** The app links codes may be sent to, matched exactly. */
    readonly allowedRedirectUris: readonly string[];
  }) {
    this.#codes = dependencies.codes;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#allowedRedirectUris = dependencies.allowedRedirectUris;
  }

  /** Throws {@link AppSignInRedirectInvalid} for a link the server doesn't send codes to. */
  execute(
    caller: { readonly familyId: string; readonly memberId: string },
    request: AppSignInRequest,
    origin: AuditOrigin,
  ): string {
    if (!isAllowedRedirectUri(request.redirectUri, this.#allowedRedirectUris)) {
      throw new AppSignInRedirectInvalid();
    }
    const now = this.#clock.now();
    const code = this.#tokens.newToken();
    this.#transactions.run(() => {
      this.#codes.add({
        id: randomUUID(),
        familyId: caller.familyId,
        memberId: caller.memberId,
        codeHash: this.#tokens.hashOf(code),
        codeChallenge: request.codeChallenge,
        redirectUri: request.redirectUri,
        createdAt: now,
        expiresAt: new Date(now.getTime() + APP_SIGN_IN_CODE_LIFETIME_MS),
        usedAt: null,
        sessionId: null,
        ip: origin.ip,
        userAgent: origin.userAgent,
      });
      this.#audit.record({
        type: "app-sign-in.code-issued",
        details: { redirectUri: request.redirectUri },
        actor: { kind: "member", memberId: caller.memberId },
        targetMemberId: caller.memberId,
        outcome: "succeeded",
        origin,
      });
    });
    return appLinkWith(request.redirectUri, { code, state: request.state });
  }
}

/** The app's swap of a code it received on its link. */
export interface AppSignInExchange {
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
}

type ExchangeOutcome =
  | { readonly kind: "signed-in"; readonly signedIn: SignedIn }
  | { readonly kind: "failed"; readonly memberId: string | null }
  | { readonly kind: "reused"; readonly memberId: string; readonly endedSessionId: string | null };

/**
 * Swaps a one-time code and its PKCE verifier for a bearer token on a new own-device `app`
 * session (docs/accounts-and-access/decisions/0008-shared-device-sign-in.md). Every failure is
 * {@link AppSignInCodeInvalid} and counts against the address's failed sign-ins; a used code may
 * have leaked, so its swap also ends the session the first swap started.
 */
export class ExchangeAppSignInCode {
  readonly #codes: AppSignInCodeRepository;
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #starter: SessionStarter;
  readonly #attempts: SignInAttempts;
  readonly #notifier: SessionEndedNotifier;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly codes: AppSignInCodeRepository;
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly starter: SessionStarter;
    readonly attempts: SignInAttempts;
    readonly notifier: SessionEndedNotifier;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#codes = dependencies.codes;
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#starter = dependencies.starter;
    this.#attempts = dependencies.attempts;
    this.#notifier = dependencies.notifier;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  execute(familyId: string, exchange: AppSignInExchange, origin: AuditOrigin): SignedIn {
    this.#attempts.admitAddress(origin);
    const outcome = this.#transactions.run(() => this.#swap(familyId, exchange, origin));
    if (outcome.kind === "signed-in") return outcome.signedIn;
    if (outcome.kind === "reused" && outcome.endedSessionId !== null) {
      this.#notifier.sessionEnded(outcome.endedSessionId);
    }
    this.#attempts.failedAtAddress(origin);
    this.#audit.record({
      type: "sign-in.failed",
      details: { method: "app-code" },
      actor: { kind: "anonymous" },
      targetMemberId: outcome.memberId,
      outcome: "failed",
      origin,
    });
    throw new AppSignInCodeInvalid();
  }

  #swap(familyId: string, exchange: AppSignInExchange, origin: AuditOrigin): ExchangeOutcome {
    const code = this.#codes.findByCodeHash(familyId, this.#tokens.hashOf(exchange.code));
    if (code === undefined) return { kind: "failed", memberId: null };
    if (code.usedAt !== null) return this.#reused(code, origin);
    const now = this.#clock.now();
    const member = this.#members.findById(familyId, code.memberId);
    const valid =
      member !== undefined &&
      member.disabledAt === null &&
      !hasExpired(code, now) &&
      code.redirectUri === exchange.redirectUri &&
      verifierMatches(code.codeChallenge, exchange.codeVerifier);
    if (!valid || !this.#codes.use(familyId, code.id, now)) {
      return { kind: "failed", memberId: code.memberId };
    }
    const signedIn = this.#starter.start(member, {
      sharedDevice: false,
      client: "app",
      origin,
    });
    this.#codes.setSession(familyId, code.id, signedIn.sessionId);
    this.#audit.record({
      type: "sign-in.succeeded",
      details: { method: "app-code", sessionId: signedIn.sessionId, sharedDevice: false },
      actor: { kind: "member", memberId: member.id },
      targetMemberId: member.id,
      outcome: "succeeded",
      origin,
    });
    return { kind: "signed-in", signedIn };
  }

  #reused(code: AppSignInCode, origin: AuditOrigin): ExchangeOutcome {
    const session =
      code.sessionId === null ? undefined : this.#sessions.findById(code.familyId, code.sessionId);
    if (session !== undefined) this.#sessions.remove(code.familyId, session.id);
    const endedSessionId = session?.id ?? null;
    this.#audit.record({
      type: "app-sign-in.code-reused",
      details: { sessionId: endedSessionId },
      actor: { kind: "anonymous" },
      targetMemberId: code.memberId,
      outcome: "refused",
      origin,
    });
    return { kind: "reused", memberId: code.memberId, endedSessionId };
  }
}
