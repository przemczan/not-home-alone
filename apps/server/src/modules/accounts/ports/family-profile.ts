/** The family's name and time zone, as accounts shows and sets them. */
export interface FamilyDetails {
  /** Null when the family has none. */
  readonly name: string | null;
  /** An IANA time zone, such as `Europe/Warsaw`. */
  readonly timeZone: string;
}

/**
 * The instance's family's name and time zone (docs/product/decisions/0016-family-name.md,
 * docs/accounts-and-access/decisions/0021-family-time-zone.md), kept by the platform: shown to
 * signed-in members and on set-up and invitation pages, and first given by the first admin.
 */
export interface FamilyProfile {
  current(): FamilyDetails;
  /** Saves both; inside a transaction, it is part of it. A name that is only spaces means none. */
  change(details: FamilyDetails): FamilyDetails;
  /** The time zone the server runs in, offered to the first admin. */
  serverTimeZone(): string;
  isKnownTimeZone(timeZone: string): boolean;
}
