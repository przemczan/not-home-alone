import { z } from "zod";
import {
  issuedSetupLinkSchema,
  memberIdSchema,
  memberSchema,
  passwordSchema,
  signedInSessionSchema,
} from "./accounts.ts";
import { defineRoute, noContent } from "./route.ts";

const memberParamsSchema = z.strictObject({ memberId: memberIdSchema });

/**
 * Managing another member (docs/accounts-and-access/spec.md#what-a-parent-manages-for-a-child): a
 * Parent manages a Child, an admin anyone else. The server checks each call by the caller's role and
 * relation to the member; one the caller may not manage is `forbidden`.
 */
export const memberManagementRoutes = {
  issueMemberSetupLink: defineRoute({
    method: "post",
    path: "/api/v1/members/:memberId/setup-link",
    operationId: "issueMemberSetupLink",
    description:
      "Makes a new one-time set-up link for the member, lasting 24 hours, and invalidates their older unused ones. Their password keeps working until the link is used.",
    access: "parent",
    recentSignIn: true,
    request: { params: memberParamsSchema },
    responses: { 201: issuedSetupLinkSchema },
  }),
  setOneTimePassword: defineRoute({
    method: "post",
    path: "/api/v1/members/:memberId/one-time-password",
    operationId: "setOneTimePassword",
    description:
      "Sets a one-time password for the member, under the password rules, to hand over in person. Ends every session of theirs; after signing in with it they must set a new one before anything else.",
    access: "parent",
    recentSignIn: true,
    request: {
      params: memberParamsSchema,
      body: z.strictObject({ password: passwordSchema }).describe("The one-time password."),
    },
    responses: { 204: noContent("The one-time password is set.") },
  }),
  setMemberAdmin: defineRoute({
    method: "put",
    path: "/api/v1/members/:memberId/admin",
    operationId: "setMemberAdmin",
    description:
      "Marks or unmarks a Parent as admin. Unmarking the last admin is `last-admin`. Admins only.",
    access: "admin",
    recentSignIn: true,
    request: {
      params: memberParamsSchema,
      body: z
        .strictObject({ isAdmin: z.boolean().describe("Whether the Parent is to be an admin.") })
        .describe("The admin mark."),
    },
    responses: { 200: memberSchema },
  }),
  setMemberDisabled: defineRoute({
    method: "put",
    path: "/api/v1/members/:memberId/disabled",
    operationId: "setMemberDisabled",
    description:
      "Disables or enables the member. Disabling ends every session of theirs at once, and their sign-in fails like an unknown username's; disabling the last admin is `last-admin`.",
    access: "parent",
    recentSignIn: true,
    request: {
      params: memberParamsSchema,
      body: z
        .strictObject({
          disabled: z.boolean().describe("Whether the member is to be disabled."),
        })
        .describe("The member's access."),
    },
    responses: { 200: memberSchema },
  }),
  endMemberSessions: defineRoute({
    method: "delete",
    path: "/api/v1/members/:memberId/sessions",
    operationId: "endMemberSessions",
    description: "Ends every session of the member; each of their devices is signed out.",
    access: "parent",
    recentSignIn: true,
    request: { params: memberParamsSchema },
    responses: {
      200: z
        .strictObject({
          count: z.number().int().nonnegative().describe("How many sessions ended."),
        })
        .describe("The sessions ended."),
    },
  }),
  removeMember: defineRoute({
    method: "delete",
    path: "/api/v1/members/:memberId",
    operationId: "removeMember",
    description:
      "Removes the member from the family: a Parent removes a Child, an admin anyone else, never themselves. Their private items and files are deleted; shared items and history stay under their display name, marked removed. Their sessions, sign-in methods, set-up links and open invitations end, and their username is free again. Removing the last admin is `last-admin`; a member removed already is `member-not-found`.",
    access: "parent",
    recentSignIn: true,
    request: { params: memberParamsSchema },
    responses: { 204: noContent("The member is removed.") },
  }),
  deleteOwnAccount: defineRoute({
    method: "delete",
    path: "/api/v1/account",
    operationId: "deleteOwnAccount",
    description:
      "Deletes the caller's own account, as removing a member does, and clears the session cookie. Only a Parent may; a Child is `forbidden`, and the last admin is `last-admin`.",
    access: "member",
    recentSignIn: true,
    responses: { 204: noContent("The account is deleted and the caller signed out.") },
  }),
  replaceOneTimePassword: defineRoute({
    method: "post",
    path: "/api/v1/account/one-time-password/replace",
    operationId: "replaceOneTimePassword",
    description:
      "Replaces the one-time password the caller signed in with by a new one of their own, under the password rules and different from it. Answers only while the caller must do so.",
    access: "member",
    whilePasswordChangeRequired: true,
    request: {
      body: z.strictObject({ password: passwordSchema }).describe("The member's new password."),
    },
    responses: { 200: signedInSessionSchema },
  }),
} as const;
