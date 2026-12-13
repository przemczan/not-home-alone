/**
 * A JSON object a ceremony passes between the browser and the verifier as it came: only the fields
 * named are read here; the verifier checks the rest. The HTTP adapter maps the contracts' shapes to
 * and from these (docs/architecture/decisions/0004-module-layers.md).
 */
interface WebauthnJson {
  readonly [field: string]: unknown;
}

/** Options for `navigator.credentials.create()` or `.get()`, with the challenge they carry. */
export interface PasskeyOptions extends WebauthnJson {
  /** The challenge, base64url, which the ceremony's finish must answer. */
  readonly challenge: string;
}

/** A browser's `RegistrationResponseJSON`: a new passkey. */
export interface PasskeyRegistration extends WebauthnJson {
  readonly id: string;
  readonly rawId: string;
  readonly type: "public-key";
  readonly response: WebauthnJson & {
    readonly clientDataJSON: string;
    readonly attestationObject: string;
  };
}

/** A browser's `AuthenticationResponseJSON`: a passkey's answer to a challenge. */
export interface PasskeyAssertion extends WebauthnJson {
  /** The passkey's credential id, base64url. */
  readonly id: string;
  readonly rawId: string;
  readonly type: "public-key";
  readonly response: WebauthnJson & {
    readonly clientDataJSON: string;
    readonly authenticatorData: string;
    readonly signature: string;
  };
}

/** The member a new passkey is made for, as the browser shows them. */
export interface PasskeyUser {
  /** The member's WebAuthn user handle: 32 random bytes, never their id. */
  readonly handle: Buffer;
  readonly name: string;
  readonly displayName: string;
}

/** A passkey the options name, to leave out on registration or allow on sign-in. */
export interface PasskeyDescriptor {
  readonly credentialId: string;
  readonly transports: readonly string[] | null;
}

/** A new passkey, verified: what is stored of it. */
export interface VerifiedPasskey {
  readonly credentialId: string;
  readonly publicKey: Buffer;
  readonly signCount: number;
  readonly transports: readonly string[];
  readonly aaguid: string;
  readonly backedUp: boolean;
}

/** A stored passkey an assertion is checked against. */
export interface StoredPasskey extends PasskeyDescriptor {
  readonly publicKey: Buffer;
  readonly signCount: number;
}

/** A sign-in assertion, verified. */
export interface VerifiedAssertion {
  readonly signCount: number;
  readonly backedUp: boolean;
}

/**
 * The browser's answer didn't check out: another challenge, origin or relying-party ID, no user
 * verification, or a bad signature.
 */
export class PasskeyVerificationFailedError extends Error {
  override readonly name = "PasskeyVerificationFailedError";
}

/** The passkey's signature counter didn't move on, as a cloned passkey's may not. */
export class PasskeySignCountWentBackError extends Error {
  override readonly name = "PasskeySignCountWentBackError";
}

/**
 * WebAuthn for the instance as the relying party
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md): options with a fresh
 * challenge, user verification always required, discoverable credentials and no attestation; and
 * the checks of what the browser answers, against the instance's origin and host name.
 */
export interface PasskeyVerifier {
  registrationOptions(
    user: PasskeyUser,
    exclude: readonly PasskeyDescriptor[],
  ): Promise<PasskeyOptions>;
  /** Throws {@link PasskeyVerificationFailedError}. */
  verifyRegistration(
    response: PasskeyRegistration,
    expectedChallenge: string,
  ): Promise<VerifiedPasskey>;
  /** Options any discoverable passkey may answer, or only `allow` when given. */
  authenticationOptions(allow?: readonly PasskeyDescriptor[]): Promise<PasskeyOptions>;
  /**
   * Throws {@link PasskeyVerificationFailedError}, or {@link PasskeySignCountWentBackError} when
   * the signature counter didn't move on.
   */
  verifyAuthentication(
    response: PasskeyAssertion,
    expectedChallenge: string,
    passkey: StoredPasskey,
  ): Promise<VerifiedAssertion>;
}
