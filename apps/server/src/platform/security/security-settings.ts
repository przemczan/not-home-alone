import {
  hasConsistentSignInLimits,
  sessionLifetimesProblems,
  type SecuritySettings as SecuritySettingsValues,
  type SessionLifetimes as SessionLifetimesValues,
} from "@nothomealone/contracts";
import { eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { securitySettings } from "../database/schema.ts";

export type { SecuritySettingsValues, SessionLifetimesValues };

/**
 * The settings of a family that never changed them: entries kept 365 days
 * (docs/accounts-and-access/decisions/0015-audit-log.md), and 30 failed sign-ins a minute and 100
 * an hour per address (0019).
 */
export const DEFAULT_SECURITY_SETTINGS: SecuritySettingsValues = {
  auditRetentionDays: 365,
  signInFailuresPerMinute: 30,
  signInFailuresPerHour: 100,
};

/**
 * The session lifetimes of a family that never changed them, in minutes
 * (docs/accounts-and-access/decisions/0008-session-lifetimes.md): 30 days unused and 180 days at
 * most on a member's own device, 1 hour and 12 hours on a shared one. The table's defaults match.
 */
export const DEFAULT_SESSION_LIFETIMES_MINUTES: SessionLifetimesValues = {
  ownIdleMinutes: 30 * 24 * 60,
  ownMaxMinutes: 180 * 24 * 60,
  sharedIdleMinutes: 60,
  sharedMaxMinutes: 12 * 60,
};

/** Thrown for a per-hour limit below the per-minute one; the route checks the ranges. */
export class InvalidSecuritySettingError extends Error {
  override readonly name = "InvalidSecuritySettingError";
}

export interface SecuritySettingsDependencies {
  readonly db: Db;
  /** The instance's family, whose settings these are. */
  readonly familyId: string;
  readonly clock: Clock;
}

/**
 * The family's security settings, read from the database on every call so a change applies to the
 * next sign-in and the next purge with no restart. No saved row means
 * {@link DEFAULT_SECURITY_SETTINGS}.
 */
export class SecuritySettings {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;

  constructor(dependencies: SecuritySettingsDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
  }

  current(): SecuritySettingsValues {
    const row = this.#db
      .select({
        auditRetentionDays: securitySettings.auditRetentionDays,
        signInFailuresPerMinute: securitySettings.signInFailuresPerMinute,
        signInFailuresPerHour: securitySettings.signInFailuresPerHour,
      })
      .from(securitySettings)
      .where(eq(securitySettings.familyId, this.#familyId))
      .get();
    return row ?? DEFAULT_SECURITY_SETTINGS;
  }

  sessionLifetimes(): SessionLifetimesValues {
    const row = this.#db
      .select({
        ownIdleMinutes: securitySettings.ownIdleMinutes,
        ownMaxMinutes: securitySettings.ownMaxMinutes,
        sharedIdleMinutes: securitySettings.sharedIdleMinutes,
        sharedMaxMinutes: securitySettings.sharedMaxMinutes,
      })
      .from(securitySettings)
      .where(eq(securitySettings.familyId, this.#familyId))
      .get();
    return row ?? DEFAULT_SESSION_LIFETIMES_MINUTES;
  }

  /** Saves the four lifetimes; answers them. A family with no row keeps the other defaults. */
  changeSessionLifetimes(
    lifetimes: SessionLifetimesValues,
    byMemberId: string,
  ): SessionLifetimesValues {
    const problems = sessionLifetimesProblems(lifetimes);
    if (problems.length > 0) {
      throw new InvalidSecuritySettingError(problems.map((problem) => problem.message).join("; "));
    }
    const changedAt = this.#clock.now();
    const values = {
      ownIdleMinutes: lifetimes.ownIdleMinutes,
      ownMaxMinutes: lifetimes.ownMaxMinutes,
      sharedIdleMinutes: lifetimes.sharedIdleMinutes,
      sharedMaxMinutes: lifetimes.sharedMaxMinutes,
    };
    this.#db
      .insert(securitySettings)
      .values({
        familyId: this.#familyId,
        ...this.current(),
        ...values,
        changedAt,
        changedByMemberId: byMemberId,
      })
      .onConflictDoUpdate({
        target: securitySettings.familyId,
        set: { ...values, changedAt, changedByMemberId: byMemberId },
      })
      .run();
    return values;
  }

  /** Saves the settings whole; answers them. */
  change(settings: SecuritySettingsValues, byMemberId: string): SecuritySettingsValues {
    if (!hasConsistentSignInLimits(settings)) {
      throw new InvalidSecuritySettingError(
        "signInFailuresPerHour must be at least signInFailuresPerMinute",
      );
    }
    const changedAt = this.#clock.now();
    const values = {
      auditRetentionDays: settings.auditRetentionDays,
      signInFailuresPerMinute: settings.signInFailuresPerMinute,
      signInFailuresPerHour: settings.signInFailuresPerHour,
    };
    this.#db
      .insert(securitySettings)
      .values({ familyId: this.#familyId, ...values, changedAt, changedByMemberId: byMemberId })
      .onConflictDoUpdate({
        target: securitySettings.familyId,
        set: { ...values, changedAt, changedByMemberId: byMemberId },
      })
      .run();
    return values;
  }
}
