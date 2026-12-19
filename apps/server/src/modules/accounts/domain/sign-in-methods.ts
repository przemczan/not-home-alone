/** docs/accounts-and-access/decisions/0001-sign-in-methods.md: what a member signs in with. */
export const signInMethodKinds = ["password", "passkey", "sso"] as const;
export type SignInMethodKind = (typeof signInMethodKinds)[number];

/**
 * docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md: what proves a sign-in a
 * second time, an authenticator app (`totp`) or a passkey. A passkey is a sign-in method of anyone,
 * and counts as a second factor only for an admin or a member who also has an authenticator app.
 */
export const secondFactorKinds = ["totp", "passkey"] as const;
export type SecondFactorKind = (typeof secondFactorKinds)[number];

/** How a member answers a sign-in's second-factor step. */
export const secondFactorMethods = ["totp", "passkey", "recovery-code"] as const;
export type SecondFactorMethod = (typeof secondFactorMethods)[number];

export interface SecondFactor {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly kind: SecondFactorKind;
  /** The member's name for it, such as the authenticator app's. */
  readonly name: string;
  /** A TOTP secret sealed with the secret key; null for a passkey. */
  readonly secretSealed: Buffer | null;
  /** The last TOTP step a code was accepted for; null before the first. */
  readonly lastUsedStep: number | null;
  readonly createdAt: Date;
  readonly lastUsedAt: Date | null;
  /** A passkey's credential id, base64url, unique on the instance; null for an authenticator app. */
  readonly credentialId: string | null;
  /** A passkey's COSE public key; null for an authenticator app. */
  readonly publicKey: Buffer | null;
  /** The passkey's signature counter as last seen; 0 for one that keeps none. */
  readonly signCount: number | null;
  /** The transports the browser said the passkey reaches over, such as `internal` or `usb`. */
  readonly transports: readonly string[] | null;
  /** The passkey's authenticator model, as a UUID; all zeros when it doesn't say. */
  readonly aaguid: string | null;
  /** The passkey is backed up, as a synced one is. */
  readonly backedUp: boolean | null;
}

/** A passkey as stored: a second factor whose credential columns are set. */
export type Passkey = SecondFactor & {
  readonly kind: "passkey";
  readonly credentialId: string;
  readonly publicKey: Buffer;
  readonly signCount: number;
};

export function isPasskey(factor: SecondFactor): factor is Passkey {
  return (
    factor.kind === "passkey" &&
    factor.credentialId !== null &&
    factor.publicKey !== null &&
    factor.signCount !== null
  );
}

/** A member has up to 20 passkeys. */
export const MAX_PASSKEYS_PER_MEMBER = 20;

/**
 * docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md: whether signing in with a
 * password or SSO asks for a second step. It is worked out from what the member has, never stored:
 * an admin with any second factor, or anyone with an authenticator app. A passkey alone is a
 * sign-in method of a member who isn't an admin, not a second factor. An admin with no second
 * factor yet signs in with none, and acts as a Parent until they add one.
 */
export function secondStepRequired(
  member: { readonly isAdmin: boolean },
  factors: readonly Pick<SecondFactor, "kind">[],
): boolean {
  if (factors.some((factor) => factor.kind === "totp")) return true;
  return member.isAdmin && hasAdminFactor(factors);
}

/** An admin's second factors are their passkeys and authenticator apps together. */
export function hasAdminFactor(factors: readonly Pick<SecondFactor, "kind">[]): boolean {
  return factors.some((factor) => factor.kind === "totp" || factor.kind === "passkey");
}

/**
 * Why a member marked admin acts as a Parent for now: no second factor yet, or a second factor but
 * no recovery codes, as when their only passkey came before their admin mark; null when neither.
 */
export type AdminEnrolmentDue = "add-a-second-factor" | "save-recovery-codes";

export function adminEnrolmentDue(
  member: { readonly isAdmin: boolean },
  factors: readonly Pick<SecondFactor, "kind">[],
  hasRecoveryCodes: boolean,
): AdminEnrolmentDue | null {
  if (!member.isAdmin) return null;
  if (!hasAdminFactor(factors)) return "add-a-second-factor";
  return hasRecoveryCodes ? null : "save-recovery-codes";
}

/** The ways a member answers the second step: the factors they have, and codes while any exist. */
export function secondStepMethods(
  factors: readonly Pick<SecondFactor, "kind">[],
  hasRecoveryCodes: boolean,
): SecondFactorMethod[] {
  return secondFactorMethods.filter((method) =>
    method === "recovery-code"
      ? hasRecoveryCodes
      : factors.some((factor) => factor.kind === method),
  );
}

