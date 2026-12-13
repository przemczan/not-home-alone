import { FAMILY_NAME_MAX_LENGTH } from "@nothomealone/contracts";
import { eq } from "drizzle-orm";
import type { Db } from "./database/open.ts";
import { families } from "./database/schema.ts";

/**
 * The family's name (docs/product/decisions/0016-family-name.md) and time zone
 * (docs/accounts-and-access/decisions/0021-family-time-zone.md).
 */
export interface FamilyValues {
  /** Null when the family has none, and the app shows "NotHomeAlone". */
  readonly name: string | null;
  /** An IANA time zone, such as `Europe/Warsaw`. */
  readonly timeZone: string;
}

/** Thrown for a name longer than allowed, or a time zone the server doesn't know. */
export class InvalidFamilySettingError extends Error {
  override readonly name = "InvalidFamilySettingError";
}

/** The time zone the server runs in, which a family that never set one has. */
export function serverTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Whether the server knows the time zone; `UTC` is valid though some runtimes don't list it. */
export function isKnownTimeZone(timeZone: string): boolean {
  return timeZone === "UTC" || Intl.supportedValuesOf("timeZone").includes(timeZone);
}

export interface FamilySettingsDependencies {
  readonly db: Db;
  /** The instance's family, whose settings these are. */
  readonly familyId: string;
}

/**
 * The family's name and time zone, kept on its `families` row and read from the database on every
 * call, so a change shows at the next request with no restart.
 */
export class FamilySettings {
  readonly #db: Db;
  readonly #familyId: string;

  constructor(dependencies: FamilySettingsDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
  }

  current(): FamilyValues {
    const row = this.#db
      .select({ name: families.name, timeZone: families.timeZone })
      .from(families)
      .where(eq(families.id, this.#familyId))
      .get();
    if (row === undefined) throw new Error("The instance's family is missing");
    return { name: row.name, timeZone: row.timeZone ?? serverTimeZone() };
  }

  /**
   * Saves both values, a name that is empty or only spaces as none; inside a transaction, it is
   * part of it. Answers the values now.
   */
  change(values: FamilyValues): FamilyValues {
    const settings = validFamilyValues(values);
    this.#db.update(families).set(settings).where(eq(families.id, this.#familyId)).run();
    return settings;
  }

  serverTimeZone(): string {
    return serverTimeZone();
  }

  isKnownTimeZone(timeZone: string): boolean {
    return isKnownTimeZone(timeZone);
  }
}

function validFamilyValues(values: FamilyValues): FamilyValues {
  const name = values.name?.trim() ?? "";
  if (name.length > FAMILY_NAME_MAX_LENGTH) {
    throw new InvalidFamilySettingError(
      `The family name has at most ${FAMILY_NAME_MAX_LENGTH} characters`,
    );
  }
  if (!isKnownTimeZone(values.timeZone)) {
    throw new InvalidFamilySettingError(`${values.timeZone} isn't a time zone the server knows`);
  }
  return { name: name === "" ? null : name, timeZone: values.timeZone };
}
