import {
  passkeyCreationOptionsSchema,
  passkeyRequestOptionsSchema,
  passkeysRoutes,
  type PasskeyCreationOptions,
  type PasskeyRequestOptions,
  type SignedInSession,
} from "@nothomealone/contracts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type {
  StartedPasskeyAssertion,
  StartedPasskeyRegistration,
} from "../../application/passkey-ceremonies.ts";
import type {
  AddPasskey,
  ConfirmSignInWithPasskey,
  RenamePasskey,
  SignInWithPasskey,
  StartJoinPasskey,
  StartPasskeyConfirm,
  StartPasskeyRegistration,
  StartPasskeySecondFactor,
  StartPasskeySignIn,
  StartSetupPasskey,
} from "../../application/passkeys.ts";
import type { SignedIn } from "../../application/session-starter.ts";
import type { WebauthnChallengeKey } from "../../domain/sign-in-methods.ts";
import { signedInCaller } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";
import { secondFactorBody } from "./sign-in-methods-handlers.ts";

/** Passkeys' ceremonies (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md). */
export interface PasskeysServices {
  readonly startPasskeySignIn: StartPasskeySignIn;
  readonly signInWithPasskey: SignInWithPasskey;
  readonly startPasskeySecondFactor: StartPasskeySecondFactor;
  readonly startPasskeyConfirm: StartPasskeyConfirm;
  readonly confirmSignInWithPasskey: ConfirmSignInWithPasskey;
  readonly startPasskeyRegistration: StartPasskeyRegistration;
  readonly addPasskey: AddPasskey;
  readonly renamePasskey: RenamePasskey;
  readonly startSetupPasskey: StartSetupPasskey;
  readonly startJoinPasskey: StartJoinPasskey;
}

/** What the accounts handlers share with these. */
export interface PasskeysHandlerTools {
  /** Counts a use of a set-up link or an invitation against the per-address limit. */
  readonly usingSetupLink: (context: RequestContext) => void;
  /** Ends the session the browser had before, sets the new one's cookie, and answers it. */
  readonly startSession: (context: RequestContext, signedIn: SignedIn) => SignedInSession;
}

/**
 * The challenge a browser's ceremony finish uses, from the WebAuthn cookie, which it clears: the
 * challenge works once, whatever the finish answers.
 */
export function takeWebauthnChallenge(context: RequestContext): WebauthnChallengeKey | undefined {
  const { challengeId } = context.webauthnCookie;
  if (challengeId === undefined) return undefined;
  context.webauthnCookie.clear();
  return { challengeId };
}

/**
 * The challenge a passkey signed, from its answer's client data: how the native app, which keeps
 * no cookie, names it (docs/mobile-app/decisions/0025-native-passkeys-on-android.md). Undefined
 * when the client data isn't the JSON WebAuthn makes.
 */
export function signedWebauthnChallenge(response: {
  readonly response: { readonly clientDataJSON: string };
}): WebauthnChallengeKey | undefined {
  try {
    const clientData: unknown = JSON.parse(
      Buffer.from(response.response.clientDataJSON, "base64url").toString("utf8"),
    );
    const challenge =
      typeof clientData === "object" && clientData !== null && "challenge" in clientData
        ? clientData.challenge
        : undefined;
    return typeof challenge === "string" && challenge !== ""
      ? { signedChallenge: challenge }
      : undefined;
  } catch {
    return undefined;
  }
}

/** The challenge a finish answers: the app's by its bearer token, a browser's by its cookie. */
function webauthnChallengeOf(
  context: RequestContext,
  response: { readonly response: { readonly clientDataJSON: string } },
): WebauthnChallengeKey | undefined {
  return context.transport === "bearer"
    ? signedWebauthnChallenge(response)
    : takeWebauthnChallenge(context);
}

/**
 * Keeps a started ceremony's challenge for a browser's finish in the WebAuthn cookie. The app, by
 * its bearer token, gets none: its finish names the challenge its passkey signed.
 */
function keepWebauthnChallenge(context: RequestContext, challengeId: string): void {
  if (context.transport !== "bearer") context.webauthnCookie.set(challengeId);
}

/** Keeps a registration's challenge for its finish, and answers its options. */
function creationOptionsAnswer(
  context: RequestContext,
  started: StartedPasskeyRegistration,
): { status: 200; body: { options: PasskeyCreationOptions } } {
  keepWebauthnChallenge(context, started.challengeId);
  return { status: 200, body: { options: passkeyCreationOptionsSchema.parse(started.options) } };
}

