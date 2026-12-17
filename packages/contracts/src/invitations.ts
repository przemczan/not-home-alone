import { z } from "zod";
import {
  displayNameSchema,
  memberIdSchema,
  newPasskeySchema,
  passwordSchema,
  roleSchema,
  signedInSessionSchema,
  usernameSchema,
} from "./accounts.ts";
import { emailAddressSchema, emailSendingFailures } from "./email-settings.ts";
import { familyNameValueSchema } from "./family-settings.ts";
import { languageSchema } from "./platform.ts";
import { defineRoute, noContent } from "./route.ts";

/** docs/accounts-and-access/decisions/0004-joining.md: how long an invitation lasts, in days. */
export const invitationLifetimesInDays = [1, 7, 30] as const;
export type InvitationLifetimeInDays = (typeof invitationLifetimesInDays)[number];
export const DEFAULT_INVITATION_LIFETIME_IN_DAYS = 7 satisfies InvitationLifetimeInDays;

const invitationIdSchema = z.uuid().describe("The invitation's id.");

/** An invitation's token, from the link's fragment. */
export const invitationTokenSchema = z
  .string()
  .min(1)
  .max(128)
  .describe("The token of the invitation.");

export const invitationSchema = z
  .strictObject({
    id: invitationIdSchema,
    role: roleSchema.describe("The role the invitee joins with; never as an admin."),
    createdBy: memberIdSchema
      .nullable()
      .describe("The admin who made the invitation; null once they are no longer a member."),
    createdAt: z.iso.datetime().describe("When the invitation was made."),
    expiresAt: z.iso.datetime().describe("When the invitation stops working, if not used before."),
    email: emailAddressSchema
      .nullable()
      .describe("The address the invitation is sent to when a mail server is set; null for none."),
    language: languageSchema
      .nullable()
      .describe(
        "The language its email is written in; null means the instance's default language.",
      ),
    emailedAt: z.iso
      .datetime()
      .nullable()
      .describe("When its email was last sent; null when it never was."),
  })
  .describe("An open invitation: unused, unrevoked and unexpired. Its link is shown only once.");

export type Invitation = z.infer<typeof invitationSchema>;

function emailStatus<Status extends string>(status: Status) {
  return z.literal(status).describe("How sending the invitation's email went.");
}

/**
 * How sending an invitation's email went (docs/accounts-and-access/decisions/0004-joining.md): it
 * has no email, it was sent, no mail server is set, or the mail server didn't take it.
 */
export const invitationEmailSchema = z
  .discriminatedUnion("status", [
    z.strictObject({ status: emailStatus("none") }).describe("The invitation has no email."),
    z.strictObject({ status: emailStatus("sent") }).describe("The email was sent."),
    z
      .strictObject({ status: emailStatus("not-set") })
      .describe("No mail server is set, so nothing was sent: the link is to copy."),
    z
      .strictObject({
        status: emailStatus("failed"),
        reason: z.enum(emailSendingFailures).describe("Why the mail server didn't take the email."),
      })
      .describe("The email wasn't sent; the invitation still works by its link."),
  ])
  .describe("How sending the invitation's email went.");

export type InvitationEmail = z.infer<typeof invitationEmailSchema>;

export const createdInvitationSchema = z
  .strictObject({
    invitation: invitationSchema,
    url: z
      .url()
      .describe("The invitation's single-use link, to copy and hand over; never shown again."),
    email: invitationEmailSchema,
  })
  .describe("The invitation made, its link, and how sending its email went.");

export type CreatedInvitation = z.infer<typeof createdInvitationSchema>;

