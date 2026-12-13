/**
 * docs/accounts-and-access/decisions/0001-sign-in-methods.md: what a member signs in with. A
 * password and SSO sign-ins exist now; passkeys come as a further kind, with its own build.
 */
export const signInMethodKinds = ["password", "passkey", "sso"] as const;
export type SignInMethodKind = (typeof signInMethodKinds)[number];

/**
 * docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md: what proves a sign-in a
 * second time. An authenticator app (`totp`) now; a passkey later.
 */
export const secondFactorKinds = ["totp", "passkey"] as const;
export type SecondFactorKind = (typeof secondFactorKinds)[number];

/** How a member answers a sign-in's second-factor step. */
export const secondFactorMethods = ["totp", "recovery-code"] as const;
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
  /** Linked SSO sign-ins, and passkeys once they exist. */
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
 * factor can't be removed.
 */
export function isAdminsLastSecondFactor(isAdmin: boolean, factorCount: number): boolean {
  return isAdmin && factorCount <= 1;
}
