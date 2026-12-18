import { z } from "zod";
import { passkeyAssertionSchema } from "./passkey-credentials.ts";
import { defineRoute, noContent } from "./route.ts";
import { ssoLinkSchema } from "./sso-link.ts";

/**
 * A member's ways of signing in and their second factors
 * (docs/accounts-and-access/decisions/0001-sign-in-methods.md,
 * docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md): a password, SSO
 * sign-ins and passkeys. A passkey is a sign-in method of anyone, and a second factor of an admin
 * or of a member who also has an authenticator app.
 */
export const signInMethodKinds = ["password", "passkey", "sso"] as const;
export type SignInMethodKind = (typeof signInMethodKinds)[number];

export const secondFactorKinds = ["totp", "passkey"] as const;
export const secondFactorKindSchema = z
  .enum(secondFactorKinds)
  .describe("The kind of second factor: an authenticator app (`totp`) or a passkey.");
export type SecondFactorKind = z.infer<typeof secondFactorKindSchema>;

/** How a member answers a sign-in's second-factor step. */
export const secondFactorMethods = ["totp", "passkey", "recovery-code"] as const;
export const secondFactorMethodSchema = z
  .enum(secondFactorMethods)
  .describe(
    "A way to answer the second-factor step: an authenticator app's code, a passkey or a recovery code.",
  );
export type SecondFactorMethod = z.infer<typeof secondFactorMethodSchema>;

/** Why a second-factor code was refused, as a `second-factor-failed` problem's `reasons`. */
export const secondFactorFailures = ["wrong-code", "enrolment-expired"] as const;
export type SecondFactorFailure = (typeof secondFactorFailures)[number];

export const RECOVERY_CODE_COUNT = 10;
export const SECOND_FACTOR_NAME_MAX_LENGTH = 60;

export const totpCodeSchema = z
  .string()
  .regex(/^\d{6}$/)
  .describe("The 6-digit code the authenticator app shows now.");

export const recoveryCodeSchema = z
  .string()
  .min(1)
  .max(32)
  .describe(
    "One of the member's recovery codes, as `xxxxx-xxxxx`, in any case, with or without the hyphen.",
  );

export const recoveryCodesSchema = z
  .array(z.string())
  .length(RECOVERY_CODE_COUNT)
  .describe("The member's 10 new recovery codes, shown only this once; each works once.");

const enrolmentTokenSchema = z
  .string()
  .min(1)
  .max(1024)
  .describe("The enrolment token `start` answered, which holds the new secret sealed.");

export const secondFactorNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(SECOND_FACTOR_NAME_MAX_LENGTH)
  .describe("The member's name for the authenticator app, 1–60 characters, such as the app's.");

/** A sign-in that waits for its second factor, as the sign-in and a signed-out session answer it. */
export const secondFactorPendingSchema = z
  .strictObject({
    methods: z
      .array(secondFactorMethodSchema)
      .min(1)
      .describe("The ways the member may answer it."),
    expiresAt: z.iso
      .datetime()
      .describe("When the challenge ends; the member then starts again with their password."),
  })
  .describe("The sign-in waits for the member's second factor.");
export type SecondFactorPending = z.infer<typeof secondFactorPendingSchema>;

export const secondFactorRequiredSchema = z
  .strictObject({
    signedIn: z.literal(false).describe("Always `false`: the sign-in waits for its second factor."),
    secondFactorRequired: z.literal(true).describe("Always `true`."),
    methods: secondFactorPendingSchema.shape.methods,
    expiresAt: secondFactorPendingSchema.shape.expiresAt,
  })
  .describe(
    "The password was right and the member's sign-in asks for a second step: the challenge cookie is set, and `POST /api/v1/session/second-factor` finishes the sign-in.",
  );
export type SecondFactorRequired = z.infer<typeof secondFactorRequiredSchema>;

