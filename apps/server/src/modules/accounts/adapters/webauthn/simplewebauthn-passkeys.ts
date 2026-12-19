import {
  passkeyCreationOptionsSchema,
  passkeyRequestOptionsSchema,
  type AndroidApp,
  type PasskeyCreationOptions,
  type PasskeyRequestOptions,
} from "@nothomealone/contracts";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { isSignCountAcceptable } from "../../domain/sign-in-methods.ts";
import {
  PasskeySignCountWentBackError,
  PasskeyVerificationFailedError,
  type PasskeyAssertion,
  type PasskeyDescriptor,
  type PasskeyRegistration,
  type PasskeyUser,
  type PasskeyVerifier,
  type StoredPasskey,
  type VerifiedAssertion,
  type VerifiedPasskey,
} from "../../ports/passkey-verifier.ts";

/** The name the browser shows for the instance. */
const RELYING_PARTY_NAME = "NotHomeAlone";
/** How long the browser waits for the member, as long as the challenge lives. */
const CEREMONY_TIMEOUT_MS = 5 * 60 * 1000;

/** The relying-party ID: the host name of the instance's origin, without its port. */
export function relyingPartyId(instanceOrigin: string): string {
  return new URL(instanceOrigin).hostname;
}

/**
 * The origin Android's Credential Manager puts in a passkey's client data for an app signed with
 * the app's certificate: `android:apk-key-hash:` and the certificate's SHA-256, base64url without
 * padding.
 */
export function androidAppOrigin(app: Pick<AndroidApp, "certificateSha256">): string {
  return `android:apk-key-hash:${Buffer.from(app.certificateSha256, "hex").toString("base64url")}`;
}

/**
 * {@link PasskeyVerifier} on @simplewebauthn/server, for the instance at `instanceOrigin`. It also
 * accepts answers from the trusted Android builds `androidApps`, with the same relying-party ID
 * (docs/mobile-app/decisions/0025-native-passkeys-on-android.md).
 */
export class SimpleWebauthnPasskeys implements PasskeyVerifier {
  readonly #origins: string[];
  readonly #rpId: string;

  constructor(instanceOrigin: string, androidApps: readonly AndroidApp[] = []) {
    this.#origins = [new URL(instanceOrigin).origin, ...androidApps.map(androidAppOrigin)];
    this.#rpId = relyingPartyId(instanceOrigin);
  }

  /** The origins a passkey's answer may come from: the instance's, then the Android builds'. */
  get expectedOrigins(): readonly string[] {
    return this.#origins;
  }

  async registrationOptions(
    user: PasskeyUser,
    exclude: readonly PasskeyDescriptor[],
  ): Promise<PasskeyCreationOptions> {
    const options = await generateRegistrationOptions({
      rpName: RELYING_PARTY_NAME,
      rpID: this.#rpId,
      userID: new Uint8Array(user.handle),
      userName: user.name,
      userDisplayName: user.displayName,
      timeout: CEREMONY_TIMEOUT_MS,
      attestationType: "none",
      excludeCredentials: exclude.map(toCredentialDescriptor),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    return passkeyCreationOptionsSchema.parse({
      ...options,
      rp: { ...options.rp, id: this.#rpId },
    });
  }

  async verifyRegistration(
    response: PasskeyRegistration,
    expectedChallenge: string,
  ): Promise<VerifiedPasskey> {
    const result = await verifyOrFail(() =>
      verifyRegistrationResponse({
        response: registrationResponseOf(response),
        expectedChallenge,
        expectedOrigin: this.#origins,
        expectedRPID: this.#rpId,
        requireUserVerification: true,
      }),
    );
    if (!result.verified) throw new PasskeyVerificationFailedError("Registration not verified");
    const { credential, aaguid, credentialBackedUp } = result.registrationInfo;
    return {
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey),
      signCount: credential.counter,
      transports: credential.transports ?? [],
      aaguid,
      backedUp: credentialBackedUp,
    };
  }

  async authenticationOptions(
    allow?: readonly PasskeyDescriptor[],
  ): Promise<PasskeyRequestOptions> {
    const options = await generateAuthenticationOptions({
      rpID: this.#rpId,
      timeout: CEREMONY_TIMEOUT_MS,
      userVerification: "required",
      ...(allow === undefined ? {} : { allowCredentials: allow.map(toCredentialDescriptor) }),
    });
    return passkeyRequestOptionsSchema.parse({ ...options, rpId: this.#rpId });
  }

  async verifyAuthentication(
    response: PasskeyAssertion,
    expectedChallenge: string,
    passkey: StoredPasskey,
  ): Promise<VerifiedAssertion> {
    const result = await verifyOrFail(() =>
      verifyAuthenticationResponse({
        response: authenticationResponseOf(response),
        expectedChallenge,
        expectedOrigin: this.#origins,
        expectedRPID: this.#rpId,
        requireUserVerification: true,
        // The counter is checked below, so a counter that went back is told apart from a forgery.
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(passkey.publicKey),
          counter: 0,
          ...(passkey.transports === null ? {} : { transports: [...passkey.transports] }),
        },
      }),
    );
    if (!result.verified) throw new PasskeyVerificationFailedError("Assertion not verified");
    const { newCounter, credentialBackedUp } = result.authenticationInfo;
    if (!isSignCountAcceptable(passkey.signCount, newCounter)) {
      throw new PasskeySignCountWentBackError(
        `Sign count ${String(newCounter)} is not past ${String(passkey.signCount)}`,
      );
    }
    return { signCount: newCounter, backedUp: credentialBackedUp };
  }
}

function toCredentialDescriptor(passkey: PasskeyDescriptor): { id: string; transports?: string[] } {
  return {
    id: passkey.credentialId,
    ...(passkey.transports === null ? {} : { transports: [...passkey.transports] }),
  };
}

/**
 * The browser's answer in the library's shape, with the fields it reads. Its extension results
 * are left out: the instance asks for no extension.
 */
function registrationResponseOf(response: PasskeyRegistration): RegistrationResponseJSON {
  const transports = stringsOf(response.response["transports"]);
  return {
    id: response.id,
    rawId: response.rawId,
    type: response.type,
    clientExtensionResults: {},
    response: {
      clientDataJSON: response.response.clientDataJSON,
      attestationObject: response.response.attestationObject,
      ...(transports === undefined ? {} : { transports }),
    },
  };
}

function authenticationResponseOf(response: PasskeyAssertion): AuthenticationResponseJSON {
  const userHandle = response.response["userHandle"];
  return {
    id: response.id,
    rawId: response.rawId,
    type: response.type,
    clientExtensionResults: {},
    response: {
      clientDataJSON: response.response.clientDataJSON,
      authenticatorData: response.response.authenticatorData,
      signature: response.response.signature,
      ...(typeof userHandle === "string" ? { userHandle } : {}),
    },
  };
}

/** The strings of a JSON array; undefined for anything else. */
function stringsOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((each): each is string => typeof each === "string");
}

async function verifyOrFail<T>(verify: () => Promise<T>): Promise<T> {
  try {
    return await verify();
  } catch (error) {
    throw new PasskeyVerificationFailedError("Passkey verification failed", { cause: error });
  }
}
