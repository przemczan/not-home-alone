import {
  appSignInRoutes,
  passkeyRequestOptionsSchema,
  type AppSession,
} from "@nothomealone/contracts";
import { auditOriginOf } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { ExchangeAppSignInCode, IssueAppSignInCode } from "../../application/app-sign-in.ts";
import type {
  IssueGoogleSignInNonce,
  SignInWithGoogleAccount,
} from "../../application/google-account-sign-in.ts";
import type { SignInWithPasskey, StartPasskeySignIn } from "../../application/passkeys.ts";
import type { SignedIn } from "../../application/session-starter.ts";
import { signedInCaller, type SessionAnswer } from "./bodies.ts";
import { signedWebauthnChallenge } from "./passkeys-handlers.ts";
import { answeringProblems } from "./problems.ts";

/**
 * The native app's sign-in (docs/accounts-and-access/decisions/0016-mobile-app-sign-in.md), with a
 * phone Google account (docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md),
 * and with a passkey (docs/mobile-app/decisions/0025-native-passkeys-on-android.md).
 */
export interface AppSignInServices {
  readonly issueAppSignInCode: IssueAppSignInCode;
  readonly exchangeAppSignInCode: ExchangeAppSignInCode;
  readonly issueGoogleSignInNonce: IssueGoogleSignInNonce;
  readonly signInWithGoogleAccount: SignInWithGoogleAccount;
  readonly startPasskeySignIn: StartPasskeySignIn;
  readonly signInWithPasskey: SignInWithPasskey;
}

/**
 * The app sign-in routes: the browser asks for the code once the member confirmed, and the app
 * swaps it for a bearer token; or the app signs in with a phone Google account's ID token or a
 * passkey. None sets a cookie: the token is the app's alone, and a passkey's answer names its own
 * challenge.
 */
export function createAppSignInHandlers(
  services: AppSignInServices,
  sessionAnswer: SessionAnswer,
): RouteHandlers {
  return {
    ...handle(appSignInRoutes.issueAppSignInCode, ({ body }, context) =>
      answeringProblems(() => {
        const redirectTo = services.issueAppSignInCode.execute(
          signedInCaller(context),
          body,
          auditOriginOf(context),
        );
        return { status: 200, body: { redirectTo } };
      }),
    ),

    ...handle(appSignInRoutes.exchangeAppSignInCode, ({ body }, context) =>
      answeringProblems(() => {
        const signedIn = services.exchangeAppSignInCode.execute(
          context.familyId,
          body,
          auditOriginOf(context),
        );
        return { status: 200, body: appSessionBody(signedIn, sessionAnswer) };
      }),
    ),

    ...handle(appSignInRoutes.issueGoogleSignInNonce, (_input, context) =>
      answeringProblems(() => {
        const nonce = services.issueGoogleSignInNonce.execute(
          context.familyId,
          auditOriginOf(context),
        );
        return { status: 200, body: { nonce } };
      }),
    ),

    ...handle(appSignInRoutes.signInWithGoogleAccount, ({ body }, context) =>
      answeringProblems(async () => {
        const signedIn = await services.signInWithGoogleAccount.execute(
          context.familyId,
          body,
          auditOriginOf(context),
        );
        return { status: 200, body: appSessionBody(signedIn, sessionAnswer) };
      }),
    ),

    ...handle(appSignInRoutes.startAppPasskeySignIn, (_input, context) =>
      answeringProblems(async () => {
        const started = await services.startPasskeySignIn.execute(
          context.familyId,
          auditOriginOf(context),
        );
        return {
          status: 200,
          body: { options: passkeyRequestOptionsSchema.parse(started.options) },
        };
      }),
    ),

    ...handle(appSignInRoutes.signInAppWithPasskey, ({ body }, context) =>
      answeringProblems(async () => {
        const signedIn = await services.signInWithPasskey.execute(
          context.familyId,
          { response: body.response, challenge: signedWebauthnChallenge(body.response) },
          { sharedDevice: false, client: "app", origin: auditOriginOf(context) },
        );
        return { status: 200, body: appSessionBody(signedIn, sessionAnswer) };
      }),
    ),
  };
}

/** A new app session's bearer token, which is answered this once, and the session. */
function appSessionBody(signedIn: SignedIn, sessionAnswer: SessionAnswer): AppSession {
  if (signedIn.token === null) throw new Error("A new app session started without a token");
  return { token: signedIn.token, session: sessionAnswer(signedIn.member, signedIn) };
}
