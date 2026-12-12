import { describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../test-support/test-app.ts";
import { ensureInstanceFamily } from "../family.ts";
import { DEFAULT_FILE_SETTINGS, FileSettings, InvalidFileSettingError } from "./file-settings.ts";

function fileSettings(): { settings: FileSettings; reopen: () => FileSettings } {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const open = (): FileSettings => new FileSettings({ db: database.db, familyId, clock });
  return { settings: open(), reopen: open };
}

describe("FileSettings", () => {
  it("has 100 MB per file and a 2 GB reserve until changed", () => {
    const { settings } = fileSettings();

    expect(settings.current()).toEqual({
      sizeLimitBytes: 104_857_600,
      freeSpaceReserveBytes: 2_147_483_648,
    });
    expect(DEFAULT_FILE_SETTINGS).toEqual(settings.current());
  });

  it("saves a change, read back at once and by another instance, keeping the other setting", () => {
    const { settings, reopen } = fileSettings();
    const other = reopen();

    settings.change({ sizeLimitBytes: 10 * 1024 * 1024 }, "admin-1");
    expect(other.current()).toEqual({
      sizeLimitBytes: 10_485_760,
      freeSpaceReserveBytes: 2_147_483_648,
    });

    settings.change({ freeSpaceReserveBytes: 1024 }, "admin-1");
    expect(reopen().current()).toEqual({ sizeLimitBytes: 10_485_760, freeSpaceReserveBytes: 1024 });
  });

  it.each([0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
    "refuses %s bytes and keeps what it had",
    (value) => {
      const { settings } = fileSettings();

      expect(() => settings.change({ sizeLimitBytes: value }, "admin-1")).toThrow(
        InvalidFileSettingError,
      );
      expect(() => settings.change({ freeSpaceReserveBytes: value }, "admin-1")).toThrow(
        InvalidFileSettingError,
      );
      expect(settings.current()).toEqual(DEFAULT_FILE_SETTINGS);
    },
  );
});
