import { z } from "zod";
import {
  displayNameSchema,
  newPasskeySchema,
  setupTokenSchema,
  signedInSessionSchema,
  usernameSchema,
} from "./accounts.ts";
import { invitationTokenSchema } from "./invitations.ts";
import {
  passkeyAssertionSchema,
  passkeyCreationOptionsSchema,
  passkeyNameSchema,
  passkeyRequestOptionsSchema,
} from "./passkey-credentials.ts";
import { defineRoute } from "./route.ts";
import { addedSecondFactorSchema, secondFactorSchema } from "./sign-in-methods.ts";

/**
 * Passkeys (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md). Every ceremony
 * has two calls: its options, which set the `__Host-nha_webauthn` cookie naming the challenge for 5
 * minutes, and its finish, which uses that challenge once. The native app keeps no cookie: with its
 * bearer token, the finish finds the challenge the passkey signed in its answer instead
 * (docs/mobile-app/decisions/0025-native-passkeys-on-android.md). Passkeys work at the instance's
 * `PUBLIC_ORIGIN`, whose host name is the relying-party ID, and in the app's trusted Android builds.
 */

export const MAX_PASSKEYS_PER_MEMBER = 20;

/** The cookie that names a WebAuthn ceremony's challenge between its options and its finish. */
export const WEBAUTHN_COOKIE_NAME = "__Host-nha_webauthn";

/** Why a passkey was refused, as a `passkey-failed` problem's `reasons`. */
export const passkeyFailures = [
  "challenge-invalid",
  "verification-failed",
  "unknown-passkey",
  "sign-count-went-back",
  "already-added",
  "too-many-passkeys",
] as const;
export type PasskeyFailure = (typeof passkeyFailures)[number];

const creationOptionsResponse = z
  .strictObject({ options: passkeyCreationOptionsSchema })
  .describe("The options for `navigator.credentials.create()`.");

const requestOptionsResponse = z
  .strictObject({ options: passkeyRequestOptionsSchema })
  .describe("The options for `navigator.credentials.get()`.");

const passkeyParamsSchema = z.strictObject({
  secondFactorId: z.uuid().describe("The passkey's id, as a second factor's."),
});

