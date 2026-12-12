import { eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { fileSettings } from "../database/schema.ts";

const MEGABYTE = 1024 * 1024;
const GIGABYTE = 1024 * MEGABYTE;

/** The family's limits on uploads (docs/chat/decisions/0003-file-size-and-free-space-reserve.md). */
export interface FileSettingsValues {
  /** The largest file a member may upload, in bytes. */
  readonly sizeLimitBytes: number;
  /** The free space uploads must leave on the data volume for the database and backups, in bytes. */
  readonly freeSpaceReserveBytes: number;
}

/** The settings of a family that never changed them: 100 MB per file and a 2 GB reserve. */
export const DEFAULT_FILE_SETTINGS: FileSettingsValues = {
  sizeLimitBytes: 100 * MEGABYTE,
  freeSpaceReserveBytes: 2 * GIGABYTE,
};

/** Thrown for a setting that isn't a positive whole number of bytes. */
export class InvalidFileSettingError extends Error {
  override readonly name = "InvalidFileSettingError";
}

export interface FileSettingsDependencies {
  readonly db: Db;
  /** The instance's family, whose settings these are. */
  readonly familyId: string;
  readonly clock: Clock;
}

/**
 * The family's file settings, read from the database on every call so a change applies to the next
 * upload with no restart. No saved row means {@link DEFAULT_FILE_SETTINGS}.
 */
export class FileSettings {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;

  constructor(dependencies: FileSettingsDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
  }

  current(): FileSettingsValues {
    const row = this.#db
      .select({
        sizeLimitBytes: fileSettings.sizeLimitBytes,
        freeSpaceReserveBytes: fileSettings.freeSpaceReserveBytes,
      })
      .from(fileSettings)
      .where(eq(fileSettings.familyId, this.#familyId))
      .get();
    return row ?? DEFAULT_FILE_SETTINGS;
  }

  /** Saves the given settings, keeping the others as they are; answers the settings now. */
  change(changes: Partial<FileSettingsValues>, byMemberId: string): FileSettingsValues {
    for (const [name, value] of Object.entries(changes)) {
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new InvalidFileSettingError(`${name} must be a positive whole number of bytes`);
      }
    }
    const settings = { ...this.current(), ...changes };
    const changedAt = this.#clock.now();
    this.#db
      .insert(fileSettings)
      .values({ familyId: this.#familyId, ...settings, changedAt, changedByMemberId: byMemberId })
      .onConflictDoUpdate({
        target: fileSettings.familyId,
        set: { ...settings, changedAt, changedByMemberId: byMemberId },
      })
      .run();
    return settings;
  }
}
