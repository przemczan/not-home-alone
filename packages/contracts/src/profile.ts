import { z } from "zod";
import {
  birthdaySchema,
  displayNameSchema,
  memberColourSchema,
  memberIdSchema,
  memberSchema,
  usernameSchema,
} from "./accounts.ts";
import { languageSchema } from "./platform.ts";
import { defineRoute } from "./route.ts";

export const EMAIL_MAX_LENGTH = 254;

export const emailSchema = z
  .email()
  .max(EMAIL_MAX_LENGTH)
  .describe("An email address; stored trimmed and in lowercase, unique on the instance.");

/**
 * A member's whole profile (docs/accounts-and-access/decisions/0013-profile-and-avatar.md), as the
 * member and whoever manages them see it: what every member sees, and the email and language too.
 */
export const profileSchema = memberSchema
  .extend({
    email: emailSchema
      .nullable()
      .describe("The member's email, which only they change; null when they have none."),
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
  colour: memberColourSchema.optional(),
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
      "Adds, changes or removes the caller's email. An email another member uses is `email-taken`.",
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