/** Keeps a sign-in's or confirmation's challenge for its finish, and answers its options. */
function requestOptionsAnswer(
  context: RequestContext,
  started: StartedPasskeyAssertion,
): { status: 200; body: { options: PasskeyRequestOptions } } {
  keepWebauthnChallenge(context, started.challengeId);
  return { status: 200, body: { options: passkeyRequestOptionsSchema.parse(started.options) } };
}

export function createPasskeysHandlers(
  services: PasskeysServices,
  tools: PasskeysHandlerTools,
): RouteHandlers {
  const { usingSetupLink, startSession } = tools;

  return {
    ...handle(passkeysRoutes.startPasskeySignIn, (_input, context) =>
      answeringProblems(async () =>
        requestOptionsAnswer(
          context,
          await services.startPasskeySignIn.execute(context.familyId, auditOriginOf(context)),
        ),
      ),
    ),

    // The browser's sign-in, by its cookie alone: the app signs in at `signInAppWithPasskey`, as a
    // session started here would end the app's and answer no token.
    ...handle(passkeysRoutes.signInWithPasskey, ({ body }, context) =>
      answeringProblems(async () => {
        const signedIn = await services.signInWithPasskey.execute(
          context.familyId,
          { response: body.response, challenge: takeWebauthnChallenge(context) },
          { sharedDevice: body.sharedDevice, origin: auditOriginOf(context) },
        );
        return { status: 200, body: startSession(context, signedIn) };
      }),
    ),

    ...handle(passkeysRoutes.startPasskeySecondFactor, (_input, context) =>
      answeringProblems(async () =>
        requestOptionsAnswer(
          context,
          await services.startPasskeySecondFactor.execute(
            context.familyId,
            context.challengeCookie.token,
          ),
        ),
      ),
    ),

    ...handle(passkeysRoutes.startPasskeyConfirm, (_input, context) =>
      answeringProblems(async () =>
        requestOptionsAnswer(
          context,
          await services.startPasskeyConfirm.execute(signedInCaller(context)),
        ),
      ),
    ),

    ...handle(passkeysRoutes.confirmSignInWithPasskey, ({ body }, context) =>
      answeringProblems(async () => {
        const signedIn = await services.confirmSignInWithPasskey.execute(
          signedInCaller(context),
          { response: body.response, challenge: webauthnChallengeOf(context, body.response) },
          auditOriginOf(context),
        );
        return { status: 200, body: startSession(context, signedIn) };
      }),
    ),

    ...handle(passkeysRoutes.startOwnPasskeyRegistration, (_input, context) =>
      answeringProblems(async () =>
        creationOptionsAnswer(
          context,
          await services.startPasskeyRegistration.execute(signedInCaller(context)),
        ),
      ),
    ),

    ...handle(passkeysRoutes.addOwnPasskey, ({ body }, context) =>
      answeringProblems(async () => {
        const added = await services.addPasskey.execute(
          signedInCaller(context),
          {
            response: body.response,
            name: body.name,
            challenge: webauthnChallengeOf(context, body.response),
          },
          auditOriginOf(context),
        );
        return {
          status: 201,
          body: {
            secondFactor: secondFactorBody(added.secondFactor),
            recoveryCodes: added.recoveryCodes,
          },
        };
      }),
    ),

    ...handle(passkeysRoutes.renameOwnPasskey, ({ params, body }, context) =>
      answeringProblems(() => {
        const renamed = services.renamePasskey.execute(
          signedInCaller(context),
          params.secondFactorId,
          body.name,
          auditOriginOf(context),
        );
        return { status: 200, body: secondFactorBody(renamed) };
      }),
    ),

    ...handle(passkeysRoutes.startSetupPasskey, ({ body }, context) =>
      answeringProblems(async () => {
        usingSetupLink(context);
        return creationOptionsAnswer(
          context,
          await services.startSetupPasskey.execute(context.familyId, body),
        );
      }),
    ),

    ...handle(passkeysRoutes.startJoinPasskey, ({ body }, context) =>
      answeringProblems(async () => {
        usingSetupLink(context);
        return creationOptionsAnswer(
          context,
          await services.startJoinPasskey.execute(context.familyId, body),
        );
      }),
    ),
  };
}
