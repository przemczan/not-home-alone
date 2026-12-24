import { problemTypes, webPushRoutes } from "@nothomealone/contracts";
import type { Caller, SessionClient } from "../../http/caller.ts";
import { HttpProblem } from "../../http/problems.ts";
import type { RequestContext } from "../../http/request-context.ts";
import { handle, type RouteHandlers } from "../../http/routes.ts";
import type { HostResolver } from "../../outgoing-requests/public-address.ts";
import { checkPushSubscription, type PushSubscriptionKind } from "./push-endpoint.ts";
import type { PushSubscriptions } from "./push-subscriptions.ts";

export interface WebPushHandlersDependencies {
  readonly subscriptions: PushSubscriptions;
  /** The server's VAPID public key, base64url. */
  readonly vapidPublicKey: string;
  /** Resolves the mobile app's endpoints, whose addresses must be public. */
  readonly resolver: HostResolver;
}

/** The subscription a session makes: a browser's, or the mobile app's; never the body's choice. */
const subscriptionKinds: Readonly<Record<SessionClient, PushSubscriptionKind>> = {
  browser: "browser",
  app: "mobile-app",
};

/** Why a subscription's address is refused, by what made it. */
const serviceNotAllowedDetails: Readonly<Record<PushSubscriptionKind, string>> = {
  browser: "The subscription's address isn't https on a known push service.",
  "mobile-app": "The push address isn't https at a public address.",
};

/** The handlers of push on the caller's device, which is the caller's session. */
export function createWebPushHandlers(dependencies: WebPushHandlersDependencies): RouteHandlers {
  const { subscriptions, vapidPublicKey, resolver } = dependencies;
  return {
    ...handle(webPushRoutes.getWebPush, (_input, context) => {
      const caller = signedInCaller(context);
      const subscription = subscriptions.findForSession(caller.sessionId);
      return {
        status: 200,
        body: {
          vapidPublicKey,
          sharedDevice: caller.sharedDevice,
          subscription: subscription === undefined ? null : { endpoint: subscription.endpoint },
        },
      };
    }),
    ...handle(webPushRoutes.putPushSubscription, async ({ body }, context) => {
      const caller = signedInCaller(context);
      if (caller.sharedDevice) {
        throw new HttpProblem(409, problemTypes.pushNotOnSharedDevice, {
          detail: "Push isn't offered on a shared device, where other people see its lock screen.",
        });
      }
      const kind = subscriptionKinds[caller.sessionClient];
      const check = await checkPushSubscription(body, kind, resolver);
      if (!check.ok) {
        if (check.refusal === "service-not-allowed") {
          throw new HttpProblem(422, problemTypes.pushServiceNotAllowed, {
            detail: serviceNotAllowedDetails[kind],
          });
        }
        throw new HttpProblem(422, problemTypes.validationFailed, {
          detail: "The subscription's keys aren't a P-256 public key and a 16-byte secret.",
        });
      }
      subscriptions.upsertForSession(caller.memberId, caller.sessionId, kind, check.subscription);
      return { status: 204 };
    }),
    ...handle(webPushRoutes.deletePushSubscription, (_input, context) => {
      subscriptions.removeForSession(signedInCaller(context).sessionId);
      return { status: 204 };
    }),
  };
}

/** The caller of a member route; the route's access has checked there is one. */
function signedInCaller(context: RequestContext): Caller {
  if (context.caller === null) throw new Error("A member route ran without a caller");
  return context.caller;
}