/** The second-factor step's answer. */
export const secondFactorAnswerSchema = z
  .discriminatedUnion("method", [
    z
      .strictObject({
        method: z.literal("totp").describe("An authenticator app's code."),
        code: totpCodeSchema,
      })
      .describe("An authenticator app's code."),
    z
      .strictObject({
        method: z.literal("passkey").describe("One of the member's passkeys."),
        response: passkeyAssertionSchema,
      })
      .describe(
        "A passkey's answer to the options `startPasskeySecondFactor` gave, whose challenge the WebAuthn cookie names.",
      ),
    z
      .strictObject({
        method: z.literal("recovery-code").describe("A recovery code."),
        code: recoveryCodeSchema,
      })
      .describe("A recovery code, which then can't be used again."),
  ])
  .describe("How the member proves the sign-in a second time.");
export type SecondFactorAnswer = z.infer<typeof secondFactorAnswerSchema>;

/** A new authenticator app to scan, as enrolment starts it. */
export const totpEnrolmentSchema = z
  .strictObject({
    enrolmentToken: enrolmentTokenSchema,
    qrCode: z
      .string()
      .startsWith("data:image/svg+xml")
      .describe("The QR code the authenticator app scans, as an SVG data URL."),
    setupKey: z
      .string()
      .describe("The same secret as base32 text, for an app that can't scan the QR code."),
    otpauthUri: z
      .string()
      .startsWith("otpauth://")
      .describe(
        "The otpauth:// link the QR code holds, for an authenticator app on the same device.",
      ),
    expiresAt: z.iso
      .datetime()
      .describe("When the enrolment ends, 15 minutes after it starts, if no code confirms it."),
  })
  .describe("A new authenticator app's secret, to scan and confirm with its first code.");
export type TotpEnrolment = z.infer<typeof totpEnrolmentSchema>;

export const secondFactorSchema = z
  .strictObject({
    id: z.uuid().describe("The second factor's id."),
    kind: secondFactorKindSchema,
    name: z.string().describe("The member's name for it."),
    createdAt: z.iso.datetime().describe("When the member added it."),
    lastUsedAt: z.iso
      .datetime()
      .nullable()
      .describe("When it last proved a sign-in; null if never."),
  })
  .describe("One of the member's second factors.");
export type SecondFactor = z.infer<typeof secondFactorSchema>;

/** One way of signing in. */
export const signInMethodSchema = z
  .discriminatedUnion("kind", [
    z
      .strictObject({ kind: z.literal("password").describe("A password.") })
      .describe("The member signs in with a password."),
    z
      .strictObject({
        kind: z.literal("passkey").describe("A passkey."),
        passkey: secondFactorSchema,
      })
      .describe(
        "The member signs in with a passkey alone; renamed and removed as a second factor, by its id.",
      ),
    z
      .strictObject({
        kind: z.literal("sso").describe("A sign-in with an SSO provider."),
        link: ssoLinkSchema,
      })
      .describe(
        "The member signs in with an SSO provider; one whose provider is disabled still counts.",
      ),
  ])
  .describe("A way the member signs in.");
export type SignInMethod = z.infer<typeof signInMethodSchema>;

export const signInMethodsSchema = z
  .strictObject({
    methods: z
      .array(signInMethodSchema)
      .describe(
        "The member's ways of signing in: the password, then passkeys and linked SSO sign-ins, oldest first. The last one can't be removed.",
      ),
    secondFactors: z
      .array(secondFactorSchema)
      .describe(
        "The member's authenticator apps, oldest first; their passkeys are among `methods`.",
      ),
    recoveryCodesLeft: z
      .number()
      .int()
      .nonnegative()
      .describe("How many of the member's recovery codes are still unused."),
    secondFactorRequired: z
      .boolean()
      .describe(
        "The member is an admin, who must keep a second factor, a passkey or an authenticator app: the last can't be removed.",
      ),
    secondStepRequired: z
      .boolean()
      .describe(
        "Signing in with a password or SSO asks for a second step: the member is an admin with a second factor, or has an authenticator app. Recovery codes exist only then.",
      ),
  })
  .describe("How the member signs in, and their second factors.");
export type SignInMethods = z.infer<typeof signInMethodsSchema>;

