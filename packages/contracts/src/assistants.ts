import { z } from "zod";
import { appSignInCodeChallengeMethodSchema, appSignInCodeChallengeSchema } from "./app-sign-in.ts";
import { defineRoute, noContent } from "./route.ts";

/**
 * Assistants (docs/integrations/assistants.md): an app such as Claude that acts as the member who
 * connected it, in the modules they ticked. It signs in with OAuth on routes outside the API, and
 * its tokens open the MCP server alone, never these routes.
 */

/** Every module an assistant can have actions in; an admin picks which are offered. */
export const assistantModules = [
  "calendar",
  "tasks",
  "shopping-list",
  "notes",
  "chat",
  "documents",
  "location",
] as const;
export type AssistantModule = (typeof assistantModules)[number];

const assistantModuleSchema = z
  .enum(assistantModules)
  .describe("The key of a module an assistant can use.");

const outsideCalendarsSchema = z
  .boolean()
  .describe("Whether it also reads outside calendars, which strangers can write in.");

const assistantSettingsSchema = z
  .strictObject({
    allowed: z.boolean().describe("Whether members may connect an assistant."),
    modules: z.array(assistantModuleSchema).describe("The modules an assistant may be offered."),
  })
  .describe("Whether members may connect an assistant, and what it may be offered.");
export type AssistantSettings = z.infer<typeof assistantSettingsSchema>;

/** An admin's settings of members' assistants (docs/integrations/spec.md#settings--integrations). */
export const assistantSettingsRoutes = {
  getAssistantSettings: defineRoute({
    method: "get",
    path: "/api/v1/integrations/assistant-settings",
    operationId: "getAssistantSettings",
    description: "Whether members may connect an assistant, and the modules offered. Admins only.",
    access: "admin",
    responses: { 200: assistantSettingsSchema },
  }),
  changeAssistantSettings: defineRoute({
    method: "put",
    path: "/api/v1/integrations/assistant-settings",
    operationId: "changeAssistantSettings",
    description:
      "Changes whether members may connect an assistant and the modules offered. No longer allowing them ends every assistant at once; a module no longer offered stops working in every assistant. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: assistantSettingsSchema },
    responses: { 200: assistantSettingsSchema },
  }),
} as const;

const assistantIdSchema = z.string().max(64).describe("The assistant's connection id.");

const assistantSchema = z
  .strictObject({
    id: assistantIdSchema,
    name: z.string().describe("The name the app gave itself, which nobody checked."),
    createdAt: z.iso.datetime().describe("When it was connected."),
    lastUsedAt: z.iso
      .datetime()
      .nullable()
      .describe("When it was last used, to the minute; null when never."),
    modules: z.array(assistantModuleSchema).describe("The modules the member ticked."),
    outsideCalendars: outsideCalendarsSchema,
  })
  .describe("An assistant of the calling member; never its tokens.");
export type Assistant = z.infer<typeof assistantSchema>;

const assistantReachFields = {
  modules: z
    .array(assistantModuleSchema)
    .min(1)
    .describe("The modules it may use: at least one, from those on offer to the member."),
  outsideCalendars: outsideCalendarsSchema.describe(
    "Whether it also reads outside calendars; counts only with Calendar ticked.",
  ),
};

const assistantParamsSchema = z.strictObject({ connectionId: assistantIdSchema });

