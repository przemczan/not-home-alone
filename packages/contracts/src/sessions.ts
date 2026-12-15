import { z } from "zod";
import { defineRoute, noContent } from "./route.ts";

/** The cookie a browser's session is carried in. */
export const SESSION_COOKIE_NAME = "__Host-nha_session";

const sessionIdSchema = z.uuid().describe("The session's id.");

/**
 * What a session signs in: a browser, by its cookie, or the native app, by its bearer token
 * (docs/architecture/decisions/0007-mobile-app-authentication.md).
 */
export const sessionClients = ["browser", "app"] as const;
export type SessionClient = (typeof sessionClients)[number];

export const accountSessionSchema = z
  .strictObject({
    id: sessionIdSchema,
    current: z.boolean().describe("Whether this is the session the request came with."),
    client: z
      .enum(sessionClients)
      .describe("A browser's session, by cookie, or the native app's, by bearer token."),
    sharedDevice: z
      .boolean()
      .describe("Whether the member said, at sign-in, that the device is shared."),
    userAgent: z
      .string()
      .nullable()
      .describe("The browser's user agent at sign-in, at most 512 characters, when it sent one."),
    ip: z.string().nullable().describe("The client's address at sign-in."),
    signedInAt: z.iso.datetime().describe("When the member signed in."),
    lastUsedAt: z.iso.datetime().describe("When the session was last used, to the minute."),
    endsAt: z.iso
      .datetime()
      .describe(
        "When the session ends if it isn't used again: the earlier of its unused and its at-most limits.",
      ),
  })
  .describe("A device the member is signed in on.");

export type AccountSession = z.infer<typeof accountSessionSchema>;

/** The caller's own sessions (docs/accounts-and-access/spec.md#sessions). */
export const sessionsRoutes = {
  listOwnSessions: defineRoute({
    method: "get",
    path: "/api/v1/account/sessions",
    operationId: "listOwnSessions",
    description:
      "Lists every session of the caller that hasn't ended, last used first, marking the current one.",
    access: "member",
    responses: {
      200: z
        .strictObject({
          sessions: z.array(accountSessionSchema).describe("The sessions, last used first."),
        })
        .describe("The devices the caller is signed in on."),
    },
  }),
  endOwnSession: defineRoute({
    method: "delete",
    path: "/api/v1/account/sessions/:sessionId",
    operationId: "endOwnSession",
    description:
      "Ends one of the caller's sessions; that device's next request is signed out. Ending the current session clears the session cookie. A session that isn't the caller's is `not-found`.",
    access: "member",
    request: { params: z.strictObject({ sessionId: sessionIdSchema }) },
    responses: { 204: noContent("The session ended.") },
  }),
  endAllOwnSessions: defineRoute({
    method: "delete",
    path: "/api/v1/account/sessions",
    operationId: "endAllOwnSessions",
    description:
      "Ends every session of the caller, the current one included, and clears the session cookie.",
    access: "member",
    responses: { 204: noContent("Every session ended.") },
  }),
} as const;