/**
 * A signature counter that didn't move on may mean a cloned passkey, so it is refused. A passkey
 * that keeps no counter answers 0 every time, which is allowed while the stored one is 0 too.
 */
export function isSignCountAcceptable(stored: number, received: number): boolean {
  if (stored === 0 && received === 0) return true;
  return received > stored;
}

/** What a WebAuthn challenge is for: each ceremony's options and its finish share one. */
export const webauthnChallengePurposes = [
  "register",
  "sign-in",
  "second-factor",
  "confirm",
  "setup",
  "join",
] as const;
export type WebauthnChallengePurpose = (typeof webauthnChallengePurposes)[number];

/**
 * A WebAuthn ceremony's challenge between its options and its finish: 5 minutes, used once. The
 * browser holds its id in the `__Host-nha_webauthn` cookie; the native app holds none and finds it
 * by the challenge itself ({@link WebauthnChallengeKey}). What it is bound to is in the row.
 */
export interface WebauthnChallenge {
  readonly id: string;
  readonly familyId: string;
  readonly purpose: WebauthnChallengePurpose;
  /** The challenge sent to the browser, base64url. */
  readonly challenge: string;
  /** The member it is for; null for a passkey sign-in, and for a first admin or an invitee. */
  readonly memberId: string | null;
  /** The session a confirm renews. */
  readonly sessionId: string | null;
  readonly setupLinkId: string | null;
  readonly invitationId: string | null;
  /**
   * The WebAuthn user handle a new passkey was made for, when its member doesn't exist yet or has
   * none stored: a first admin's or an invitee's, kept for the member made at the finish.
   */
  readonly userHandle: Buffer | null;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
}

/**
 * How a ceremony's finish names its challenge: a browser by the id its WebAuthn cookie carries; the
 * native app, which keeps no cookie, by the challenge its passkey signed, as the answer's client
 * data holds it (docs/mobile-app/decisions/0025-native-passkeys-on-android.md). Either way the
 * verifier then checks that the answer signed the stored challenge.
 */
export type WebauthnChallengeKey =
  { readonly challengeId: string } | { readonly signedChallenge: string };

export const WEBAUTHN_CHALLENGE_LIFETIME_MS = 5 * 60 * 1000;

export function isWebauthnChallengeLive(challenge: WebauthnChallenge, now: Date): boolean {
  return challenge.usedAt === null && challenge.expiresAt.getTime() > now.getTime();
}

/** A sign-in waiting for its second factor. */
export interface SignInChallenge {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly tokenHash: Buffer;
  readonly sharedDevice: boolean;
  readonly expiresAt: Date;
  readonly failedAttempts: number;
  /** The SSO provider the sign-in's first step was with; null for a password. */
  readonly ssoProviderId: string | null;
}

/** A challenge lasts 5 minutes. */
export const SIGN_IN_CHALLENGE_LIFETIME_MS = 5 * 60 * 1000;
/** The 5th wrong code voids the challenge; the member starts again with their password. */
export const SIGN_IN_CHALLENGE_MAX_FAILURES = 5;
/** An enrolment, from the QR code to the first code, lasts 15 minutes. */
export const TOTP_ENROLMENT_LIFETIME_MS = 15 * 60 * 1000;

export function isChallengeLive(challenge: SignInChallenge, now: Date): boolean {
  return (
    challenge.expiresAt.getTime() > now.getTime() &&
    challenge.failedAttempts < SIGN_IN_CHALLENGE_MAX_FAILURES
  );
}

/** The member's ways of signing in, as many of each kind as they have. */
export interface SignInMethodCount {
  readonly password: boolean;
  /** Passkeys and linked SSO sign-ins. */
  readonly others: number;
}

/** docs/accounts-and-access/decisions/0001-sign-in-methods.md: the last one can't be removed. */
export function isLastSignInMethod(count: SignInMethodCount, removing: SignInMethodKind): boolean {
  const total = (count.password ? 1 : 0) + count.others;
  if (removing === "password" && !count.password) return false;
  return total <= 1;
}

/**
 * docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md: an admin's last second
 * factor, a passkey or an authenticator app, can't be removed.
 */
export function isAdminsLastSecondFactor(isAdmin: boolean, factorCount: number): boolean {
  return isAdmin && factorCount <= 1;
}
