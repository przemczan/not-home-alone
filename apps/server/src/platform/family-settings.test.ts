import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migratedDatabase } from "../test-support/test-app.ts";
import type { Database } from "./database/open.ts";
import { ensureInstanceFamily } from "./family.ts";
import {
  FamilySettings,
  InvalidFamilySettingError,
  isKnownTimeZone,
  serverTimeZone,
} from "./family-settings.ts";

let database: Database;
let settings: FamilySettings;

beforeEach(() => {
  database = migratedDatabase();
  settings = new FamilySettings({ db: database.db, familyId: ensureInstanceFamily(database.db) });
});
afterEach(() => {
  database.sqlite.close();
});

describe("FamilySettings", () => {
  it("reads a family that never set anything as no name, in the server's time zone", () => {
    expect(settings.current()).toEqual({ name: null, timeZone: serverTimeZone() });
    expect(settings.serverTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("saves the name trimmed and the time zone, and reads them back", () => {
    expect(settings.change({ name: "  Kowalscy  ", timeZone: "Europe/Warsaw" })).toEqual({
      name: "Kowalscy",
      timeZone: "Europe/Warsaw",
    });
    expect(settings.current()).toEqual({ name: "Kowalscy", timeZone: "Europe/Warsaw" });
  });

  it.each([
    ["an empty name", ""],
    ["a name of only spaces", "   "],
    ["no name", null],
  ])("saves %s as none", (_case, name) => {
    settings.change({ name: "Kowalscy", timeZone: "UTC" });
    expect(settings.change({ name, timeZone: "UTC" })).toEqual({ name: null, timeZone: "UTC" });
    expect(settings.current().name).toBeNull();
  });

  it("accepts a name of 1 and of 60 characters, spaces around them aside", () => {
    expect(settings.change({ name: "K", timeZone: "UTC" }).name).toBe("K");
    const longest = "x".repeat(60);
    expect(settings.change({ name: ` ${longest} `, timeZone: "UTC" }).name).toBe(longest);
  });

  it("refuses a name of 61 characters and keeps the one saved", () => {
    settings.change({ name: "Kowalscy", timeZone: "Europe/Warsaw" });
    expect(() => settings.change({ name: "x".repeat(61), timeZone: "UTC" })).toThrow(
      InvalidFamilySettingError,
    );
    expect(settings.current()).toEqual({ name: "Kowalscy", timeZone: "Europe/Warsaw" });
  });

  it.each(["UTC", "Europe/Warsaw", "America/New_York", "Asia/Tokyo"])(
    "accepts the time zone %s",
    (timeZone) => {
      expect(settings.isKnownTimeZone(timeZone)).toBe(true);
      expect(settings.change({ name: null, timeZone }).timeZone).toBe(timeZone);
    },
  );

  it.each(["Mars/Olympus_Mons", "", "europe/nowhere", "GMT+25"])(
    "refuses the time zone %j and keeps the one saved",
    (timeZone) => {
      settings.change({ name: null, timeZone: "Europe/Warsaw" });
      expect(isKnownTimeZone(timeZone)).toBe(false);
      expect(() => settings.change({ name: null, timeZone })).toThrow(InvalidFamilySettingError);
      expect(settings.current().timeZone).toBe("Europe/Warsaw");
    },
  );

  it("reads a time zone cleared in the database as the server's again", () => {
    settings.change({ name: "Kowalscy", timeZone: "Asia/Tokyo" });
    database.sqlite.prepare("UPDATE families SET time_zone = NULL").run();
    expect(settings.current()).toEqual({ name: "Kowalscy", timeZone: serverTimeZone() });
  });
});
