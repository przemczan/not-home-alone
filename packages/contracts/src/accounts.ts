import { z } from "zod";
import {
  familyNameValueSchema,
  familySchema,
  familyNameSchema,
  timeZoneSchema,
} from "./family-settings.ts";
import { passkeyRegistrationSchema } from "./passkey-credentials.ts";
import { languageSchema } from "./platform.ts";
import { defineRoute } from "./route.ts";
import {
  recoveryCodesSchema,
  secondFactorAnswerSchema,
  secondFactorPendingSchema,
  secondFactorRequiredSchema,
  totpCodeSchema,
  totpEnrolmentSchema,
} from "./sign-in-methods.ts";

/** docs/accounts-and-access/decisions/0001-sign-in-methods.md: 3–32 of `a-z 0-9 . _ -`, any case in. */
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;
export const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;
export const DISPLAY_NAME_MAX_LENGTH = 60;
/** docs/accounts-and-access/spec.md, Sign-in: 12–256 characters, no composition rules. */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 256;

export const roles = ["parent", "child"] as const;
export const roleSchema = z.enum(roles).describe("A member's role: a Parent or a Child.");
export type Role = z.infer<typeof roleSchema>;

export const memberIdSchema = z.uuid().describe("The member's id.");

export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN_LENGTH)
  .max(USERNAME_MAX_LENGTH)
  .regex(USERNAME_PATTERN)
  .describe("3–32 letters, digits, dots, underscores or hyphens; stored in lowercase.");

export const displayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(DISPLAY_NAME_MAX_LENGTH)
  .describe("The name the family sees, 1–60 characters.");

/** A password as typed. Its rules are checked apart, so a refusal says which (`password-rejected`). */
export const passwordSchema = z
  .string()
  .min(1)
  // Well above the 256 the rules allow: a longer one is malformed rather than merely refused.
  .max(4096)
  .describe("The password, as typed.");

/** A set-up link's token, from the link's fragment. */
export const setupTokenSchema = z
  .string()
  .min(1)
  .max(128)
  .describe("The token of the set-up link.");

/**
 * docs/design-system/decisions/0007-member-colours.md: eight colours, in the order a new member
 * gets the first one no member of the family uses.
 */
export const memberColours = [
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
] as const;
export const memberColourSchema = z
  .enum(memberColours)
  .describe(
    "The member's colour, one of the eight, on their avatar and their calendar events. With a `customColour` it is the one shown by an app that doesn't know custom colours.",
  );
export type MemberColour = z.infer<typeof memberColourSchema>;

/**
 * A colour the member picked themselves (0007): `#rrggbb`, in lowercase. It is a field of its own
 * beside `colour`, so an app released before custom colours still reads `colour` as one of the
 * eight (docs/architecture/decisions/0006-api-shape-and-versioning.md: additive in `v1`).
 */
export const customMemberColourSchema = z
  .templateLiteral(["#", z.string().regex(/^[0-9a-f]{6}$/)])
  .describe("A colour the member picked themselves, as `#rrggbb` in lowercase.");
export type CustomMemberColour = z.infer<typeof customMemberColourSchema>;

/** The colour a member's avatar and events show: their custom colour, or else one of the eight. */
export type ShownMemberColour = MemberColour | CustomMemberColour;

/** Whether `colour` is one the member picked themselves rather than one of the eight. */
export function isCustomMemberColour(colour: ShownMemberColour): colour is CustomMemberColour {
  return colour.startsWith("#");
}

/** The colour `member` shows: the one they picked themselves, or else their one of the eight. */
export function shownMemberColour(member: {
  readonly colour: MemberColour;
  readonly customColour: CustomMemberColour | null;
}): ShownMemberColour {
  return member.customColour ?? member.colour;
}

const memberCustomColourSchema = customMemberColourSchema
  .nullable()
  .describe(
    "A colour the member picked themselves, shown instead of `colour`; null when they use one of the eight.",
  );

export const BIRTHDAY_YEAR_MIN = 1900;

