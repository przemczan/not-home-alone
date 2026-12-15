import { appSignInRoutes } from "@nothomealone/contracts";
import { auditOriginOf } from "../../../../platform/http/request-context.ts";
import { handle, type RouteHandlers } from "../../../../platform/http/routes.ts";
import type { ExchangeAppSignInCode, IssueAppSignInCode } from "../../application/app-sign-in.ts";
import { signedInCaller, type SessionAnswer } from "./bodies.ts";
import { answeringProblems } from "./problems.ts";

/** The native app's sign-in (docs/accounts-and-access/decisions/0016-mobile-app-sign-in.md). */
export interface AppSignInServices {
  readonly issueAppSignInCode: IssueAppSignInCode;
  readonly exchangeAppSignInCode: ExchangeAppSignInCode;
}

/**
 * The app sign-in routes: the browser asks for the code once the member confirmed, and the app
 * swaps it for a bearer token. The swap sets no cookie: the token is the app's alone.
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
        if (signedIn.token === null) throw new Error("A new app session started without a token");
        return {
          status: 200,
          body: { token: signedIn.token, session: sessionAnswer(signedIn.member, signedIn) },
        };
      }),
    ),
  };
}
