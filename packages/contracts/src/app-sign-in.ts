import { z } from "zod";
import { signedInSessionSchema } from "./accounts.ts";
import { defineRoute } from "./route.ts";

/**
 * The native app's sign-in (docs/accounts-and-access/decisions/0016-mobile-app-sign-in.md,
 * docs/architecture/decisions/0007-mobile-app-authentication.md): the app opens `/app-sign-in` in the
 * system browser with a PKCE pair, the member signs in and confirms, the server sends a one-time
 * code to the app's link, and the app swaps it for a bearer token.
 */

/**
 * The app links the server may send a one-time code to, matched exactly. They must match the link
 * the app is built with, so they are fixed here, never an operator's setting: the app's
 * `nha.appSignInRedirectUri` Gradle property must be one of them, which `app-sign-in-link.test.ts`
 * checks. The link is on the app's own private-use scheme (RFC 8252 §7.1), its application ID, so
 * it opens the app from any server with no domain to verify
 * (docs/mobile-app/decisions/0023-sign-in-link-on-the-apps-own-scheme.md).
 */
export const appSignInRedirectUris: readonly string[] = [
  "com.notnullsoft.nothomealone:/app-sign-in",
];

/** The only PKCE method accepted (RFC 7636): `plain` would let whoever sees the link swap the code. */
export const appSignInCodeChallengeMethods = ["S256"] as const;

export const APP_SIGN_IN_STATE_MAX_LENGTH = 512;

const base64UrlPattern = /^[A-Za-z0-9_-]+$/;

export const appSignInRedirectUriSchema = z
  .string()
  .max(2048)
  .describe("The app's link the code is sent to; one of the app links the server allows, exactly.");

export const appSignInCodeChallengeSchema = z
  .string()
  .length(43)
  .regex(base64UrlPattern)
  .describe("The PKCE code challenge: the base64url SHA-256 of the verifier, 43 characters.");

export const appSignInCodeChallengeMethodSchema = z
  .enum(appSignInCodeChallengeMethods)
  .describe("The PKCE method; only `S256`.");

export const appSignInStateSchema = z
  .string()
  .min(1)
  .max(APP_SIGN_IN_STATE_MAX_LENGTH)
  .describe("The app's own value, sent back unchanged with the code, at most 512 characters.");

/** RFC 7636 §4.1: 43 to 128 unreserved characters. */
export const appSignInCodeVerifierSchema = z
  .string()
  .min(43)
  .max(128)
  .regex(/^[A-Za-z0-9._~-]+$/)
  .describe("The PKCE code verifier the challenge was made from, 43–128 characters.");

export const appSignInCodeSchema = z
  .string()
  .min(1)
  .max(256)
  .describe("The one-time code the app received on its link.");

export const issueAppSignInCodeSchema = z
  .strictObject({
    redirectUri: appSignInRedirectUriSchema,
    codeChallenge: appSignInCodeChallengeSchema,
    codeChallengeMethod: appSignInCodeChallengeMethodSchema,
    state: appSignInStateSchema,
  })
  .describe("The app's request, as `/app-sign-in` received it.");
export type IssueAppSignInCode = z.infer<typeof issueAppSignInCodeSchema>;

export const issuedAppSignInCodeSchema = z
  .strictObject({
    redirectTo: z
      .url()
      .describe(
        "The app's link with `code` and `state`, to send the browser to with `location.assign`.",
      ),
  })
  .describe("Where the browser goes to hand the code to the app.");
export type IssuedAppSignInCode = z.infer<typeof issuedAppSignInCodeSchema>;

export const exchangeAppSignInCodeSchema = z
  .strictObject({
    code: appSignInCodeSchema,
    codeVerifier: appSignInCodeVerifierSchema,
    redirectUri: appSignInRedirectUriSchema.describe("The same app link the code was issued for."),
  })
  .describe("The code and the PKCE verifier to swap for a bearer token.");
export type ExchangeAppSignInCode = z.infer<typeof exchangeAppSignInCodeSchema>;

export const appSessionSchema = z
  .strictObject({
    token: z
      .string()
      .describe(
        "The app session's bearer token, sent as `Authorization: Bearer <token>`; the server keeps only its hash, and it is never answered again.",
      ),
    session: signedInSessionSchema,
  })
  .describe("The app is signed in on a new own-device session.");
