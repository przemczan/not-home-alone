import { notificationSettingsRoutes, problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../http/problems.ts";
import type { RequestContext } from "../../http/request-context.ts";
import { handle, type RouteHandlers } from "../../http/routes.ts";
import type { NotificationRecipient, NotificationRecipients } from "../notification-recipients.ts";
import {
  EmailNotOfferedError,
  EqualQuietHoursError,
  NotificationEmailUnavailableError,
  NotificationTypeNotFoundError,
  type NotificationSettings,
} from "./notification-settings.ts";

export interface NotificationSettingsHandlersDependencies {
  readonly settings: NotificationSettings;
  /** The caller as delivery reaches them, with their resolved time zone. */
  readonly recipients: NotificationRecipients;
}

/** The handlers of the caller's own notification settings; not audited, as they are the caller's. */
export function createNotificationSettingsHandlers(
  dependencies: NotificationSettingsHandlersDependencies,
): RouteHandlers {
  const { settings, recipients } = dependencies;
  const callerAsRecipient = (context: RequestContext): NotificationRecipient => {
    if (context.caller === null) throw new Error("A member route ran without a caller");
    const [recipient] = recipients.find([context.caller.memberId]);
    if (recipient === undefined) throw new Error("A signed-in caller isn't a family member");
    return recipient;
  };

  return {
    ...handle(notificationSettingsRoutes.getNotificationSettings, (_input, context) => ({
      status: 200,
      body: settings.forMember(callerAsRecipient(context)),
    })),
    ...handle(
      notificationSettingsRoutes.setNotificationTypeSetting,
      ({ params, body }, context) => {
        const member = callerAsRecipient(context);
        try {
          settings.setType(member, params.type, body);
        } catch (error) {
          throw typeSettingProblem(error);
        }
        return { status: 200, body: settings.forMember(member) };
      },
    ),
    ...handle(notificationSettingsRoutes.setQuietHours, ({ body }, context) => {
      const member = callerAsRecipient(context);
      try {
        settings.setQuietHours(member, body);
      } catch (error) {
        if (!(error instanceof EqualQuietHoursError)) throw error;
        throw new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
      }
      return { status: 200, body: settings.forMember(member) };
    }),
  };
}

/** The problem a refused type setting answers; any other error is rethrown as it is. */
function typeSettingProblem(error: unknown): unknown {
  if (error instanceof NotificationTypeNotFoundError) {
    return new HttpProblem(404, problemTypes.notificationTypeNotFound, { detail: error.message });
  }
  if (error instanceof EmailNotOfferedError) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  if (error instanceof NotificationEmailUnavailableError) {
    return new HttpProblem(409, problemTypes.notificationEmailUnavailable, {
      detail: error.message,
      reasons: [error.reason],
    });
  }
  return error;
}