export const addedSecondFactorSchema = z
  .strictObject({
    secondFactor: secondFactorSchema,
    recoveryCodes: recoveryCodesSchema
      .nullable()
      .describe(
        "With the member's first second factor, their 10 recovery codes, shown only this once; null otherwise.",
      ),
  })
  .describe("The second factor added.");
export type AddedSecondFactor = z.infer<typeof addedSecondFactorSchema>;

const secondFactorParamsSchema = z.strictObject({
  secondFactorId: z.uuid().describe("The second factor's id."),
});

/** The caller's own sign-in methods; every change needs a recent sign-in. */
export const signInMethodsRoutes = {
  getOwnSignInMethods: defineRoute({
    method: "get",
    path: "/api/v1/account/sign-in-methods",
    operationId: "getOwnSignInMethods",
    description:
      "Answers the caller's ways of signing in, their second factors and how many recovery codes are left.",
    access: "member",
    responses: { 200: signInMethodsSchema },
  }),
  startOwnTotpEnrolment: defineRoute({
    method: "post",
    path: "/api/v1/account/second-factors/totp/start",
    operationId: "startOwnTotpEnrolment",
    description:
      "Starts adding an authenticator app: answers a new secret as a QR code and a setup key, and the enrolment token that `addOwnTotp` confirms within 15 minutes.",
    access: "member",
    recentSignIn: true,
    responses: { 200: totpEnrolmentSchema },
  }),
  addOwnTotp: defineRoute({
    method: "post",
    path: "/api/v1/account/second-factors/totp",
    operationId: "addOwnTotp",
    description:
      "Adds the authenticator app once its first code is right. The member's first second factor also creates their 10 recovery codes, answered only this once. A wrong code or an expired enrolment is `second-factor-failed`.",
    access: "member",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({
          enrolmentToken: enrolmentTokenSchema,
          code: totpCodeSchema,
          name: secondFactorNameSchema,
        })
        .describe("The enrolment, its first code, and the member's name for the app."),
    },
    responses: { 201: addedSecondFactorSchema },
  }),
  removeOwnSecondFactor: defineRoute({
    method: "delete",
    path: "/api/v1/account/second-factors/:secondFactorId",
    operationId: "removeOwnSecondFactor",
    description:
      "Removes one of the caller's second factors: an authenticator app or a passkey. A passkey that is the caller's last way of signing in is `last-sign-in-method`; an admin's last passkey or authenticator app is `last-second-factor`. When the second step turns off with it, as when anyone but an admin removes their last authenticator app, their recovery codes go too.",
    access: "member",
    recentSignIn: true,
    request: { params: secondFactorParamsSchema },
    responses: { 204: noContent("The second factor is removed.") },
  }),
  regenerateOwnRecoveryCodes: defineRoute({
    method: "post",
    path: "/api/v1/account/recovery-codes",
    operationId: "regenerateOwnRecoveryCodes",
    description:
      "Replaces all the caller's recovery codes with 10 new ones, answered only this once; an admin whose passkey came before their admin mark saves their first ones here. A member whose sign-in asks for no second step has none, and is `forbidden`.",
    access: "member",
    recentSignIn: true,
    responses: {
      200: z
        .strictObject({ recoveryCodes: recoveryCodesSchema })
        .describe("The new recovery codes; the old ones no longer work."),
    },
  }),
  changeOwnPassword: defineRoute({
    method: "put",
    path: "/api/v1/account/password",
    operationId: "changeOwnPassword",
    description:
      "Sets the caller's password, which must follow the password rules and differ from the old one. Ends the caller's other sessions and renews this one's cookie.",
    access: "member",
    recentSignIn: true,
    request: {
      body: z
        .strictObject({ password: z.string().min(1).max(4096).describe("The new password.") })
        .describe("The member's new password."),
    },
    responses: { 204: noContent("The password is changed.") },
  }),
  removeOwnPassword: defineRoute({
    method: "delete",
    path: "/api/v1/account/password",
    operationId: "removeOwnPassword",
    description:
      "Removes the caller's password. While it is their only way of signing in, it is `last-sign-in-method`.",
    access: "member",
    recentSignIn: true,
    responses: { 204: noContent("The password is removed.") },
  }),
} as const;
