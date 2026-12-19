import type {
  PasskeyAssertion as AssertionBody,
  PasskeyRegistration as RegistrationBody,
} from "@nothomealone/contracts";
import {
  PasskeySignCountWentBackError,
  PasskeyVerificationFailedError,
  type PasskeyAssertion,
  type PasskeyDescriptor,
  type PasskeyOptions,
  type PasskeyRegistration,
  type PasskeyUser,
  type PasskeyVerifier,
  type StoredPasskey,
  type VerifiedAssertion,
  type VerifiedPasskey,
} from "../modules/accounts/index.ts";

const RP_ID = "localhost";
const AAGUID = "00000000-0000-0000-0000-000000000000";
/** The signature a fake assertion carries unless it is meant to fail. */
const GOOD_SIGNATURE = "c2lnbmVk";

function base64url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

function fromBase64url(text: string): string {
  return Buffer.from(text, "base64url").toString("utf8");
}

/** Client data as WebAuthn makes it, base64url JSON, holding the challenge it was made for. */
function clientDataJson(type: "webauthn.create" | "webauthn.get", challenge: string): string {
  return base64url(JSON.stringify({ type, challenge, origin: "http://localhost" }));
}

/** The challenge client data holds; undefined for anything else. */
function challengeOf(clientDataJSON: string): string | undefined {
  try {
    const clientData: unknown = JSON.parse(fromBase64url(clientDataJSON));
    const challenge =
      typeof clientData === "object" && clientData !== null && "challenge" in clientData
        ? clientData.challenge
        : undefined;
    return typeof challenge === "string" ? challenge : undefined;
  } catch {
    return undefined;
  }
}

/** The public key the fake stores for a credential, so an assertion is checked against it. */
function publicKeyOf(credentialId: string): Buffer {
  return Buffer.from(`public-key:${credentialId}`, "utf8");
}

/**
 * What a browser would answer `navigator.credentials.create()` with, for the fake: the client data
 * holds the challenge.
 */
export function fakeRegistration(credentialId: string, challenge: string): RegistrationBody {
  return {
    id: credentialId,
    rawId: credentialId,
    type: "public-key",
    response: {
      clientDataJSON: clientDataJson("webauthn.create", challenge),
      attestationObject: base64url("none"),
    },
  };
}

/**
 * What a browser would answer `navigator.credentials.get()` with, for the fake: the client data
 * holds the challenge, the authenticator data the signature counter.
 */
export function fakeAssertion(
  credentialId: string,
  challenge: string,
  signCount = 0,
  options: { readonly forged?: boolean } = {},
): AssertionBody {
  return {
    id: credentialId,
    rawId: credentialId,
    type: "public-key",
    response: {
      clientDataJSON: clientDataJson("webauthn.get", challenge),
      authenticatorData: base64url(String(signCount)),
      signature: options.forged === true ? base64url("forged") : GOOD_SIGNATURE,
    },
  };
}

/**
 * A deterministic {@link PasskeyVerifier} for tests, which have no authenticator: challenges are
 * numbered, a registration's credential comes from its id, and an assertion passes when it names
 * the challenge, isn't forged and its counter moved on. It keeps what the last options were for.
 */
export class FakePasskeyVerifier implements PasskeyVerifier {
  #next = 0;
  /** The user the last registration options were for. */
  lastUser: PasskeyUser | null = null;
  /** The passkeys the last registration options left out. */
  lastExcluded: readonly PasskeyDescriptor[] = [];
  /** The passkeys the last authentication options allowed; undefined for any. */
  lastAllowed: readonly PasskeyDescriptor[] | undefined = undefined;

  #challenge(): string {
    this.#next += 1;
    return base64url(`challenge-${String(this.#next)}`);
  }

  registrationOptions(
    user: PasskeyUser,
    exclude: readonly PasskeyDescriptor[],
  ): Promise<PasskeyOptions> {
    this.lastUser = user;
    this.lastExcluded = exclude;
    return Promise.resolve({
      challenge: this.#challenge(),
      rp: { id: RP_ID, name: "NotHomeAlone" },
      user: {
        id: user.handle.toString("base64url"),
        name: user.name,
        displayName: user.displayName,
      },
      excludeCredentials: exclude.map((passkey) => ({
        id: passkey.credentialId,
        type: "public-key",
      })),
    });
  }

  verifyRegistration(
    response: PasskeyRegistration,
    expectedChallenge: string,
  ): Promise<VerifiedPasskey> {
    if (challengeOf(response.response.clientDataJSON) !== expectedChallenge) {
      return Promise.reject(new PasskeyVerificationFailedError("Another challenge"));
    }
    return Promise.resolve({
      credentialId: response.id,
      publicKey: publicKeyOf(response.id),
      signCount: 0,
      transports: ["internal"],
      aaguid: AAGUID,
      backedUp: true,
    });
  }

  authenticationOptions(allow?: readonly PasskeyDescriptor[]): Promise<PasskeyOptions> {
    this.lastAllowed = allow;
    return Promise.resolve({
      challenge: this.#challenge(),
      rpId: RP_ID,
      ...(allow === undefined
        ? {}
        : {
            allowCredentials: allow.map((passkey) => ({
              id: passkey.credentialId,
              type: "public-key" as const,
            })),
          }),
    });
  }

  verifyAuthentication(
    response: PasskeyAssertion,
    expectedChallenge: string,
    passkey: StoredPasskey,
  ): Promise<VerifiedAssertion> {
    if (
      challengeOf(response.response.clientDataJSON) !== expectedChallenge ||
      response.response.signature !== GOOD_SIGNATURE ||
      !passkey.publicKey.equals(publicKeyOf(response.id))
    ) {
      return Promise.reject(new PasskeyVerificationFailedError("Assertion not verified"));
    }
    const signCount = Number(fromBase64url(response.response.authenticatorData));
    // As 0003 has it: the counter moves on, or stays 0 for a passkey that keeps none.
    if (!(signCount > passkey.signCount || (signCount === 0 && passkey.signCount === 0))) {
      return Promise.reject(new PasskeySignCountWentBackError("Sign count went back"));
    }
    return Promise.resolve({ signCount, backedUp: true });
  }
}