export type AppSession = z.infer<typeof appSessionSchema>;

/**
 * The publisher's Google Web client ID: the one audience the server accepts a phone Google account's
 * ID token for, and the `serverClientId` the Play build asks Android's account picker with
 * (docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md). It must equal the
 * app's `nha.googleServerClientId` Gradle property, which `app-sign-in-link.test.ts` checks. Empty
 * turns phone Google account sign-in off on both sides; apps/mobile/google-sign-in/README.md says
 * how to create the client.
 */
export const publisherGoogleServerClientId: string = "";

export const googleSignInNonceSchema = z
  .string()
  .min(16)
  .max(128)
  .regex(base64UrlPattern)
  .describe("The server's single-use nonce for one phone Google account sign-in, base64url.");

export const googleIdTokenSchema = z
  .string()
  .min(1)
  .max(8192)
  .describe(
    "The ID token Android's account picker answered for the publisher's Google Web client.",
  );

export const issuedGoogleSignInNonceSchema = z
  .strictObject({ nonce: googleSignInNonceSchema })
  .describe(
    "A nonce to pass to the account picker; it lasts 5 minutes and is used up by one sign-in.",
  );
export type IssuedGoogleSignInNonce = z.infer<typeof issuedGoogleSignInNonceSchema>;

export const signInWithGoogleAccountSchema = z
  .strictObject({
    idToken: googleIdTokenSchema,
    nonce: googleSignInNonceSchema.describe("The nonce the token was asked for with."),
  })
  .describe("The phone Google account's ID token and the nonce it carries.");
export type SignInWithGoogleAccount = z.infer<typeof signInWithGoogleAccountSchema>;

export const appSignInRoutes = {
  issueAppSignInCode: defineRoute({
    method: "post",
    path: "/api/v1/app-sign-in/codes",
    operationId: "issueAppSignInCode",
    description:
      "Issues a one-time code for the native app, after the signed-in member confirmed on `/app-sign-in`. The code lasts 60 seconds, works once, and swaps only with the PKCE verifier and the same link. A link the server doesn't allow is `app-sign-in-redirect-invalid`.",
    access: "member",
    request: { body: issueAppSignInCodeSchema },
    responses: { 200: issuedAppSignInCodeSchema },
  }),
  exchangeAppSignInCode: defineRoute({
    method: "post",
    path: "/api/v1/app-sign-in/token",
    operationId: "exchangeAppSignInCode",
    description:
      "Swaps a one-time code and its PKCE verifier for a bearer token on a new own-device app session; sets no cookie. An unknown, expired or used code, a wrong verifier or another link are all `app-sign-in-code-invalid` and count as failed sign-ins from the address; a used code also ends the session it started.",
    access: "public",
    request: { body: exchangeAppSignInCodeSchema },
    responses: { 200: appSessionSchema },
  }),
  issueGoogleSignInNonce: defineRoute({
    method: "post",
    path: "/api/v1/app-sign-in/google/nonce",
    operationId: "issueGoogleSignInNonce",
    description:
      "Issues a single-use nonce for signing the native app in with a phone Google account, which lasts 5 minutes. While the family doesn't offer it (`googleAccountSignIn` of `listEnabledSsoProviders` is false) it is `not-found`. Limited per address.",
    access: "public",
    responses: { 200: issuedGoogleSignInNonceSchema },
  }),
  signInWithGoogleAccount: defineRoute({
    method: "post",
    path: "/api/v1/app-sign-in/google",
    operationId: "signInWithGoogleAccount",
    description:
      "Signs the native app in with a phone Google account's ID token on a new own-device app session; sets no cookie. The token must be signed by Google for the publisher's Web client and carry the unused nonce, and its (issuer, subject) must be linked to a member through the family's enabled Google provider. Every failure is the same `sign-in-failed` and counts against the sign-in limits; a member who must confirm with a second factor is `second-factor-required` and signs in in the browser instead.",
    access: "public",
    request: { body: signInWithGoogleAccountSchema },
    responses: { 200: appSessionSchema },
  }),
} as const;
