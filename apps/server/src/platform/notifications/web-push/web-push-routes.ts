import { problemTypes, webPushRoutes } from "@nothomealone/contracts";
import type { Caller } from "../../http/caller.ts";
import { HttpProblem } from "../../http/problems.ts";
import type { RequestContext } from "../../http/request-context.ts";
import { handle, type RouteHandlers } from "../../http/routes.ts";
import { checkPushSubscription } from "./push-endpoint.ts";
import type { PushSubscriptions } from "./push-subscriptions.ts";

export interface WebPushHandlersDependencies {
  readonly subscriptions: PushSubscriptions;
  /** The server's VAPID public key, base64url. */
  readonly vapidPublicKey: string;
}

/** The handlers of push on the caller's device, which is the caller's session. */
export function createWebPushHandlers(dependencies: WebPushHandlersDependencies): RouteHandlers {
  const { subscriptions, vapidPublicKey } = dependencies;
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
    ...handle(webPushRoutes.putPushSubscription, ({ body }, context) => {
      const caller = signedInCaller(context);
      if (caller.sharedDevice) {
        throw new HttpProblem(409, problemTypes.pushNotOnSharedDevice, {
          detail: "Push isn't offered on a shared device, where other people see its lock screen.",
        });
      }
      const check = checkPushSubscription(body);
      if (!check.ok) {
        if (check.refusal === "service-not-allowed") {
          throw new HttpProblem(422, problemTypes.pushServiceNotAllowed, {
            detail: "The subscription's address isn't https on a known push service.",
          });
        }
        throw new HttpProblem(422, problemTypes.validationFailed, {
          detail: "The subscription's keys aren't a P-256 public key and a 16-byte secret.",
        });
      }
      subscriptions.upsertForSession(caller.memberId, caller.sessionId, check.subscription);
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
