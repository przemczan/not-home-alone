import {
  signInMethodsRoutes,
  type SecondFactor as SecondFactorBody,
  type SignInMethods,
  type TotpEnrolment,
} from "@nothomealone/contracts";
import { auditOriginOf } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { ChangePassword, RemovePassword } from "../../application/own-password.ts";
import type {
  AddTotp,
  ListSignInMethods,
  SignInMethodEntry,
  RegenerateRecoveryCodes,
  RemoveSecondFactor,
  StartTotpEnrolment,
} from "../../application/own-second-factors.ts";
import type { StartedTotpEnrolment } from "../../application/totp-enrolment.ts";
import type { SecondFactor } from "../../domain/sign-in-methods.ts";
import { signedInCaller, ssoLinkBody } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";

/** The caller's own ways of signing in and second factors (0001, 0003). */
export interface SignInMethodsServices {
  readonly listSignInMethods: ListSignInMethods;
  readonly startTotpEnrolment: StartTotpEnrolment;
  readonly addTotp: AddTotp;
  readonly removeSecondFactor: RemoveSecondFactor;
  readonly regenerateRecoveryCodes: RegenerateRecoveryCodes;
  readonly changePassword: ChangePassword;
  readonly removePassword: RemovePassword;
}

/** The Account › Sign-in methods routes. */
export function createSignInMethodsHandlers(services: SignInMethodsServices): RouteHandlers {
  return {
    ...handle(signInMethodsRoutes.getOwnSignInMethods, (_input, context) =>
      answeringProblems(() => {
        const overview = services.listSignInMethods.execute(signedInCaller(context));
        return {
          status: 200,
          body: {
            methods: overview.methods.map(signInMethodBody),
            secondFactors: overview.secondFactors.map(secondFactorBody),
            recoveryCodesLeft: overview.recoveryCodesLeft,
            secondFactorRequired: overview.secondFactorRequired,
            secondStepRequired: overview.secondStepRequired,
          },
        };
      }),
    ),

    ...handle(signInMethodsRoutes.startOwnTotpEnrolment, (_input, context) =>
      answeringProblems(async () => {
        const enrolment = await services.startTotpEnrolment.execute(signedInCaller(context));
        return { status: 200, body: enrolmentBody(enrolment) };
      }),
    ),

    ...handle(signInMethodsRoutes.addOwnTotp, ({ body }, context) =>
      answeringProblems(() => {
        const added = services.addTotp.execute(
          signedInCaller(context),
          body,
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

    ...handle(signInMethodsRoutes.removeOwnSecondFactor, ({ params }, context) =>
      answeringProblems(() => {
        services.removeSecondFactor.execute(
          signedInCaller(context),
          params.secondFactorId,
          auditOriginOf(context),
        );
        return { status: 204 };
      }),
    ),

    ...handle(signInMethodsRoutes.regenerateOwnRecoveryCodes, (_input, context) =>
      answeringProblems(() => {
        const recoveryCodes = services.regenerateRecoveryCodes.execute(
          signedInCaller(context),
          auditOriginOf(context),
        );
        return { status: 200, body: { recoveryCodes } };
      }),
    ),

    ...handle(signInMethodsRoutes.changeOwnPassword, ({ body }, context) =>
      answeringProblems(async () => {
        const signedIn = await services.changePassword.execute(
          signedInCaller(context),
          body.password,
          auditOriginOf(context),
        );
        // An app session keeps its bearer token; a browser's gets a new cookie.
        if (signedIn.token !== null) {
          context.sessionCookie.set(signedIn.token, signedIn.cookieMaxAgeSeconds);
        }
        return { status: 204 };
      }),
    ),

    ...handle(signInMethodsRoutes.removeOwnPassword, (_input, context) =>
      answeringProblems(() => {
        services.removePassword.execute(signedInCaller(context), auditOriginOf(context));
        return { status: 204 };
      }),
    ),
  };
}

/** A new authenticator app's secret, as the account and set-up routes answer it. */
export function enrolmentBody(enrolment: StartedTotpEnrolment): TotpEnrolment {
  return {
    enrolmentToken: enrolment.enrolmentToken,
    qrCode: enrolment.qrCode,
    setupKey: enrolment.setupKey,
    otpauthUri: enrolment.otpauthUri,
    expiresAt: enrolment.expiresAt.toISOString(),
  };
}

function signInMethodBody(method: SignInMethodEntry): SignInMethods["methods"][number] {
  if (method.kind === "sso") return { kind: "sso", link: ssoLinkBody(method.link) };
  if (method.kind === "passkey") {
    return { kind: "passkey", passkey: secondFactorBody(method.passkey) };
  }
  return { kind: "password" };
}

export function secondFactorBody(secondFactor: SecondFactor): SecondFactorBody {
  return {
    id: secondFactor.id,
    kind: secondFactor.kind,
    name: secondFactor.name,
    createdAt: secondFactor.createdAt.toISOString(),
    lastUsedAt: secondFactor.lastUsedAt?.toISOString() ?? null,
  };
}
