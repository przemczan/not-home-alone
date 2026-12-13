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

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

/**
 * docs/accounts-and-access/decisions/0008-session-lifetimes.md: on a member's own device 30 days
 * unused and 180 days at most, on a shared device 1 hour unused and 12 hours at most. Each bound is
 * in minutes, as the lifetimes are stored.
 */
export const SESSION_LIFETIME_BOUNDS = {
  ownIdleMinutes: { min: MINUTES_PER_HOUR, max: 365 * MINUTES_PER_DAY },
  ownMaxMinutes: { max: 3650 * MINUTES_PER_DAY },
  sharedIdleMinutes: { min: 5, max: 24 * MINUTES_PER_HOUR },
  sharedMaxMinutes: { max: 7 * MINUTES_PER_DAY },
} as const;

export const sessionLifetimesSchema = z
  .strictObject({
    ownIdleMinutes: z
      .number()
      .int()
      .min(SESSION_LIFETIME_BOUNDS.ownIdleMinutes.min)
      .max(SESSION_LIFETIME_BOUNDS.ownIdleMinutes.max)
      .describe(
        "On a member's own device, minutes a session may go unused before it ends: 1 hour to 365 days.",
      ),
    ownMaxMinutes: z
      .number()
      .int()
      .min(SESSION_LIFETIME_BOUNDS.ownIdleMinutes.min)
      .max(SESSION_LIFETIME_BOUNDS.ownMaxMinutes.max)
      .describe(
        "On a member's own device, minutes after sign-in a session ends at most: at least the unused limit, up to 3650 days.",
      ),
    sharedIdleMinutes: z
      .number()
      .int()
      .min(SESSION_LIFETIME_BOUNDS.sharedIdleMinutes.min)
      .max(SESSION_LIFETIME_BOUNDS.sharedIdleMinutes.max)
      .describe(
        "On a shared device, minutes a session may go unused before it ends: 5 minutes to 24 hours, and no more than the own-device value.",
      ),
    sharedMaxMinutes: z
      .number()
      .int()
      .min(SESSION_LIFETIME_BOUNDS.sharedIdleMinutes.min)
      .max(SESSION_LIFETIME_BOUNDS.sharedMaxMinutes.max)
      .describe(
        "On a shared device, minutes after sign-in a session ends at most: at least the unused limit, up to 7 days, and no more than the own-device value.",
      ),
  })
  .describe("How long sessions last, on a member's own device and on a shared one, in minutes.");

export type SessionLifetimes = z.infer<typeof sessionLifetimesSchema>;

/** A rule between the lifetimes that the ranges alone don't keep. */
interface SessionLifetimesRule {
  readonly holds: (lifetimes: SessionLifetimes) => boolean;
  readonly message: string;
  readonly path: keyof SessionLifetimes;
}

const sessionLifetimesRules: readonly SessionLifetimesRule[] = [
  {
    holds: (lifetimes) => lifetimes.ownMaxMinutes >= lifetimes.ownIdleMinutes,
    message: "ownMaxMinutes must be at least ownIdleMinutes",
    path: "ownMaxMinutes",
  },
  {
    holds: (lifetimes) => lifetimes.sharedMaxMinutes >= lifetimes.sharedIdleMinutes,
    message: "sharedMaxMinutes must be at least sharedIdleMinutes",
    path: "sharedMaxMinutes",
  },
  {
    holds: (lifetimes) => lifetimes.sharedIdleMinutes <= lifetimes.ownIdleMinutes,
    message: "sharedIdleMinutes must be no more than ownIdleMinutes",
    path: "sharedIdleMinutes",
  },
  {
    holds: (lifetimes) => lifetimes.sharedMaxMinutes <= lifetimes.ownMaxMinutes,
    message: "sharedMaxMinutes must be no more than ownMaxMinutes",
    path: "sharedMaxMinutes",
  },
];

/** The rules between the lifetimes a change breaks, with their messages; none when it is consistent. */
export function sessionLifetimesProblems(
  lifetimes: SessionLifetimes,
): readonly { readonly message: string; readonly path: keyof SessionLifetimes }[] {
  return sessionLifetimesRules
    .filter((rule) => !rule.holds(lifetimes))
    .map(({ message, path }) => ({ message, path }));
}

/** Reading and changing the session lifetimes. */
export const sessionLifetimesRoutes = {
  getSessionLifetimes: defineRoute({
    method: "get",
    path: "/api/v1/settings/session-lifetimes",
    operationId: "getSessionLifetimes",
    description:
      "Answers how long sessions last on members' own devices and on shared ones. Admins only.",
    access: "admin",
    responses: { 200: sessionLifetimesSchema },
  }),
  changeSessionLifetimes: defineRoute({
    method: "put",
    path: "/api/v1/settings/session-lifetimes",
    operationId: "changeSessionLifetimes",
    description:
      "Changes how long sessions last, for every session at once, those already signed in included. An at-most limit below its unused limit, or a shared-device value above the own-device one, is `validation-failed`. Admins only, with a recent sign-in.",
    access: "admin",
    recentSignIn: true,
    request: {
      body: sessionLifetimesSchema
        .superRefine((lifetimes, context) => {
          for (const problem of sessionLifetimesProblems(lifetimes)) {
            context.addIssue({ code: "custom", message: problem.message, path: [problem.path] });
          }
        })
        .describe("All four lifetimes, at once."),
    },
    responses: { 200: sessionLifetimesSchema.describe("The lifetimes as they are now.") },
  }),
} as const;