/** Whether `year` is a leap year in the Gregorian calendar. */
function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * The days `month` has; February has 29 when the year is unknown, since 29 February is a birthday
 * (docs/accounts-and-access/decisions/0020-profile-birthday.md).
 */
export function daysInMonth(month: number, year?: number): number {
  if (month === 2) return year === undefined || isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Whether the day exists in the month, and in the year when it is given. */
export function isCalendarDate(birthday: {
  readonly day: number;
  readonly month: number;
  readonly year?: number | undefined;
}): boolean {
  return birthday.day <= daysInMonth(birthday.month, birthday.year);
}

export const birthdaySchema = z
  .strictObject({
    day: z.number().int().min(1).max(31).describe("The day of the month, 1–31."),
    month: z.number().int().min(1).max(12).describe("The month, 1 for January to 12."),
    year: z
      .number()
      .int()
      .min(BIRTHDAY_YEAR_MIN)
      .optional()
      .describe(
        "The year of birth, when the member wants their age shown as “Turns N”; never in the future.",
      ),
  })
  .refine(isCalendarDate, { message: "The day doesn't exist in that month." })
  .describe(
    "A birthday: a day and month every member sees, with an optional year. 29 February is allowed with no year or a leap year.",
  );
export type Birthday = z.infer<typeof birthdaySchema>;

export const avatarUrlSchema = z
  .string()
  .regex(/^\/api\/v1\/files\/[0-9a-f-]{36}$/)
  .nullable()
  .describe(
    "Where the member's avatar photo downloads, as `/api/v1/files/<id>`; null when they have none and their initials show in their colour.",
  );

export const signedInMemberSchema = z
  .strictObject({
    id: memberIdSchema,
    username: z.string().describe("The member's username, in lowercase."),
    displayName: z.string().describe("The name the family sees."),
    role: roleSchema,
    isAdmin: z.boolean().describe("Whether the member is an admin; only a Parent may be one."),
    language: languageSchema
      .nullable()
      .describe("The member's language; null means the instance's default language."),
    colour: memberColourSchema,
    customColour: memberCustomColourSchema,
    avatarUrl: avatarUrlSchema,
    passwordChangeRequired: z
      .boolean()
      .describe(
        "The member signed in with a one-time password and must set a new one before anything else.",
      ),
    secondFactorEnrolmentRequired: z
      .boolean()
      .describe(
        "The member is marked admin but has no second factor, or no recovery codes yet: they act as a Parent until they add one and save their codes. Always false in demo mode, where no admin needs them.",
      ),
    recoveryCodesRequired: z
      .boolean()
      .describe(
        "The admin has a second factor but no recovery codes, as when their only passkey came before their admin mark: they act as a Parent until they save 10 with `regenerateOwnRecoveryCodes`.",
      ),
  })
  .describe("The signed-in member.");

export type SignedInMember = z.infer<typeof signedInMemberSchema>;

export const signedInSessionSchema = z
  .strictObject({
    signedIn: z.literal(true).describe("Always `true`: the caller is signed in."),
    member: signedInMemberSchema,
    sharedDevice: z
      .boolean()
      .describe("Whether the session is on a shared device, with the shorter lifetimes."),
    recentSignInUntil: z.iso
      .datetime()
      .describe("Until when the member counts as recently signed in, for `recentSignIn` routes."),
    family: familySchema.describe(
      "The family's name and time zone, which only a signed-in member learns (product decision 0016).",
    ),
  })
  .describe("The caller is signed in.");

export const signedOutSessionSchema = z
  .strictObject({
    signedIn: z.literal(false).describe("Always `false`: the caller is not signed in."),
    needsSetup: z
      .boolean()
      .describe("No admin exists yet: the instance waits for its first admin's set-up link."),
    secondFactorPending: secondFactorPendingSchema
      .nullable()
      .describe(
        "A sign-in of this browser waits for its second factor, so a reload keeps the code step; null otherwise.",
      ),
  })
  .describe("The caller is not signed in.");

export const sessionSchema = z
  .discriminatedUnion("signedIn", [signedInSessionSchema, signedOutSessionSchema])
  .describe("Whether the caller is signed in, and as whom.");

export type Session = z.infer<typeof sessionSchema>;
export type SignedInSession = z.infer<typeof signedInSessionSchema>;
export type SignedOutSession = z.infer<typeof signedOutSessionSchema>;

export const signInResultSchema = z
  .discriminatedUnion("signedIn", [signedInSessionSchema, secondFactorRequiredSchema])
  .describe("The member is signed in, or the sign-in waits for their second factor.");
export type SignInResult = z.infer<typeof signInResultSchema>;

export const completedSetupSchema = signedInSessionSchema
  .extend({
    recoveryCodes: recoveryCodesSchema
      .nullable()
      .describe(
        "The admin's 10 recovery codes, shown only this once, when the link set up their second factor; null otherwise.",
      ),
  })
  .describe("The member is set up and signed in.");
export type CompletedSetup = z.infer<typeof completedSetupSchema>;

const setupTotpSchema = z
  .strictObject({
    enrolmentToken: z
      .string()
      .min(1)
      .max(1024)
      .describe(
        "The enrolment token `startSetupSecondFactor` or `checkSetupSecondFactor` answered.",
      ),
    code: totpCodeSchema,
  })
  .describe("The authenticator app the admin enrols, and its code.");

/** A new passkey, as a set-up link or an invitation adds it, from `navigator.credentials.create()`. */
export const newPasskeySchema = z
  .strictObject({ response: passkeyRegistrationSchema })
  .describe(
    "A new passkey, made with the options the link's or invitation's passkey options route gave, whose challenge the WebAuthn cookie names.",
  );

const setupSecondFactorSchema = z
  .union([
    setupTotpSchema,
    z
      .strictObject({ passkey: newPasskeySchema })
      .describe("A passkey the admin enrols as their second factor."),
  ])
  .describe(
    "The admin's second factor, an authenticator app or a passkey; required for a first-admin or admin-reset link, except in demo mode (`getInstance`), where it may be left out.",
  );

export const memberStates = ["active", "setup-pending", "disabled", "removed"] as const;
export const memberStateSchema = z
  .enum(memberStates)
  .describe(
    "Whether the member can sign in: `active`, `setup-pending` until they use their set-up link, `disabled` by a Parent or an admin, or `removed`: they left or were removed, and only their display name and colour stay, for the items and history they shared.",
  );
export type MemberState = z.infer<typeof memberStateSchema>;

export const memberSchema = z
  .strictObject({
    id: memberIdSchema,
    username: z.string().describe("The member's username, in lowercase."),
    displayName: z.string().describe("The name the family sees."),
    role: roleSchema,
    isAdmin: z.boolean().describe("Whether the member is an admin; only a Parent may be one."),
    state: memberStateSchema,
    colour: memberColourSchema,
    customColour: memberCustomColourSchema,
    avatarUrl: avatarUrlSchema,
    birthday: birthdaySchema
      .nullable()
      .describe("The member's birthday, which every member sees; null when not given."),
  })
  .describe("A member of the family, as every member sees them.");

export type Member = z.infer<typeof memberSchema>;

export const setupLinkPurposeSchema = z.enum(["first-admin", "member", "admin-reset"]);

const familyNameOnLinkSchema = familyNameValueSchema.describe(
  "The family's name, so the member sees whose family it is; null when it has none.",
);

export const setupLinkDetailsSchema = z
  .discriminatedUnion("purpose", [
    z.strictObject({
      purpose: z
        .literal("first-admin")
        .describe("The link sets up the instance's first admin, who chooses every detail."),
      familyName: familyNameOnLinkSchema,
      serverTimeZone: z
        .string()
        .describe("The server's time zone, offered as the family's time zone."),
    }),
    z.strictObject({
      purpose: z
        .literal("member")
        .describe(
          "The link sets up a member added beforehand, who sets only a password or a passkey.",
        ),
      familyName: familyNameOnLinkSchema,
      username: z.string().describe("The member's username, in lowercase, given when added."),
      displayName: z.string().describe("The name the family sees, given when added."),
      role: roleSchema,
    }),
    z.strictObject({
      purpose: z
        .literal("admin-reset")
        .describe(
          "The link resets a locked-out admin, from the server's `reset-admin` command; they set a new password.",
        ),
      familyName: familyNameOnLinkSchema,
      username: z.string().describe("The admin's username, in lowercase."),
      displayName: z.string().describe("The name the family sees."),
      role: roleSchema,
    }),
  ])
  .describe(
    "What a set-up link sets up: the first admin, who chooses a username, display name and the family's details, a member added beforehand, who sets only a password, or a reset admin, who sets a new one.",
  );

export type SetupLinkDetails = z.infer<typeof setupLinkDetailsSchema>;

export const issuedSetupLinkSchema = z
  .strictObject({
    url: z.url().describe("The member's one-time set-up link, to hand over in person."),
    expiresAt: z.iso.datetime().describe("When the link stops working, if not used before."),
  })
  .describe("Where the member sets their password, once.");

export type IssuedSetupLink = z.infer<typeof issuedSetupLinkSchema>;

export const addedMemberSchema = z
  .strictObject({
    member: memberSchema,
    setupLink: issuedSetupLinkSchema,
  })
  .describe("The member added, and the link where they set their password.");

export type AddedMember = z.infer<typeof addedMemberSchema>;

/** Members, sessions and set-up links (docs/accounts-and-access/spec.md). */
export const accountsRoutes = {
  getSession: defineRoute({
    method: "get",
    path: "/api/v1/session",
    operationId: "getSession",
    description:
      "Answers whether the caller is signed in and as whom, or whether the instance still waits for its first admin.",
    access: "public",
    responses: { 200: sessionSchema },
  }),
  signIn: defineRoute({
    method: "post",
    path: "/api/v1/session",
    operationId: "signIn",
    description:
      "Signs in with a username and password and sets the session cookie, which lasts as long as the session's at-most limit. A member with a second factor gets the challenge cookie instead, for 5 minutes, and finishes with `verifySecondFactor`. Every failure is the same `sign-in-failed`.",
    access: "public",
    request: {
      body: z
        .strictObject({
          username: z.string().max(256).describe("The member's username, in any case."),
          password: passwordSchema,
          sharedDevice: z
            .boolean()
            .default(false)
            .describe(
              "This is a shared device: the session ends sooner, after the shared-device lifetimes.",
            ),
        })
        .describe("The member's credentials."),
    },
    responses: { 200: signInResultSchema },
  }),
  verifySecondFactor: defineRoute({
    method: "post",
    path: "/api/v1/session/second-factor",
    operationId: "verifySecondFactor",
    description:
      "Finishes a sign-in that waits for its second factor, from the challenge cookie, with an authenticator app's code or an unused recovery code, and sets the session cookie. A wrong, replayed or expired code is `second-factor-failed`. The 5th wrong code voids the challenge, and it, like no live challenge, is `sign-in-required`.",
    access: "public",
    request: { body: secondFactorAnswerSchema },
    responses: { 200: signedInSessionSchema },
  }),
  signOut: defineRoute({
    method: "delete",
    path: "/api/v1/session",
    operationId: "signOut",
    description: "Ends the caller's session, if any, and clears the session cookie.",
    access: "public",
    responses: { 200: signedOutSessionSchema },
  }),
  confirmSignIn: defineRoute({
    method: "post",
    path: "/api/v1/session/confirm",
    operationId: "confirmSignIn",
    description:
      "Confirms the signed-in member's password, which counts as a recent sign-in for the next 10 minutes.",
    access: "member",
    request: {
      body: z.strictObject({ password: passwordSchema }).describe("The member's password again."),
    },
    responses: { 200: signedInSessionSchema },
  }),
  inspectSetupLink: defineRoute({
    method: "post",
    path: "/api/v1/setup-links/inspect",
    operationId: "inspectSetupLink",
    description:
      "Answers what a set-up link sets up, without using it. The token travels in the body, so it never reaches a log.",
    access: "public",
    request: {
      body: z.strictObject({ token: setupTokenSchema }).describe("The set-up link to look at."),
    },
    responses: { 200: setupLinkDetailsSchema },
  }),
  completeSetup: defineRoute({
    method: "post",
    path: "/api/v1/setup",
    operationId: "completeSetup",
    description:
      "Uses a set-up link: the first admin gives a username, display name, password and the family's time zone, a reset admin a password, and a member added beforehand a password or a passkey. Signs the member in.",
    access: "public",
    request: {
      body: z
        .strictObject({
          token: setupTokenSchema,
          username: usernameSchema.optional(),
          displayName: displayNameSchema.optional(),
          password: passwordSchema
            .optional()
            .describe(
              "The member's new password; required for a first-admin or admin-reset link, and for a member's link unless `passkey` is given.",
            ),
          passkey: newPasskeySchema
            .optional()
            .describe(
              "A member's link only: a passkey instead of a password, which leaves the member with no password.",
            ),
          familyName: familyNameSchema
            .optional()
            .describe(
              "The first admin's name for the family, 1–60 characters; empty or left out for none.",
            ),
          timeZone: timeZoneSchema
            .optional()
            .describe("The family's time zone, which the first admin confirms."),
          secondFactor: setupSecondFactorSchema.optional(),
        })
        .describe(
          "The set-up link and the member's new password or passkey; the first admin gives a username, display name and the family's time zone too, and may name the family. A first-admin or admin-reset link also enrols an authenticator app or a passkey, except in demo mode, where it may enrol none.",
        ),
    },
    responses: { 200: completedSetupSchema },
  }),
  startSetupSecondFactor: defineRoute({
    method: "post",
    path: "/api/v1/setup/second-factor/start",
    operationId: "startSetupSecondFactor",
    description:
      "Starts the authenticator app a first-admin or admin-reset link enrols: answers its QR code, setup key and enrolment token, tied to the link, for 15 minutes. Any other link is `setup-link-invalid`.",
    access: "public",
    request: {
      body: z.strictObject({ token: setupTokenSchema }).describe("The set-up link."),
    },
    responses: { 200: totpEnrolmentSchema },
  }),
  checkSetupSecondFactor: defineRoute({
    method: "post",
    path: "/api/v1/setup/second-factor/check",
    operationId: "checkSetupSecondFactor",
    description:
      "Checks the authenticator app's first code before set-up goes on, without using the link. Answers the enrolment token to complete set-up with, which then takes the same code however long the rest of set-up takes. A wrong code or an expired enrolment is `second-factor-failed`.",
    access: "public",
    request: {
      body: z
        .strictObject({ token: setupTokenSchema, ...setupTotpSchema.shape })
        .describe("The set-up link, the enrolment and its code."),
    },
    responses: {
      200: z
        .strictObject({ enrolmentToken: setupTotpSchema.shape.enrolmentToken })
        .describe("The code is right."),
    },
  }),
  listMembers: defineRoute({
    method: "get",
    path: "/api/v1/members",
    operationId: "listMembers",
    description: "Lists the family's members.",
    access: "member",
    responses: {
      200: z
        .strictObject({
          members: z
            .array(memberSchema)
            .describe("Every member of the family, in the order they were added."),
        })
        .describe("The family's members."),
    },
  }),
  addMember: defineRoute({
    method: "post",
    path: "/api/v1/members",
    operationId: "addMember",
    description:
      "Adds a member directly: an admin adds a Parent or a Child, a Parent only a Child. Answers the member's one-time set-up link.",
    access: "parent",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({
          username: usernameSchema,
          displayName: displayNameSchema,
          role: roleSchema,
        })
        .describe("The new member's details; they set their password through the set-up link."),
    },
    responses: { 201: addedMemberSchema },
  }),
} as const;
