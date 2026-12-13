import { familySettingsRoutes, problemTypes } from "@nothomealone/contracts";
import type { AuditLog } from "./audit/audit-log.ts";
import { recordSettingsChange } from "./audit/settings-changes.ts";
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
}

/** The handlers of Settings › Family, the admins' family name and time zone. */
export function createFamilySettingsHandlers(
  dependencies: FamilySettingsHandlersDependencies,
): RouteHandlers {
  const { familySettings, auditLog } = dependencies;
  return {
    ...handle(familySettingsRoutes.getFamilySettings, () => ({
      status: 200,
      body: familySettings.current(),
    })),
    ...handle(familySettingsRoutes.changeFamilySettings, ({ body }, context) => {
      const before = familySettings.current();
      const after = changed(familySettings, body);
      recordSettingsChange(auditLog, context, { setting: "family", before, after });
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
