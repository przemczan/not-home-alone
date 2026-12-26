import {
  integrationSessionActionRoutes,
  problemTypes,
  TASKS_MODULE_KEY,
  type ConnectionNotification,
} from "@nothomealone/contracts";
import type { Clock } from "../clock.ts";
import type { Database } from "../database/open.ts";
import type { ConnectionCaller } from "../http/caller.ts";
import { HttpProblem } from "../http/problems.ts";
import { RateLimiter, type RateLimitRule } from "../http/rate-limit.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { NotificationDelivery } from "../notifications/notification-delivery.ts";
import {
  CONNECTION_MESSAGE,
  CONNECTION_MESSAGE_BODY_KEY,
} from "../notifications/platform-notification-types.ts";
import { connectionWithAbility } from "./connection-ability.ts";
import type { HandledRequests, RepeatableRequest } from "./handled-requests.ts";
import type { MadeThroughRecord } from "./made-through.ts";
import type {
  ConnectionTask,
  ModuleConnectionTasks,
  ModuleMembers,
  ModuleSwitchStates,
  NamedConnection,
} from "./module-definition.ts";
import { moduleSwitchedOff, permissionTooLow } from "./module-guard.ts";

const HOUR_MS = 60 * 60 * 1000;

/**
 * How much one connection may do, so a broken automation can't flood the family
 * (docs/integrations/home-assistant.md). Counted in memory, so a restart starts them again.
 */
const NOTIFICATION_LIMITS: readonly RateLimitRule[] = [
  { limit: 20, windowMs: HOUR_MS },
  { limit: 100, windowMs: 24 * HOUR_MS },
];
const TASK_LIMITS: readonly RateLimitRule[] = [{ limit: 50, windowMs: 24 * HOUR_MS }];

export interface ConnectionActionHandlersDependencies {
  readonly database: Pick<Database, "sqlite">;
  readonly clock: Clock;
  readonly delivery: Pick<NotificationDelivery, "deliver">;
  readonly members: Pick<ModuleMembers, "list">;
  readonly switches: ModuleSwitchStates;
  /** The connection by its id, for the name it has now. */
  readonly connectionNamed: (connectionId: string) => NamedConnection | undefined;
  readonly madeThrough: MadeThroughRecord;
  readonly handledRequests: HandledRequests;
  /** The tasks module's; undefined on an instance without it. */
  readonly connectionTasks: ModuleConnectionTasks | undefined;
}

/**
 * What an integration session does under its own name: notifications and tasks. A repeat gets the
 * first request's answer before the limit is asked, so sending again after a lost answer is never
 * refused; a refused request counts towards no limit.
 */
export function createConnectionActionHandlers(
  dependencies: ConnectionActionHandlersDependencies,
): RouteHandlers {
  const { database, clock, delivery, handledRequests, madeThrough } = dependencies;
  const notificationLimiter = new RateLimiter(NOTIFICATION_LIMITS, clock);
  const taskLimiter = new RateLimiter(TASK_LIMITS, clock);
  const { sendConnectionNotification, createConnectionTask } = integrationSessionActionRoutes;

  const named = ({ connectionId }: ConnectionCaller): NamedConnection => {
    const connection = dependencies.connectionNamed(connectionId);
    if (connection === undefined) throw new Error("The calling connection has no name");
    return { id: connection.id, name: connection.name };
  };

  return {
    ...handle(sendConnectionNotification, async ({ headers, body }, context) => {
      const caller = connectionWithAbility(
        context,
        "sendNotifications",
        "An admin hasn't let this connection send notifications.",
      );
      const request = repeatable(caller, sendConnectionNotification.operationId, headers);
      if (request !== undefined && handledRequests.find(request) !== undefined) {
        return { status: 204 };
      }
      notificationLimiter.assertAllowed(
        caller.connectionId,
        "This connection sent too many notifications. Try again later.",
      );
      const memberIds = recipientIds(body.memberIds, dependencies.members);
      const { name: connectionName } = named(caller);

      // Kept before it is sent: a repeat after a crash in between is better lost than sent twice.
      if (request !== undefined) handledRequests.record(request, null);
      notificationLimiter.record(caller.connectionId);
      const { title, text = "" } = body;
      await delivery.deliver({
        type: CONNECTION_MESSAGE,
        recipients: { kind: "members", memberIds },
        params: { connectionName, title, text },
        ...(text === "" ? {} : { bodyKey: CONNECTION_MESSAGE_BODY_KEY }),
      });
      return { status: 204 };
    }),
    ...handle(createConnectionTask, async ({ headers, body }, context) => {
      const caller = connectionWithAbility(
        context,
        "createTasks",
        "An admin hasn't let this connection create tasks.",
      );
      const tasks = tasksOpenTo(caller, dependencies);
      const request = repeatable(caller, createConnectionTask.operationId, headers);
      const handledTaskId = request && handledRequests.find(request)?.result;
      if (typeof handledTaskId === "string") {
        return { status: 201, body: { taskId: handledTaskId } };
      }
      taskLimiter.assertAllowed(
        caller.connectionId,
        "This connection created too many tasks. Try again later.",
      );

      const task: ConnectionTask = {
        familyId: caller.familyId,
        connection: named(caller),
        details: body,
      };
      const added = madeThrough.during(caller.connectionId, () =>
        database.sqlite
          .transaction(() => {
            const adding = tasks.add(task);
            if (request !== undefined) handledRequests.record(request, adding.taskId);
            return adding;
          })
          .immediate(),
      );
      taskLimiter.record(caller.connectionId);
      await added.afterCommit();
      return { status: 201, body: { taskId: added.taskId } };
    }),
  };
}

function repeatable(
  { connectionId }: ConnectionCaller,
  operationId: string,
  headers: { readonly "idempotency-key"?: string | undefined },
): RepeatableRequest | undefined {
  const key = headers["idempotency-key"];
  return key === undefined ? undefined : { connectionId, operationId, key };
}

/** The members to send to; one who isn't in the family refuses the whole request. */
function recipientIds(
  requested: ConnectionNotification["memberIds"],
  members: Pick<ModuleMembers, "list">,
): readonly string[] {
  const family = members.list().map((member) => member.memberId);
  if (requested === null) return family;
  const unknown = requested.filter((memberId) => !family.includes(memberId));
  if (unknown.length > 0) {
    throw new HttpProblem(422, problemTypes.validationFailed, {
      reasons: unknown.map((memberId) => `memberIds: ${memberId} isn't a member of the family`),
    });
  }
  return [...new Set(requested)];
}

/** The module's own checks, which its guard makes only for the module's own routes. */
function tasksOpenTo(
  caller: ConnectionCaller,
  { connectionTasks, switches }: ConnectionActionHandlersDependencies,
): ModuleConnectionTasks {
  if (connectionTasks === undefined || !switches.isOn(TASKS_MODULE_KEY)) {
    throw moduleSwitchedOff(TASKS_MODULE_KEY);
  }
  const permission = caller.permissionFor(TASKS_MODULE_KEY);
  if (permission === "none") throw permissionTooLow(TASKS_MODULE_KEY, "view", permission);
  return connectionTasks;
}
