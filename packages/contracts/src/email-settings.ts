import { z } from "zod";
import { defineRoute, noContent } from "./route.ts";

/**
 * How the server reaches the mail server: TLS from the first byte (most often port 465), plain
 * then upgraded with STARTTLS (most often 587), or plain with no encryption, for a relay on the
 * home network only.
 */
export const mailServerSecurities = ["tls", "starttls", "none"] as const;
export type MailServerSecurity = (typeof mailServerSecurities)[number];

/**
 * Why an email wasn't sent, as an `email-sending-failed` problem's `reasons`: the server couldn't
 * reach the mail server (or its TLS failed), the mail server refused the sign-in, or it refused
 * the email or its address.
 */
export const emailSendingFailures = [
  "connection-failed",
  "authentication-failed",
  "rejected",
] as const;
export type EmailSendingFailure = (typeof emailSendingFailures)[number];

export const MAIL_SERVER_HOST_MAX_LENGTH = 253;
export const MAIL_SERVER_USERNAME_MAX_LENGTH = 320;
export const MAIL_SERVER_PASSWORD_MAX_LENGTH = 1024;
export const EMAIL_ADDRESS_MAX_LENGTH = 254;
export const SENDER_NAME_MAX_LENGTH = 100;

const hostSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAIL_SERVER_HOST_MAX_LENGTH)
  .regex(/^[^\s/:@]+$/, "A host name or address, without a scheme, port or path")
  .describe("The mail server's host name or address, such as `smtp.example.com`.");

const portSchema = z.int().min(1).max(65_535).describe("The mail server's port, such as 587.");

const securitySchema = z
  .enum(mailServerSecurities)
  .describe(
    "How the connection is secured: `tls` from the start, `starttls` upgraded after connecting, or `none`.",
  );

const usernameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAIL_SERVER_USERNAME_MAX_LENGTH)
  .nullable()
  .describe("The username the server signs in to the mail server with; null to send unsigned.");

export const emailAddressSchema = z
  .email()
  .max(EMAIL_ADDRESS_MAX_LENGTH)
  .describe("An email address, such as `family@example.com`.");

const senderNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(SENDER_NAME_MAX_LENGTH)
  .regex(/^[^\r\n]*$/, "One line")
  .nullable()
  .describe("The name emails are sent under, such as `The Smiths`; null for the address alone.");

const mailServerFields = {
  host: hostSchema,
  port: portSchema,
  security: securitySchema,
  username: usernameSchema,
  senderAddress: emailAddressSchema.describe("The address emails are sent from."),
  senderName: senderNameSchema,
};

export const mailServerSchema = z
  .strictObject({
    ...mailServerFields,
    passwordSet: z
      .boolean()
      .describe("Whether a password is saved; the password itself is never answered."),
  })
  .describe("The mail server the instance sends email through.");

export type MailServer = z.infer<typeof mailServerSchema>;

const mailServerChangeSchema = z
  .strictObject({
    ...mailServerFields,
    password: z
      .string()
      .min(1)
      .max(MAIL_SERVER_PASSWORD_MAX_LENGTH)
      .nullable()
      .optional()
      .describe("The mail server's password: left out to keep the saved one, null to clear it."),
  })
  .describe("The mail server to send email through.");

export type MailServerChange = z.infer<typeof mailServerChangeSchema>;

export const emailSettingsSchema = z
  .strictObject({
    mailServer: mailServerSchema
      .nullable()
      .describe("The mail server; null while email is off, as it is until an admin sets one."),
  })
  .describe("The instance's email settings.");

export type EmailSettings = z.infer<typeof emailSettingsSchema>;

const emailSettingsChangeSchema = z
  .strictObject({
    mailServer: mailServerChangeSchema
      .nullable()
      .describe("The mail server to send through; null turns email off and forgets the password."),
  })
  .describe("The new email settings.");

export type EmailSettingsChange = z.infer<typeof emailSettingsChangeSchema>;

const testEmailSchema = z
  .strictObject({ to: emailAddressSchema.describe("Where the test email goes.") })
  .describe("The address to send a test email to.");

export type TestEmail = z.infer<typeof testEmailSchema>;

/** Setting the mail server up (docs/installation/decisions/0024-smtp-settings.md). */
export const emailSettingsRoutes = {
  getEmailSettings: defineRoute({
    method: "get",
    path: "/api/v1/settings/email",
    operationId: "getEmailSettings",
    description:
      "Answers the mail server the instance sends email through, never its password. Admins only.",
    access: "admin",
    responses: { 200: emailSettingsSchema },
  }),
  changeEmailSettings: defineRoute({
    method: "put",
    path: "/api/v1/settings/email",
    operationId: "changeEmailSettings",
    description:
      "Sets the mail server, or turns email off with `mailServer: null`; the next email uses it, with no restart. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: { body: emailSettingsChangeSchema },
    responses: { 200: emailSettingsSchema.describe("The email settings as they are now.") },
  }),
  sendTestEmail: defineRoute({
    method: "post",
    path: "/api/v1/settings/email/test",
    operationId: "sendTestEmail",
    description:
      "Sends a test email to the address, in the caller's language, and answers once the mail server took it; `email-not-set` while email is off, `email-sending-failed` with the reason when it fails. At most 5 a minute per admin. Admins only.",
    access: "admin",
    request: { body: testEmailSchema },
    responses: { 204: noContent("The mail server took the test email.") },
  }),
} as const;
