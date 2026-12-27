import type { SharingPeriod, SharingPeriodChanges } from "../domain/sharing-periods.ts";
import type { SharingInterval, SharingSettings, TemporaryShare } from "../domain/who-sees-whom.ts";

/**
 * The members' sharing settings: `location_sharing` with `location_sharing_choices`. A member with
 * no row has the defaults.
 */
export interface SharingSettingsRepository {
  /** The member's settings, or undefined while they have none stored. */
  find(familyId: string, memberId: string): SharingSettings | undefined;
  /** Every stored member's settings in the family. */
  list(familyId: string): readonly SharingSettings[];
  /** Writes the member's settings whole, their choices included. */
  save(familyId: string, settings: SharingSettings): void;
}

/** The members' "Share my location for a while": `location_temporary_shares`. */
export interface TemporaryShareRepository {
  /** The member's temporary shares, oldest first. */
  listOf(familyId: string, memberId: string): readonly TemporaryShare[];
  /** Every temporary share in the family. */
  list(familyId: string): readonly TemporaryShare[];
  add(familyId: string, share: TemporaryShare): void;
  /** Deletes the share; false when there was none with that id. */
  delete(familyId: string, shareId: string): boolean;
  /** Deletes the member's shares that ended at or before `now`. */
  deleteEnded(familyId: string, memberId: string, now: Date): void;
}

/** A stretch of time one viewer saw the member. */
export interface ViewerInterval extends SharingInterval {
  readonly viewerId: string;
}

/** When each member shared with each viewer: `location_sharing_periods`. */
export interface SharingPeriodRepository {
  /** The member's periods, as sharer, that last at `now` or are still to come. */
  listCurrentAndComing(familyId: string, memberId: string, now: Date): readonly SharingPeriod[];
  /** Applies the planned writes to the member's periods. */
  apply(familyId: string, memberId: string, changes: SharingPeriodChanges): void;
  /** When the member shared with the viewer, in periods that overlap `from` up to before `to`. */
  listBetween(
    familyId: string,
    memberId: string,
    viewerId: string,
    from: Date,
    to: Date,
  ): readonly SharingInterval[];
  /** When the member shared with anyone, in periods that overlap `from` up to before `to`. */
  listWithAnyoneBetween(
    familyId: string,
    memberId: string,
    from: Date,
    to: Date,
  ): readonly ViewerInterval[];
  /** Deletes the family's periods that ended before `before`. */
  deleteEndedBefore(familyId: string, before: Date): void;
}