/** A member's own assistants. */
export const ownAssistantsRoutes = {
  listOwnAssistants: defineRoute({
    method: "get",
    path: "/api/v1/account/assistants",
    operationId: "listOwnAssistants",
    description:
      "Lists the calling member's assistants, with what it takes to connect another: the address to give it and the modules on offer.",
    access: "member",
    responses: {
      200: z
        .strictObject({
          assistants: z.array(assistantSchema).describe("Oldest connected first."),
          allowed: z
            .boolean()
            .describe("Whether the member may connect one: a Parent, once an admin allows it."),
          offeredModules: z
            .array(assistantModuleSchema)
            .describe("The modules the member may tick; none while they may not connect one."),
          address: z.url().describe("The MCP server's address, which the member gives an app."),
        })
        .describe("The member's assistants."),
    },
  }),
  changeOwnAssistant: defineRoute({
    method: "patch",
    path: "/api/v1/account/assistants/:connectionId",
    operationId: "changeOwnAssistant",
    description:
      "Changes the modules one of the calling member's assistants may use, at once. A module not on offer to the member is `assistant-module-not-offered`, unless it is ticked already. With a recent sign-in.",
    access: "parent",
    recentSignIn: true,
    request: {
      params: assistantParamsSchema,
      body: z.strictObject(assistantReachFields).describe("What it may use from now on."),
    },
    responses: { 200: assistantSchema },
  }),
  endOwnAssistant: defineRoute({
    method: "delete",
    path: "/api/v1/account/assistants/:connectionId",
    operationId: "endOwnAssistant",
    description:
      "Ends one of the calling member's assistants for good: its tokens stop working at once.",
    access: "member",
    request: { params: assistantParamsSchema },
    responses: { 204: noContent("The assistant has ended.") },
  }),
} as const;

/** Why a member can't connect an assistant now. */
export const assistantSignInRefusals = ["not-allowed", "child", "no-modules"] as const;
export type AssistantSignInRefusal = (typeof assistantSignInRefusals)[number];

const signInRequestFields = {
  clientId: z
    .string()
    .min(1)
    .max(2048)
    .describe("The app's `client_id`: as registered, or its metadata document's address."),
  redirectUri: z
    .string()
    .min(1)
    .max(2048)
    .describe("The app's `redirect_uri`; one of those the app registered."),
  state: z
    .string()
    .max(2048)
    .optional()
    .describe("The app's own `state`, sent back unchanged; left out when it gave none."),
  resource: z
    .string()
    .max(2048)
    .optional()
    .describe("The app's `resource`: the MCP server's address; left out when it gave none."),
};

/**
 * What the Connect an assistant page asks (docs/integrations/api.md#assistant-sign-in): the page
 * passes on the query the app opened it with.
 */
export const assistantSignInRoutes = {
  readAssistantSignIn: defineRoute({
    method: "get",
    path: "/api/v1/assistant-sign-in",
    operationId: "readAssistantSignIn",
    description:
      "Checks an app's request to connect as the calling member's assistant, and answers what the page shows before the member allows it. An unknown app, an unregistered way back or another resource is `assistant-sign-in-invalid`: the page must not send the member back then.",
    access: "member",
    request: {
      query: z.strictObject(signInRequestFields).describe("The app's request."),
    },
    responses: {
      200: z
        .strictObject({
          appName: z.string().describe("The name the app gave itself, which nobody checked."),
          returnHost: z.string().describe("The host the member is sent back to."),
          onThisComputer: z
            .boolean()
            .describe("Whether the way back is an app on the member's own computer."),
          refusal: z
            .enum(assistantSignInRefusals)
            .nullable()
            .describe(
              "Why the member can't connect it: assistants aren't allowed, they are a Child, or no module is on offer to them; null when they can.",
            ),
          modules: z
            .array(assistantModuleSchema)
            .describe("The modules the member may tick; none with a refusal."),
          cancelTo: z.url().describe("Where to send the browser when the member doesn't allow it."),
        })
        .describe("The app's request, checked."),
    },
  }),
  allowAssistantSignIn: defineRoute({
    method: "post",
    path: "/api/v1/assistant-sign-in",
    operationId: "allowAssistantSignIn",
    description:
      "Allows the app to act as the calling member in the modules ticked, and answers where to send the browser with a one-time code, which the app swaps within 60 seconds. Parents only, with a recent sign-in.",
    access: "parent",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({
          ...signInRequestFields,
          codeChallenge: appSignInCodeChallengeSchema,
          codeChallengeMethod: appSignInCodeChallengeMethodSchema,
          ...assistantReachFields,
        })
        .describe("The app's request, and what the member allows."),
    },
    responses: {
      200: z
        .strictObject({
          redirectTo: z.url().describe("The app's way back, with `code`, `state` and `iss`."),
        })
        .describe("Where the browser goes to hand the code to the app."),
    },
  }),
} as const;
