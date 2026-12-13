import { z } from "zod";

/**
 * The WebAuthn shapes a passkey travels in
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md): the options the server
 * answers for `navigator.credentials.create()` and `.get()`, and the browser's answer to them, as
 * the WebAuthn Level 3 JSON forms. Only the fields the server reads are named; the rest pass
 * through to the browser and back as they are.
 */

export const PASSKEY_NAME_MAX_LENGTH = 60;

const base64urlSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]*$/)
  .max(8192);

const publicKeyType = z.literal("public-key").describe("Always `public-key`.");

export const passkeyNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(PASSKEY_NAME_MAX_LENGTH)
  .describe("The member's name for the passkey, 1–60 characters, such as the device it is on.");

export const passkeyCreationOptionsSchema = z
  .looseObject({
    challenge: base64urlSchema.describe("The challenge, base64url, used once within 5 minutes."),
    rp: z
      .looseObject({
        id: z.string().describe("The relying-party ID: the instance's host name."),
        name: z.string().describe("The name the browser shows."),
      })
      .describe("The instance, as the relying party."),
    user: z
      .looseObject({
        id: base64urlSchema.describe("The member's WebAuthn user handle, never their id."),
        name: z.string().describe("The member's username."),
        displayName: z.string().describe("The member's display name."),
      })
      .describe("The member the passkey is for."),
  })
  .describe(
    "`PublicKeyCredentialCreationOptionsJSON` for `navigator.credentials.create()`: user verification required, a discoverable credential, no attestation.",
  );
export type PasskeyCreationOptions = z.infer<typeof passkeyCreationOptionsSchema>;

export const passkeyRequestOptionsSchema = z
  .looseObject({
    challenge: base64urlSchema.describe("The challenge, base64url, used once within 5 minutes."),
    rpId: z.string().describe("The relying-party ID: the instance's host name."),
    allowCredentials: z
      .array(
        z
          .looseObject({
            id: base64urlSchema.describe("The passkey's credential id."),
            type: publicKeyType,
          })
          .describe("A passkey."),
      )
      .optional()
      .describe("The passkeys that may answer; left out, any of the instance's may."),
  })
  .describe(
    "`PublicKeyCredentialRequestOptionsJSON` for `navigator.credentials.get()`, with user verification required.",
  );
export type PasskeyRequestOptions = z.infer<typeof passkeyRequestOptionsSchema>;

export const passkeyRegistrationSchema = z
  .looseObject({
    id: base64urlSchema.min(1).describe("The new credential's id."),
    rawId: base64urlSchema.min(1).describe("The same id."),
    type: publicKeyType,
    response: z
      .looseObject({
        clientDataJSON: base64urlSchema.min(1).describe("The browser's client data."),
        attestationObject: base64urlSchema
          .min(1)
          .describe("The new credential and its public key."),
      })
      .describe("The authenticator's attestation response."),
  })
  .describe("`RegistrationResponseJSON`: what `navigator.credentials.create()` answered.");
export type PasskeyRegistration = z.infer<typeof passkeyRegistrationSchema>;

export const passkeyAssertionSchema = z
  .looseObject({
    id: base64urlSchema.min(1).describe("The credential's id."),
    rawId: base64urlSchema.min(1).describe("The same id."),
    type: publicKeyType,
    response: z
      .looseObject({
        clientDataJSON: base64urlSchema.min(1).describe("The browser's client data."),
        authenticatorData: base64urlSchema.min(1).describe("The authenticator's data and flags."),
        signature: base64urlSchema.min(1).describe("The signature over the challenge."),
      })
      .describe("The authenticator's assertion response."),
  })
  .describe("`AuthenticationResponseJSON`: what `navigator.credentials.get()` answered.");
export type PasskeyAssertion = z.infer<typeof passkeyAssertionSchema>;
