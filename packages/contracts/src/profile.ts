import { z } from "zod";
import {
  birthdaySchema,
  customMemberColourSchema,
  displayNameSchema,
  memberColourSchema,
  memberIdSchema,
  memberSchema,
  usernameSchema,
} from "./accounts.ts";
import { languageSchema } from "./platform.ts";
import { defineRoute, noContent } from "./route.ts";
import { ssoLinkIdSchema } from "./sso-link.ts";

export const EMAIL_MAX_LENGTH = 254;

export const emailSchema = z
  .email()
  .max(EMAIL_MAX_LENGTH)
  .describe("An email address; stored trimmed and in lowercase, unique on the instance.");

/**
 * An email the member typed that waits for its confirmation link
 * (docs/accounts-and-access/decisions/0027-confirmed-email.md); it is used for nothing until then.
 */
export const pendingEmailSchema = z
  .strictObject({
    address: emailSchema.describe("The email typed, waiting to be confirmed."),
    linkExpiresAt: z.iso
      .datetime()
      .nullable()
      .describe(
        "When the latest confirmation link sent to it stops working; null when no link is open, as for an email stored before confirmation existed or one typed while email is off.",
      ),
  })
  .describe("An email waiting to be confirmed.");

export type PendingEmail = z.infer<typeof pendingEmailSchema>;

/**
 * A member's whole profile (docs/accounts-and-access/decisions/0013-profile-and-avatar.md), as the
 * member and whoever manages them see it: what every member sees, and the email and language too.
 */
export const profileSchema = memberSchema
  .extend({
    email: emailSchema
      .nullable()
      .describe(
        "The member's confirmed email, the only one anything is sent to; null when they have none.",
      ),
    pendingEmail: pendingEmailSchema
      .nullable()
      .describe("The email waiting to be confirmed; null when none is."),
    emailConfirmationAvailable: z
      .boolean()
      .describe(
        "Whether a mail server is set, so a confirmation link can be sent; while it isn't, a typed email stays waiting.",
      ),
    language: languageSchema
      .nullable()
      .describe("The member's language; null means the instance's default language."),
    timeZone: z
      .string()
      .nullable()
      .describe(
        "The member's IANA time zone, which their quiet hours and reminders follow; null means the family's.",
      ),
  })
  .describe("A member's profile.");

export type Profile = z.infer<typeof profileSchema>;

/** The fields of a profile whoever manages the member may change; each one left out stays. */
const managedProfileFields = {
  displayName: displayNameSchema.optional(),
  username: usernameSchema
    .optional()
    .describe("A new username, unique on the instance in any case; `username-taken` otherwise."),
  colour: memberColourSchema
    .optional()
    .describe(
      "One of the eight colours; it clears a custom colour, unless the same change sets `customColour`.",
    ),
  customColour: customMemberColourSchema
    .nullable()
    .optional()
    .describe(
      "A colour the member picked themselves, as `#rrggbb` in lowercase; null goes back to `colour`.",
    ),
  birthday: birthdaySchema
    .nullable()
    .optional()
    .describe("The birthday; null removes it. A year in the future is `validation-failed`."),
};

export const ownProfileChangeSchema = z
  .strictObject({
    ...managedProfileFields,
    language: languageSchema
      .nullable()
      .optional()
      .describe("The member's language; null follows the instance's default language."),
    timeZone: z
      .string()
      .max(64)
      .nullable()
      .optional()
      .describe(
        "The member's IANA time zone, such as `Europe/Warsaw`; null follows the family's. A zone the server doesn't know is `validation-failed`.",
      ),
  })
  .describe("The profile fields to change; a field left out stays as it is.");

export type OwnProfileChange = z.infer<typeof ownProfileChangeSchema>;

export const memberProfileChangeSchema = z
  .strictObject(managedProfileFields)
  .describe(
    "The member's profile fields to change; a field left out stays as it is. Their email, language and time zone are theirs alone to change.",
  );

export type MemberProfileChange = z.infer<typeof memberProfileChangeSchema>;

const avatarChangeSchema = z
  .strictObject({
    fileId: z
      .uuid()
      .describe(
        "The finished upload's file, as its `Upload-File-Id` answers: a JPEG, PNG or WebP of at most 40 megapixels, uploaded by the caller.",
      ),
  })
  .describe("The uploaded photo to make the avatar from.");

const memberParamsSchema = z.strictObject({ memberId: memberIdSchema });

const AVATAR_DESCRIPTION =
  "The photo is turned upright, cropped to its centre square, resized to 512 px WebP and stripped of every metadata, such as its location; the upload and any older avatar are deleted. A file that isn't the caller's own upload, isn't a JPEG, PNG or WebP, or is larger than 40 megapixels is `avatar-unusable`.";

/**
 * The member's own profile (docs/accounts-and-access/spec.md#account-options), and the profile of a
 * member the caller manages: a Parent a Child, an admin anyone. Email and language only the member
 * changes. A member of the family the caller may not manage is `forbidden`.
 */
