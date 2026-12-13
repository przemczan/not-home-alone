import { notificationsRoutes, problemTypes } from "@nothomealone/contracts";
import type { Clock } from "../clock.ts";
import type { Caller } from "../http/caller.ts";
import { HttpProblem } from "../http/problems.ts";
import type { RequestContext } from "../http/request-context.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { ModuleAccess } from "../live-updates/audience-filter.ts";
import type { NotificationsChangedPublisher } from "./in-app-channel.ts";
import { InvalidNotificationCursorError, type NotificationStore } from "./notification-store.ts";

export interface NotificationHandlersDependencies {
  readonly store: NotificationStore;
  /** Every module's key, which the caller's list shows while the module is on and not none. */
  readonly moduleKeys: () => readonly string[];
  readonly moduleAccess: ModuleAccess;
  readonly publishChanged: NotificationsChangedPublisher;
  readonly clock: Clock;
}

/** The handlers of the caller's in-app notifications, each on their own rows only. */
export function createNotificationHandlers(
  dependencies: NotificationHandlersDependencies,
): RouteHandlers {
  const { store, moduleAccess, publishChanged, clock } = dependencies;
  // Read on every request, so a module switched back on, or a permission raised from none, shows
  // its notifications again (docs/modules/decisions/0003-switching-at-run-time.md, 0009).
  const shownModuleKeys = (caller: Caller): readonly string[] =>
    dependencies
      .moduleKeys()
      .filter(
        (moduleKey) =>
          moduleAccess.isOn(moduleKey) && moduleAccess.permissionFor(caller, moduleKey) !== "none",
      );

  return {
    ...handle(notificationsRoutes.listNotifications, ({ query }, context) => {
      const caller = signedInCaller(context);
      try {
        return {
          status: 200,
          body: store.page(caller.memberId, shownModuleKeys(caller), query.cursor),
        };
      } catch (error) {
        if (!(error instanceof InvalidNotificationCursorError)) throw error;
        throw new HttpProblem(400, problemTypes.badRequest, { detail: error.message });
      }
    }),
    ...handle(notificationsRoutes.countUnreadNotifications, (_input, context) => {
      const caller = signedInCaller(context);
      return {
        status: 200,
        body: { count: store.unreadCount(caller.memberId, shownModuleKeys(caller)) },
      };
    }),
    ...handle(notificationsRoutes.markNotificationRead, ({ params }, context) => {
      const caller = signedInCaller(context);
      if (!store.markRead(caller.memberId, params.notificationId, clock.now())) {
        throw new HttpProblem(404, problemTypes.notFound, {
          detail: "You have no notification of this id.",
        });
      }
      publishChanged([caller.memberId]);
      return { status: 204 };
    }),
    ...handle(notificationsRoutes.markAllNotificationsRead, ({ body }, context) => {
      const caller = signedInCaller(context);
      const marked = store.markAllRead(
        caller.memberId,
        shownModuleKeys(caller),
        new Date(body.until),
        clock.now(),
      );
      if (marked > 0) {
        publishChanged([caller.memberId]);
      }
      return { status: 204 };
    }),
  };
}

/** The caller of a member route; the route's access has checked there is one. */
function signedInCaller(context: RequestContext): Caller {
  if (context.caller === null) throw new Error("A member route ran without a caller");
  return context.caller;
}
