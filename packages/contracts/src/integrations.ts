import { z } from "zod";
import { customMemberColourSchema, memberColourSchema, memberIdSchema } from "./accounts.ts";
import { connectionIdSchema } from "./connection-id.ts";
import { moduleKeySchema, permissionSchema } from "./modules.ts";
import { defineRoute, noContent } from "./route.ts";
import { createTaskSchema, taskIdSchema } from "./tasks/routes.ts";

/**
 * What a connection is (docs/integrations/spec.md#connections): an `assistant` acts as its member,
 * an `integration-session`, such as Home Assistant, as itself.
 */
export const connectionKinds = ["assistant", "integration-session"] as const;
export type ConnectionKind = (typeof connectionKinds)[number];

/** The modules an integration session may be given (docs/integrations/home-assistant.md). */
export const integrationSessionModules = ["calendar", "shopping-list", "tasks"] as const;
export type IntegrationSessionModule = (typeof integrationSessionModules)[number];

/** An integration session never has edit on a module. */
export const integrationSessionPermissions = ["view", "none"] as const;
export type IntegrationSessionPermission = (typeof integrationSessionPermissions)[number];

export const CONNECTION_NAME_MAX_LENGTH = 60;

const connectionNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(CONNECTION_NAME_MAX_LENGTH)
  .describe("The connection's name, such as `Home Assistant`, shown on what it adds.");

const connectionModulesSchema = z
  .array(
    z
      .strictObject({ key: moduleKeySchema, permission: permissionSchema })
      .describe("One module and the connection's permission on it."),
  )
  .describe("The modules the connection may be given, with its permission on each.");

const abilityFields = {
  sendNotifications: z.boolean().describe("Whether it may send notifications to members."),
  createTasks: z.boolean().describe("Whether it may create tasks, which also needs view on Tasks."),
  knowWhoIsHome: z
    .boolean()
    .describe("Whether it may know which of the members who chose to share it are home."),
};

const connectionAbilitiesSchema = z
  .strictObject(abilityFields)
  .describe("What the connection may do beyond reading modules.");
export type ConnectionAbilities = z.infer<typeof connectionAbilitiesSchema>;

export const connectionSchema = z
  .strictObject({
    id: connectionIdSchema,
    kind: z.enum(connectionKinds).describe("An assistant or an integration session."),
    name: z.string().describe("The connection's name."),
    madeBy: memberIdSchema.describe("The member who made it."),
    memberId: memberIdSchema
      .nullable()
      .describe("The member an assistant acts as; null for an integration session."),
    createdAt: z.iso.datetime().describe("When it was made."),
    lastUsedAt: z.iso
      .datetime()
      .nullable()
      .describe("When it was last used, to the minute; null when never."),
    modules: connectionModulesSchema,
    abilities: connectionAbilitiesSchema,
  })
  .describe("A connection of the family; never its token.");
export type Connection = z.infer<typeof connectionSchema>;

const modulePermission = z
  .enum(integrationSessionPermissions)
  .optional()
  .describe("The permission on the module; left out, it is view when made and kept on a change.");

const reachFields = {
  modules: z
    .strictObject({
      calendar: modulePermission,
      "shopping-list": modulePermission,
      tasks: modulePermission,
    })
    .optional()
    .describe("The permission on each module it may be given."),
  abilities: z
    .strictObject({
      sendNotifications: abilityFields.sendNotifications.optional(),
      createTasks: abilityFields.createTasks.optional(),
      knowWhoIsHome: abilityFields.knowWhoIsHome.optional(),
    })
    .optional()
    .describe("The abilities to set; left out, each is off when made and kept on a change."),
};

const tokenSchema = z
  .string()
  .describe("The connection's token, sent as `Authorization: Bearer <token>`; shown only once.");

const connectionWithTokenSchema = z
  .strictObject({ connection: connectionSchema, token: tokenSchema })
  .describe("The integration session with its token, which no other answer holds.");
export type ConnectionWithToken = z.infer<typeof connectionWithTokenSchema>;

const paramsSchema = z.strictObject({ connectionId: connectionIdSchema.max(64) });

/** Managing the family's connections (docs/integrations/api.md#routes): an admin's. */
export const connectionsRoutes = {
  listConnections: defineRoute({
    method: "get",
    path: "/api/v1/integrations/connections",
    operationId: "listConnections",
    description:
      "Lists the family's connections, members' assistants included, with what each may reach and when it was last used; ended ones are left out. Admins only.",
    access: "admin",
    responses: {
      200: z
        .strictObject({ connections: z.array(connectionSchema).describe("Oldest made first.") })
        .describe("The connections that haven't ended."),
    },
  }),
  createIntegrationSession: defineRoute({
    method: "post",
    path: "/api/v1/integrations/connections",
    operationId: "createIntegrationSession",
    description:
      "Makes an integration session and answers its token, once. Creating tasks without view on Tasks is `create-tasks-needs-tasks`. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({ name: connectionNameSchema, ...reachFields })
        .describe("The integration session to make."),
    },
    responses: { 201: connectionWithTokenSchema },
  }),
  changeIntegrationSession: defineRoute({
    method: "patch",
    path: "/api/v1/integrations/connections/:connectionId",
    operationId: "changeIntegrationSession",
    description:
      "Changes an integration session's name, permissions or abilities, at once, for its open sockets too. An assistant can't be changed here, only ended. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: {
      params: paramsSchema,
      body: z
        .strictObject({ name: connectionNameSchema.optional(), ...reachFields })
        .describe("What to change; what is left out stays."),
    },
    responses: { 200: connectionSchema },
  }),
  replaceIntegrationSessionToken: defineRoute({
    method: "post",
    path: "/api/v1/integrations/connections/:connectionId/token",
    operationId: "replaceIntegrationSessionToken",
    description:
      "Gives an integration session a new token, answered once; the old one stops working and its open sockets close. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { params: paramsSchema },
    responses: { 200: connectionWithTokenSchema },
  }),
  endConnection: defineRoute({
    method: "delete",
    path: "/api/v1/integrations/connections/:connectionId",
    operationId: "endConnection",
    description:
      "Ends a connection of any kind for good: its tokens stop working at once and its open sockets close. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { params: paramsSchema },
    responses: { 204: noContent("The connection has ended.") },
  }),
} as const;

