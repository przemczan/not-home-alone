import { securitySettingsRoutes, sessionLifetimesRoutes } from "@nothomealone/contracts";
import type { AuditLog } from "../audit/audit-log.ts";
import { recordSettingsChange } from "../audit/settings-changes.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { SecuritySettings } from "./security-settings.ts";

export interface SecuritySettingsHandlersDependencies {
  readonly securitySettings: SecuritySettings;
  readonly auditLog: AuditLog;
}

/**
 * The handlers of the admin's security settings routes. A change applies to the next sign-in at
 * once; a shorter retention deletes the entries past it right away, besides the hourly purge. New
 * session lifetimes apply to every session at its next request, those signed in already included.
 */
export function createSecuritySettingsHandlers(
  dependencies: SecuritySettingsHandlersDependencies,
): RouteHandlers {
  const { securitySettings, auditLog } = dependencies;
  return {
    ...handle(securitySettingsRoutes.getSecuritySettings, () => ({
      status: 200,
      body: securitySettings.current(),
    })),
    ...handle(securitySettingsRoutes.changeSecuritySettings, ({ body }, context) => {
      if (context.caller === null) throw new Error("An admin route ran without a caller");
      const before = securitySettings.current();
      const after = securitySettings.change(body, context.caller.memberId);
      recordSettingsChange(auditLog, context, {
        setting: "audit-retention",
        before: { days: before.auditRetentionDays },
        after: { days: after.auditRetentionDays },
      });
      recordSettingsChange(auditLog, context, {
        setting: "sign-in-limits",
        before: {
          failuresPerMinute: before.signInFailuresPerMinute,
          failuresPerHour: before.signInFailuresPerHour,
        },
        after: {
          failuresPerMinute: after.signInFailuresPerMinute,
          failuresPerHour: after.signInFailuresPerHour,
        },
      });
      if (after.auditRetentionDays < before.auditRetentionDays) {
        auditLog.purgeOlderThan(after.auditRetentionDays);
      }
      return { status: 200, body: after };
    }),
    ...handle(sessionLifetimesRoutes.getSessionLifetimes, () => ({
      status: 200,
      body: securitySettings.sessionLifetimes(),
    })),
    ...handle(sessionLifetimesRoutes.changeSessionLifetimes, ({ body }, context) => {
      if (context.caller === null) throw new Error("An admin route ran without a caller");
      const before = securitySettings.sessionLifetimes();
      const after = securitySettings.changeSessionLifetimes(body, context.caller.memberId);
      recordSettingsChange(auditLog, context, { setting: "session-lifetimes", before, after });
      return { status: 200, body: after };
    }),
  };
}
