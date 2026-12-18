import { timingSafeEqual } from "node:crypto";
import {
  base32Decode,
  base32Encode,
  matchingTotpStep,
  newTotpSecret,
  otpauthUri,
  totpCode,
} from "../domain/totp.ts";
import { TOTP_ENROLMENT_LIFETIME_MS } from "../domain/sign-in-methods.ts";
import type { Clock } from "../ports/clock.ts";
import type { QrCodeRenderer, SecretSealer } from "../ports/second-factor-crypto.ts";

/** The issuer an authenticator app lists the account under. */
export const TOTP_ISSUER = "NotHomeAlone";

/** A new authenticator app to scan, as the routes answer it. */
export interface StartedTotpEnrolment {
  readonly enrolmentToken: string;
  /** An `image/svg+xml` data URL. */
  readonly qrCode: string;
  /** The secret as base32, for an app that can't scan. */
  readonly setupKey: string;
  /** The `otpauth://` URI the QR code holds, for an authenticator app on the same device. */
  readonly otpauthUri: string;
  readonly expiresAt: Date;
}

/** An enrolment token, opened. */
export interface OpenedTotpEnrolment {
  readonly secret: Buffer;
  readonly expiresAt: Date;
  /** The step set-up's check accepted a code for, which completing set-up takes again. */
  readonly confirmedStep: number | null;
}

/** What an enrolment token holds, sealed. */
interface EnrolmentPayload {
  readonly secret: string;
  readonly expiresAt: string;
  readonly confirmedStep?: number;
}

/**
 * Who an enrolment belongs to, which its token is sealed for: a signed-in member, or a set-up link
 * whose admin has no account yet.
 */
export type EnrolmentOwner =
  | { readonly kind: "member"; readonly memberId: string }
  | { readonly kind: "setup-link"; readonly linkId: string };

/**
 * docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md: an authenticator app is
 * enrolled in two steps, a new secret to scan and its first code. Nothing is stored in between: the
 * secret travels in the enrolment token, sealed with the secret key for the member or set-up link it
 * belongs to, so it can't be read, changed or used by anyone else, and lapses after 15 minutes.
 */
export class TotpEnrolments {
  readonly #sealer: SecretSealer;
  readonly #qrCodes: QrCodeRenderer;
  readonly #clock: Clock;

  constructor(dependencies: {
    /** The secret key's `enrolment` sealer, never the one the stored secrets are sealed with. */
    readonly sealer: SecretSealer;
    readonly qrCodes: QrCodeRenderer;
    readonly clock: Clock;
  }) {
    this.#sealer = dependencies.sealer;
    this.#qrCodes = dependencies.qrCodes;
    this.#clock = dependencies.clock;
  }

  /** A new secret for `owner`, labelled `accountName` in the authenticator app. */
  async start(owner: EnrolmentOwner, accountName: string): Promise<StartedTotpEnrolment> {
    const secret = newTotpSecret();
    const expiresAt = new Date(this.#clock.now().getTime() + TOTP_ENROLMENT_LIFETIME_MS);
    const uri = otpauthUri({ secret, issuer: TOTP_ISSUER, accountName });
    return {
      enrolmentToken: this.seal(owner, { secret, expiresAt, confirmedStep: null }),
      qrCode: await this.#qrCodes.svgDataUrl(uri),
      setupKey: base32Encode(secret),
      otpauthUri: uri,
      expiresAt,
    };
  }

  /** The token's enrolment, or null when it isn't `owner`'s, was changed or has expired. */
  open(owner: EnrolmentOwner, enrolmentToken: string): OpenedTotpEnrolment | null {
    const plain = this.#sealer.open(Buffer.from(enrolmentToken, "base64url"), contextOf(owner));
    if (plain === null) return null;
    const payload = payloadOf(plain);
    if (payload === null) return null;
    const expiresAt = new Date(payload.expiresAt);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= this.#clock.now()) return null;
    return {
      secret: base32Decode(payload.secret),
      expiresAt,
      confirmedStep: payload.confirmedStep ?? null,
    };
  }

  seal(owner: EnrolmentOwner, enrolment: OpenedTotpEnrolment): string {
    const payload: EnrolmentPayload = {
      secret: base32Encode(enrolment.secret),
      expiresAt: enrolment.expiresAt.toISOString(),
      ...(enrolment.confirmedStep === null ? {} : { confirmedStep: enrolment.confirmedStep }),
    };
    const plain = Buffer.from(JSON.stringify(payload), "utf8");
    return this.#sealer.seal(plain, contextOf(owner)).toString("base64url");
  }

  /**
   * The step the typed code is for: a code of now, or, for an enrolment set-up's check confirmed,
   * that same code again however long set-up took since. Null when it is neither.
   */
  matchingStep(enrolment: OpenedTotpEnrolment, code: string): number | null {
    const step = matchingTotpStep(enrolment.secret, code, this.#clock.now(), null);
    if (step !== null) return step;
    const { confirmedStep } = enrolment;
    if (confirmedStep === null) return null;
    const expected = Buffer.from(totpCode(enrolment.secret, confirmedStep));
    const typed = Buffer.from(code.replace(/\s/g, ""));
    return typed.length === expected.length && timingSafeEqual(typed, expected)
      ? confirmedStep
      : null;
  }
}

function contextOf(owner: EnrolmentOwner): string {
  return owner.kind === "member" ? `member:${owner.memberId}` : `setup-link:${owner.linkId}`;
}

function payloadOf(plain: Buffer): EnrolmentPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(plain.toString("utf8"));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const secret = "secret" in parsed ? parsed.secret : undefined;
  const expiresAt = "expiresAt" in parsed ? parsed.expiresAt : undefined;
  const confirmedStep = "confirmedStep" in parsed ? parsed.confirmedStep : undefined;
  if (typeof secret !== "string" || typeof expiresAt !== "string") return null;
  if (confirmedStep !== undefined && !Number.isSafeInteger(confirmedStep)) return null;
  return {
    secret,
    expiresAt,
    ...(typeof confirmedStep === "number" ? { confirmedStep } : {}),
  };
}