/** Invitations to join the family by a link (docs/accounts-and-access/spec.md#joining). */
export const invitationsRoutes = {
  createInvitation: defineRoute({
    method: "post",
    path: "/api/v1/invitations",
    operationId: "createInvitation",
    description:
      "Makes a single-use invitation with the role the invitee joins with, lasting 1, 7 or 30 days. Answers its link, which is shown only this once. Admins only.",
    access: "admin",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({
          role: roleSchema,
          lifetimeInDays: z
            .literal(invitationLifetimesInDays)
            .default(DEFAULT_INVITATION_LIFETIME_IN_DAYS)
            .describe("How many days the invitation lasts: 1, 7 or 30; 7 when left out."),
          email: z
            .string()
            .trim()
            .toLowerCase()
            .pipe(emailAddressSchema)
            .optional()
            .describe(
              "The invitee's address, which the invitation is sent to when a mail server is set; it is kept either way.",
            ),
          language: languageSchema
            .optional()
            .describe("The language of its email; the instance's default language when left out."),
        })
        .describe("The invitation to make."),
    },
    responses: { 201: createdInvitationSchema },
  }),
  sendInvitationEmail: defineRoute({
    method: "post",
    path: "/api/v1/invitations/:invitationId/send-email",
    operationId: "sendInvitationEmail",
    description:
      "Sends an open invitation's email again with a new link: the old link stops working, and the new one is answered, so it can still be copied if sending fails. `email-not-set` while no mail server is set, `invitation-has-no-email` for one without an email, and `not-found` for one that isn't open. Admins only.",
    access: "admin",
    recentSignIn: true,
    request: { params: z.strictObject({ invitationId: invitationIdSchema }) },
    responses: { 200: createdInvitationSchema },
  }),
  listInvitations: defineRoute({
    method: "get",
    path: "/api/v1/invitations",
    operationId: "listInvitations",
    description: "Lists the open invitations, newest first. Admins only.",
    access: "admin",
    responses: {
      200: z
        .strictObject({
          invitations: z.array(invitationSchema).describe("The open invitations, newest first."),
        })
        .describe("The open invitations."),
    },
  }),
  revokeInvitation: defineRoute({
    method: "delete",
    path: "/api/v1/invitations/:invitationId",
    operationId: "revokeInvitation",
    description:
      "Revokes an open invitation, so its link answers `invitation-invalid`. One that isn't open is `not-found`. Admins only.",
    access: "admin",
    recentSignIn: true,
    request: { params: z.strictObject({ invitationId: invitationIdSchema }) },
    responses: { 204: noContent("The invitation is revoked.") },
  }),
  inspectInvitation: defineRoute({
    method: "post",
    path: "/api/v1/invitations/inspect",
    operationId: "inspectInvitation",
    description:
      "Answers the role an invitation joins with, without using it. The token travels in the body, so it never reaches a log.",
    access: "public",
    request: {
      body: z.strictObject({ token: invitationTokenSchema }).describe("The invitation to look at."),
    },
    responses: {
      200: z
        .strictObject({
          role: roleSchema.describe("The role the invitee joins with."),
          familyName: familyNameValueSchema.describe(
            "The family's name, so the invitee sees which family they join; null when it has none.",
          ),
        })
        .describe("What the invitation offers."),
    },
  }),
  acceptInvitation: defineRoute({
    method: "post",
    path: "/api/v1/invitations/accept",
    operationId: "acceptInvitation",
    description:
      "Uses an invitation: the invitee picks a username, display name and a password or a passkey, and joins with the invitation's role, never as an admin. Signs the new member in.",
    access: "public",
    request: {
      body: z
        .strictObject({
          token: invitationTokenSchema,
          username: usernameSchema,
          displayName: displayNameSchema,
          password: passwordSchema
            .optional()
            .describe("The new member's password; required unless `passkey` is given."),
          passkey: newPasskeySchema
            .optional()
            .describe(
              "A passkey instead of a password, made with `startJoinPasskey`'s options for the same username and display name; the new member then has no password.",
            ),
        })
        .describe("The invitation and the new member's details."),
    },
    responses: { 200: signedInSessionSchema },
  }),
} as const;