/** What an integration session reads about itself and the family. */
export const integrationSessionRoutes = {
  getThisConnection: defineRoute({
    method: "get",
    path: "/api/v1/integrations/this-connection",
    operationId: "getThisConnection",
    description:
      "The connection test: the family, the server's version, and what the calling connection may reach.",
    access: "connection",
    responses: {
      200: z
        .strictObject({
          id: connectionIdSchema,
          name: z.string().describe("The connection's name."),
          familyId: z
            .string()
            .describe("The family's id, the same after a restore or a new address."),
          familyName: z.string().nullable().describe("The family's name; null for none."),
          version: z.string().describe("The server's version."),
          modules: connectionModulesSchema,
          abilities: connectionAbilitiesSchema,
        })
        .describe("The calling connection."),
    },
  }),
  listMembersForConnection: defineRoute({
    method: "get",
    path: "/api/v1/integrations/members",
    operationId: "listMembersForConnection",
    description: "Lists the family's members for a connection: only their id, name and colour.",
    access: "connection",
    responses: {
      200: z
        .strictObject({
          members: z
            .array(
              z
                .strictObject({
                  id: memberIdSchema,
                  displayName: z.string().describe("The name the family sees."),
                  colour: memberColourSchema,
                  customColour: customMemberColourSchema
                    .nullable()
                    .describe(
                      "The colour the member picked themselves, shown instead of `colour`.",
                    ),
                })
                .describe("A member of the family."),
            )
            .describe("The members, in the order they joined."),
        })
        .describe("The family's members."),
    },
  }),
} as const;

/** The limits of a notification a connection sends (docs/integrations/home-assistant.md). */
export const CONNECTION_NOTIFICATION_TITLE_MAX_LENGTH = 100;
export const CONNECTION_NOTIFICATION_TEXT_MAX_LENGTH = 500;
const CONNECTION_NOTIFICATION_MAX_MEMBERS = 100;

const repeatableRequestHeaders = z.object({
  "idempotency-key": z
    .string()
    .min(1)
    .max(100)
    .optional()
    .describe(
      "A key the caller makes for the request. A request with a key the connection sent to this route in the last day does nothing and gets the first one's answer.",
    ),
});

const tooManyRequestsHeaders = {
  429: z.object({
    "retry-after": z
      .string()
      .describe("On `rate-limited`: how many seconds until the connection may ask again."),
  }),
};

const connectionNotificationSchema = z
  .strictObject({
    title: z
      .string()
      .trim()
      .min(1)
      .max(CONNECTION_NOTIFICATION_TITLE_MAX_LENGTH)
      .describe("What happened, 1–100 characters once trimmed; shown after the connection's name."),
    text: z
      .string()
      .trim()
      .max(CONNECTION_NOTIFICATION_TEXT_MAX_LENGTH)
      .optional()
      .describe("More about it, at most 500 characters once trimmed; none when left out or empty."),
    memberIds: z
      .array(memberIdSchema)
      .min(1)
      .max(CONNECTION_NOTIFICATION_MAX_MEMBERS)
      .nullable()
      .describe("The members it is for, or null for everyone."),
  })
  .describe("The notification to send.");
export type ConnectionNotification = z.infer<typeof connectionNotificationSchema>;

const connectionTaskSchema = createTaskSchema
  .pick({
    title: true,
    description: true,
    category: true,
    priority: true,
    dueDate: true,
    dueTime: true,
  })
  .extend({
    assigneeId: memberIdSchema
      .nullable()
      .optional()
      .describe("The member the task is given to, or null for anyone, the default."),
  })
  .describe("The new task: always shared, never repeating and with no points.");

/** What an integration session does under its own name, each with an ability an admin gives it. */
export const integrationSessionActionRoutes = {
  sendConnectionNotification: defineRoute({
    method: "post",
    path: "/api/v1/integrations/notifications",
    operationId: "sendConnectionNotification",
    description:
      "Sends members a notification under the connection's name, through each member's own notification settings and quiet hours. Needs \"Send notifications\", else `connection-ability-needed`. A member who isn't in the family is `validation-failed`, and nothing is sent. At most 20 an hour and 100 a day per connection.",
    access: "connection",
    request: { headers: repeatableRequestHeaders, body: connectionNotificationSchema },
    responses: { 204: noContent("The notification is on its way.") },
    problemHeaders: tooManyRequestsHeaders,
  }),
  createConnectionTask: defineRoute({
    method: "post",
    path: "/api/v1/integrations/tasks",
    operationId: "createConnectionTask",
    description:
      'Makes a shared task under the connection\'s name, with no member as its owner. Needs "Create tasks", else `connection-ability-needed`, and view on Tasks. At most 50 a day per connection.',
    access: "connection",
    request: { headers: repeatableRequestHeaders, body: connectionTaskSchema },
    responses: {
      201: z.strictObject({ taskId: taskIdSchema }).describe("The task that was made."),
    },
    problemHeaders: tooManyRequestsHeaders,
  }),
} as const;
