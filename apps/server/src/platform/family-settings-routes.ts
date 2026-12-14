import { familySettingsRoutes, problemTypes } from "@nothomealone/contracts";
import type { AuditLog } from "./audit/audit-log.ts";
import { recordSettingsChange } from "./audit/settings-changes.ts";
import type { Database } from "./database/open.ts";
import {
  InvalidFamilySettingError,
  type FamilySettings,
  type FamilyValues,
} from "./family-settings.ts";
import { HttpProblem } from "./http/problems.ts";
import { handle, type RouteHandlers } from "./http/routes.ts";

export interface FamilySettingsHandlersDependencies {
  readonly familySettings: FamilySettings;
  /** Where each change is recorded. */
  readonly auditLog: Pick<AuditLog, "record">;
  /** The database the change, its audit entry and what follows its time zone run in, as one transaction. */
  readonly database: Pick<Database, "sqlite">;
  /**
   * Tells the modules every member's reminders may need re-timing, as the family's time zone is
   * an input to each one's, inside the change's transaction
   * (docs/accounts-and-access/decisions/0025-member-time-zone.md).
   */
  familyTimeZoneChanged(): void;
}

/**
 * The handlers of Settings › Family, the admins' family name and time zone. A change of time zone
 * re-times every member's reminders in the modules, in the same transaction.
 */
export function createFamilySettingsHandlers(
  dependencies: FamilySettingsHandlersDependencies,
): RouteHandlers {
  const { familySettings, auditLog, database } = dependencies;
  return {
    ...handle(familySettingsRoutes.getFamilySettings, () => ({
      status: 200,
      body: familySettings.current(),
    })),
    ...handle(familySettingsRoutes.changeFamilySettings, ({ body }, context) => {
      const after = database.sqlite
        .transaction(() => {
          const before = familySettings.current();
          const saved = changed(familySettings, body);
          if (saved.timeZone !== before.timeZone) dependencies.familyTimeZoneChanged();
          recordSettingsChange(auditLog, context, { setting: "family", before, after: saved });
          return saved;
        })
        .immediate();
      return { status: 200, body: after };
    }),
  };
}

/** Saves the values, answering a name or time zone the server refuses as `validation-failed`. */
function changed(familySettings: FamilySettings, values: FamilyValues): FamilyValues {
  try {
    return familySettings.change(values);
  } catch (error) {
    if (!(error instanceof InvalidFamilySettingError)) throw error;
    throw new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
}
