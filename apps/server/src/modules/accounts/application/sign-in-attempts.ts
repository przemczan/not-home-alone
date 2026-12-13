import { clientAddressKey } from "../../../platform/http/rate-limit.ts";
import { SignInThrottled } from "../domain/errors.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { SignInAttemptKeys, SignInThrottle } from "./sign-in-throttle.ts";

/** A password check about to run: whose account, as far as known, and from where. */
export interface SignInAttempt {
  /** The username as normalized, or as typed when no member could have it; never recorded. */
  readonly account: string;
  /** The member the username belongs to; null for an unknown one. */
  readonly memberId: string | null;
  readonly origin: AuditOrigin;
}

/**
 * Puts each password check through the sign-in limits, recording a limit hit once per window
 * (docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md). The use cases record the
 * attempt's own outcome.
 */
export class SignInAttempts {
  readonly #throttle: SignInThrottle;
  readonly #audit: AuditRecorder;

  constructor(throttle: SignInThrottle, audit: AuditRecorder) {
    this.#throttle = throttle;
    this.#audit = audit;
  }

  /** Throws {@link SignInThrottled} when a limit refuses the attempt; its password isn't checked. */
  admit(attempt: SignInAttempt): void {
    const refusal = this.#throttle.check(keysOf(attempt));
    if (refusal === null) return;
    // A lock was recorded when it began; the address and delay limits when first hit.
    if (refusal.firstInWindow && refusal.limit !== "account-locked") {
      this.#audit.record({
        type: "sign-in.rate-limited",
        details: {
          limit: refusal.limit,
          retryAfterSeconds: Math.ceil(refusal.retryAfterMs / 1000),
        },
        actor: { kind: "anonymous" },
        targetMemberId: attempt.memberId,
        outcome: "refused",
        origin: attempt.origin,
      });
    }
    throw new SignInThrottled(refusal.retryAfterMs);
  }

  /**
   * Throws {@link SignInThrottled} when the address limit refuses an SSO sign-in, which has no
   * account to count by until the provider answers.
   */
  admitAddress(origin: AuditOrigin): void {
    const refusal = this.#throttle.checkAddress(addressKeyOf(origin));
    if (refusal === null) return;
    if (refusal.firstInWindow) {
      this.#audit.record({
        type: "sign-in.rate-limited",
        details: { limit: "address", retryAfterSeconds: Math.ceil(refusal.retryAfterMs / 1000) },
        actor: { kind: "anonymous" },
        targetMemberId: null,
        outcome: "refused",
        origin,
      });
    }
    throw new SignInThrottled(refusal.retryAfterMs);
  }

  /** Counts a failed SSO sign-in against the address it came from. */
  failedAtAddress(origin: AuditOrigin): void {
    this.#throttle.failedAtAddress(addressKeyOf(origin));
  }

  failed(attempt: SignInAttempt): void {
    const lockedUntil = this.#throttle.failed(keysOf(attempt));
    if (lockedUntil === null) return;
    this.#audit.record({
      type: "sign-in.account-locked",
      details: { lockedUntil: lockedUntil.toISOString() },
      actor: { kind: "anonymous" },
      targetMemberId: attempt.memberId,
      outcome: "refused",
      origin: attempt.origin,
    });
  }

  succeeded(attempt: SignInAttempt): void {
    this.#throttle.succeeded(keysOf(attempt));
  }
}

function keysOf(attempt: SignInAttempt): SignInAttemptKeys {
  return { account: attempt.account, address: addressKeyOf(attempt.origin) };
}

function addressKeyOf(origin: AuditOrigin): string {
  return clientAddressKey(origin.ip ?? "unknown");
}
