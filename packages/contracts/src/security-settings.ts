import { z } from "zod";
import { defineRoute } from "./route.ts";

/** docs/accounts-and-access/decisions/0015-audit-log.md: kept 365 days by default. */
export const AUDIT_RETENTION_DAYS_MIN = 30;
export const AUDIT_RETENTION_DAYS_MAX = 3650;
/** docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md: 30 a minute and 100 an hour. */
export const SIGN_IN_FAILURES_PER_MINUTE_MIN = 1;
export const SIGN_IN_FAILURES_PER_MINUTE_MAX = 1000;
export const SIGN_IN_FAILURES_PER_HOUR_MAX = 10_000;

export const securitySettingsSchema = z
  .strictObject({
    auditRetentionDays: z
      .number()
      .int()
      .min(AUDIT_RETENTION_DAYS_MIN)
      .max(AUDIT_RETENTION_DAYS_MAX)
      .describe("How many days audit log entries are kept: 30 to 3650."),
    signInFailuresPerMinute: z
      .number()
      .int()
      .min(SIGN_IN_FAILURES_PER_MINUTE_MIN)
      .max(SIGN_IN_FAILURES_PER_MINUTE_MAX)
      .describe("Failed sign-ins allowed from one address a minute: 1 to 1000."),
    signInFailuresPerHour: z
      .number()
      .int()
      .min(SIGN_IN_FAILURES_PER_MINUTE_MIN)
      .max(SIGN_IN_FAILURES_PER_HOUR_MAX)
      .describe(
        "Failed sign-ins allowed from one address an hour: at least the per-minute value, at most 10000.",
      ),
  })
  .describe("The audit log's retention and the per-address limits on failed sign-ins.");

export type SecuritySettings = z.infer<typeof securitySettingsSchema>;

/** Whether the per-hour limit is at least the per-minute one, which a change must keep. */
export function hasConsistentSignInLimits(settings: SecuritySettings): boolean {
  return settings.signInFailuresPerHour >= settings.signInFailuresPerMinute;
}

/** Reading and changing the security settings. */
export const securitySettingsRoutes = {
  getSecuritySettings: defineRoute({
    method: "get",
    path: "/api/v1/settings/security",
    operationId: "getSecuritySettings",
    description:
      "Answers the audit log's retention and the per-address limits on failed sign-ins. Admins only.",
    access: "admin",
    responses: { 200: securitySettingsSchema },
  }),
  changeSecuritySettings: defineRoute({
    method: "put",
    path: "/api/v1/settings/security",
    operationId: "changeSecuritySettings",
    description:
      "Changes the audit log's retention and the per-address limits on failed sign-ins, at once and with no restart. A per-hour limit below the per-minute one is `validation-failed`. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: {
      body: securitySettingsSchema
        .refine(hasConsistentSignInLimits, {
          message: "signInFailuresPerHour must be at least signInFailuresPerMinute",
          path: ["signInFailuresPerHour"],
        })
        .describe("Every setting, all at once."),
    },
    responses: { 200: securitySettingsSchema.describe("The settings as they are now.") },
  }),
} as const;