export const passkeysRoutes = {
  startPasskeySignIn: defineRoute({
    method: "post",
    path: "/api/v1/session/passkey/options",
    operationId: "startPasskeySignIn",
    description:
      "Starts signing in with a passkey alone, with no username: answers options any of the instance's passkeys may answer, and sets the WebAuthn cookie.",
    access: "public",
    responses: { 200: requestOptionsResponse },
  }),
  signInWithPasskey: defineRoute({
    method: "post",
    path: "/api/v1/session/passkey",
    operationId: "signInWithPasskey",
    description:
      "Signs in with a passkey, user verified, and sets the session cookie; it never asks for a second step. An unknown passkey, a used or expired challenge, a sign count that went back or a disabled member is `sign-in-failed`, which counts against the sign-in limits.",
    access: "public",
    request: {
      body: z
        .strictObject({
          response: passkeyAssertionSchema,
          sharedDevice: z
            .boolean()
            .default(false)
            .describe(
              "This is a shared device: the session ends sooner, after the shared-device lifetimes.",
            ),
        })
        .describe("The passkey's answer."),
    },
    responses: { 200: signedInSessionSchema },
  }),
  startPasskeySecondFactor: defineRoute({
    method: "post",
    path: "/api/v1/session/second-factor/passkey/options",
    operationId: "startPasskeySecondFactor",
    description:
      "For a sign-in waiting for its second step, from the challenge cookie: answers options only the member's own passkeys may answer, and sets the WebAuthn cookie. `verifySecondFactor` with method `passkey` finishes it. No live challenge is `sign-in-required`.",
    access: "public",
    responses: { 200: requestOptionsResponse },
  }),
  startPasskeyConfirm: defineRoute({
    method: "post",
    path: "/api/v1/session/confirm/passkey/options",
    operationId: "startPasskeyConfirm",
    description:
      "Starts confirming the signed-in member's sign-in with one of their passkeys, and sets the WebAuthn cookie; with a bearer token it sets none, and the finish finds the challenge in the passkey's answer. A member with no passkey is `passkey-failed`.",
    access: "member",
    responses: { 200: requestOptionsResponse },
  }),
  confirmSignInWithPasskey: defineRoute({
    method: "post",
    path: "/api/v1/session/confirm/passkey",
    operationId: "confirmSignInWithPasskey",
    description:
      "Confirms the signed-in member's sign-in with one of their passkeys, which counts as a recent sign-in for the next 10 minutes. A refused passkey is `sign-in-failed`.",
    access: "member",
    request: {
      body: z.strictObject({ response: passkeyAssertionSchema }).describe("The passkey's answer."),
    },
    responses: { 200: signedInSessionSchema },
  }),
  startOwnPasskeyRegistration: defineRoute({
    method: "post",
    path: "/api/v1/account/passkeys/options",
    operationId: "startOwnPasskeyRegistration",
    description:
      "Starts adding a passkey for the caller: answers options that leave out their passkeys already added, and sets the WebAuthn cookie; with a bearer token it sets none, and the finish finds the challenge in the passkey's answer. A member with 20 passkeys is `passkey-failed`.",
    access: "member",
    recentSignIn: true,
    responses: { 200: creationOptionsResponse },
  }),
  addOwnPasskey: defineRoute({
    method: "post",
    path: "/api/v1/account/passkeys",
    operationId: "addOwnPasskey",
    description:
      "Adds the passkey the browser made, under the caller's name for it. An admin's first second factor also creates their 10 recovery codes, answered only this once; anyone else's passkey is a sign-in method only and brings none. A refused passkey is `passkey-failed`.",
    access: "member",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({ response: newPasskeySchema.shape.response, name: passkeyNameSchema })
        .describe("The new passkey and the member's name for it."),
    },
    responses: { 201: addedSecondFactorSchema },
  }),
  renameOwnPasskey: defineRoute({
    method: "patch",
    path: "/api/v1/account/second-factors/:secondFactorId",
    operationId: "renameOwnPasskey",
    description:
      "Renames one of the caller's passkeys. Any other id, an authenticator app's too, is `not-found`.",
    access: "member",
    recentSignIn: true,
    request: {
      params: passkeyParamsSchema,
      body: z.strictObject({ name: passkeyNameSchema }).describe("The passkey's new name."),
    },
    responses: { 200: secondFactorSchema },
  }),
  startSetupPasskey: defineRoute({
    method: "post",
    path: "/api/v1/setup/passkey/options",
    operationId: "startSetupPasskey",
    description:
      "Starts the passkey a set-up link adds, without using the link: a member's instead of a password, or a first or reset admin's as their second factor. Answers its options and sets the WebAuthn cookie; `completeSetup` finishes it. The first admin gives the username and display name they set up with.",
    access: "public",
    request: {
      body: z
        .strictObject({
          token: setupTokenSchema,
          username: usernameSchema.optional().describe("The first admin's username."),
          displayName: displayNameSchema.optional().describe("The first admin's display name."),
        })
        .describe("The set-up link, and the first admin's names."),
    },
    responses: { 200: creationOptionsResponse },
  }),
  startJoinPasskey: defineRoute({
    method: "post",
    path: "/api/v1/invitations/accept/passkey/options",
    operationId: "startJoinPasskey",
    description:
      "Starts the passkey an invitee joins with instead of a password, without using the invitation: answers its options and sets the WebAuthn cookie; `acceptInvitation` finishes it with the same username and display name.",
    access: "public",
    request: {
      body: z
        .strictObject({
          token: invitationTokenSchema,
          username: usernameSchema,
          displayName: displayNameSchema,
        })
        .describe("The invitation and the new member's names."),
    },
    responses: { 200: creationOptionsResponse },
  }),
} as const;
