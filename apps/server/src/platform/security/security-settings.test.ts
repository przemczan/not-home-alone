import { describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../test-support/test-app.ts";
import { ensureInstanceFamily } from "../family.ts";
import {
  DEFAULT_SECURITY_SETTINGS,
  InvalidSecuritySettingError,
  SecuritySettings,
} from "./security-settings.ts";

function securitySettings(): { settings: SecuritySettings; reopen: () => SecuritySettings } {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const open = (): SecuritySettings => new SecuritySettings({ db: database.db, familyId, clock });
  return { settings: open(), reopen: open };
}

describe("SecuritySettings", () => {
  it("keeps entries 365 days and allows 30 failures a minute and 100 an hour until changed", () => {
    const { settings } = securitySettings();

    expect(settings.current()).toEqual({
      auditRetentionDays: 365,
      signInFailuresPerMinute: 30,
      signInFailuresPerHour: 100,
    });
    expect(DEFAULT_SECURITY_SETTINGS).toEqual(settings.current());
  });

  it("saves a change, read back at once and by another instance, and answers it", () => {
    const { settings, reopen } = securitySettings();
    const other = reopen();
    const changed = {
      auditRetentionDays: 90,
      signInFailuresPerMinute: 5,
      signInFailuresPerHour: 20,
    };

    expect(settings.change(changed, "admin-1")).toEqual(changed);

    expect(settings.current()).toEqual(changed);
    expect(other.current()).toEqual(changed);
  });

  it("changes again over the saved row", () => {
    const { settings } = securitySettings();
    settings.change(
      { auditRetentionDays: 90, signInFailuresPerMinute: 5, signInFailuresPerHour: 20 },
      "admin-1",
    );
    const second = {
      auditRetentionDays: 400,
      signInFailuresPerMinute: 10,
      signInFailuresPerHour: 10,
    };

    settings.change(second, "admin-2");

    expect(settings.current()).toEqual(second);
  });

  it("refuses a per-hour limit below the per-minute one, changing nothing", () => {
    const { settings } = securitySettings();

    expect(() =>
      settings.change(
        { auditRetentionDays: 90, signInFailuresPerMinute: 20, signInFailuresPerHour: 19 },
        "admin-1",
      ),
    ).toThrow(InvalidSecuritySettingError);

    expect(settings.current()).toEqual(DEFAULT_SECURITY_SETTINGS);
  });

  it("accepts equal per-minute and per-hour limits", () => {
    const { settings } = securitySettings();
    const equal = { auditRetentionDays: 30, signInFailuresPerMinute: 7, signInFailuresPerHour: 7 };
    expect(settings.change(equal, "admin-1")).toEqual(equal);
  });
});