export const profileRoutes = {
  getOwnProfile: defineRoute({
    method: "get",
    path: "/api/v1/account/profile",
    operationId: "getOwnProfile",
    description: "Answers the caller's own profile.",
    access: "member",
    responses: { 200: profileSchema },
  }),
  updateOwnProfile: defineRoute({
    method: "patch",
    path: "/api/v1/account/profile",
    operationId: "updateOwnProfile",
    description:
      "Changes the caller's display name, username, language, time zone, colour or birthday. A username in use is `username-taken`; a time zone the server doesn't know is `validation-failed`.",
    access: "member",
    request: { body: ownProfileChangeSchema },
    responses: { 200: profileSchema },
  }),
  changeOwnEmail: defineRoute({
    method: "put",
    path: "/api/v1/account/email",
    operationId: "changeOwnEmail",
    description:
      "Adds, changes or removes the caller's email (docs/accounts-and-access/decisions/0027-confirmed-email.md). A new email waits as `pendingEmail`, and the confirmed one stays in use, until the link sent to it is opened; while no mail server is set, no link is sent. Typing the confirmed email again drops the waiting one; null removes both. An email another member confirmed is `email-taken`; a link the mail server didn't take is `email-sending-failed`, and the email still waits. Sending links is limited to 5 an hour per member (`rate-limited`).",
    access: "member",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({
          email: emailSchema.nullable().describe("The new email; null removes it."),
        })
        .describe("The member's new email."),
    },
    responses: { 200: profileSchema },
  }),
  sendEmailConfirmation: defineRoute({
    method: "post",
    path: "/api/v1/account/email/confirmation",
    operationId: "sendEmailConfirmation",
    description:
      "Sends a new confirmation link to the caller's waiting email, valid 24 hours; every older link stops working. No waiting email is `no-pending-email`, no mail server `email-not-set`, a link the mail server didn't take `email-sending-failed`. Limited to 5 links an hour per member, with changing the email (`rate-limited`).",
    access: "member",
    responses: { 200: profileSchema },
  }),
  useLinkedEmail: defineRoute({
    method: "put",
    path: "/api/v1/account/email/linked",
    operationId: "useLinkedEmail",
    description:
      "Makes the email of one of the caller's linked sign-ins their confirmed email, without a link, when its provider marked it verified; a waiting email is dropped. A link without an email or not verified is `linked-email-unusable`, one that isn't the caller's `not-found`, an email another member confirmed `email-taken`.",
    access: "member",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({ ssoLinkId: ssoLinkIdSchema })
        .describe("The linked sign-in whose email to use."),
    },
    responses: { 200: profileSchema },
  }),
  setOwnAvatar: defineRoute({
    method: "put",
    path: "/api/v1/account/avatar",
    operationId: "setOwnAvatar",
    description: `Makes the caller's avatar from a photo they uploaded. ${AVATAR_DESCRIPTION}`,
    access: "member",
    request: { body: avatarChangeSchema },
    responses: { 200: profileSchema },
  }),
  removeOwnAvatar: defineRoute({
    method: "delete",
    path: "/api/v1/account/avatar",
    operationId: "removeOwnAvatar",
    description: "Removes the caller's avatar photo, so their initials show in their colour.",
    access: "member",
    responses: { 200: profileSchema },
  }),
  getMemberProfile: defineRoute({
    method: "get",
    path: "/api/v1/members/:memberId/profile",
    operationId: "getMemberProfile",
    description: "Answers the profile of a member the caller manages.",
    access: "member",
    request: { params: memberParamsSchema },
    responses: { 200: profileSchema },
  }),
  updateMemberProfile: defineRoute({
    method: "patch",
    path: "/api/v1/members/:memberId/profile",
    operationId: "updateMemberProfile",
    description:
      "Changes the display name, username, colour or birthday of a member the caller manages. A username in use is `username-taken`.",
    access: "member",
    request: { params: memberParamsSchema, body: memberProfileChangeSchema },
    responses: { 200: profileSchema },
  }),
  setMemberAvatar: defineRoute({
    method: "put",
    path: "/api/v1/members/:memberId/avatar",
    operationId: "setMemberAvatar",
    description: `Makes the avatar of a member the caller manages from a photo the caller uploaded. ${AVATAR_DESCRIPTION}`,
    access: "member",
    request: { params: memberParamsSchema, body: avatarChangeSchema },
    responses: { 200: profileSchema },
  }),
  removeMemberAvatar: defineRoute({
    method: "delete",
    path: "/api/v1/members/:memberId/avatar",
    operationId: "removeMemberAvatar",
    description: "Removes the avatar photo of a member the caller manages.",
    access: "member",
    request: { params: memberParamsSchema },
    responses: { 200: profileSchema },
  }),
} as const;

export const emailConfirmationTokenSchema = z
  .string()
  .min(1)
  .max(128)
  .describe("The token of the email confirmation link.");

/** The public end of an email confirmation link (docs/accounts-and-access/decisions/0027-confirmed-email.md). */
export const emailConfirmationRoutes = {
  confirmEmail: defineRoute({
    method: "post",
    path: "/api/v1/email-confirmations",
    operationId: "confirmEmail",
    description:
      "Confirms the email a confirmation link was sent to, signed in or not; the link works once. An unknown, used, voided or expired link is `email-confirmation-invalid`, with why in `reasons`; an email another member confirmed first is `email-taken`. The token travels in the body, so it never reaches a log. Limited to 20 a minute per address (`rate-limited`).",
    access: "public",
    request: {
      body: z
        .strictObject({ token: emailConfirmationTokenSchema })
        .describe("The confirmation link to use."),
    },
    responses: { 204: noContent("The email is confirmed.") },
  }),
} as const;
