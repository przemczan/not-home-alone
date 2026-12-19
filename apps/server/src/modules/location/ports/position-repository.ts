import type { HostedMap } from "../domain/hosted-maps.ts";
import type { Place } from "../domain/place-names.ts";
import type { PhoneStateReport, Position } from "../domain/positions.ts";

/** The history, `location_positions`, and each member's newest position, `location_latest`. */
export interface PositionRepository {
  /** Stores the positions whose ids aren't stored yet; one already stored is left as it is. */
  addNew(familyId: string, positions: readonly Position[]): void;
  /** The member's newest position, kept past the history; undefined before their first. */
  latestOf(familyId: string, memberId: string): Position | undefined;
  /** Every member's newest position in the family. */
  listLatest(familyId: string): readonly Position[];
  /** Makes the position the member's newest. */
  saveLatest(familyId: string, position: Position): void;
  /** The member's positions taken from `from` up to before `to`, oldest first. */
  listBetween(familyId: string, memberId: string, from: Date, to: Date): readonly Position[];
  /** Deletes all of the member's positions, the newest included. */
  deleteAllOf(familyId: string, memberId: string): void;
  /** Deletes the family's positions taken before `before`; the newest ones stay. */
  deleteTakenBefore(familyId: string, before: Date): void;
}

/** What each member's phone last reported of its own location, on `location_sharing`. */
export interface PhoneStateRepository {
  /** The member's report, or null while their phone reported none. */
  find(familyId: string, memberId: string): PhoneStateReport | null;
  /** Every member's report in the family, by member id. */
  list(familyId: string): ReadonlyMap<string, PhoneStateReport>;
  save(familyId: string, memberId: string, report: PhoneStateReport): void;
}

/** The family's places, as place names read them: `location_places`. */
export interface PlaceRepository {
  list(familyId: string): readonly Place[];
}

/** The family's settings set by admins: `location_settings`. */
export interface LocationSettingsRepository {
  /** How many days of history the family keeps; 7 while an admin set none. */
  historyDays(familyId: string): number;
  /** The hosted map an admin switched to; the map file, no key and no Google Maps while none. */
  hostedMap(familyId: string): HostedMap;
  /** Sets the history kept and the hosted map, as an admin changed them. */
  change(familyId: string, change: LocationSettingsChange): void;
}

/** The settings an admin changes (docs/location/api.md#routes). */
export interface LocationSettingsChange {
  readonly historyDays: number;
  readonly hostedMap: HostedMap;
}

/** The instance's families, for work outside a request. */
export interface Families {
  /** Every family's id. */
  ids(): readonly string[];
  /** The member's family, or undefined for an unknown member. */
  familyOf(memberId: string): string | undefined;
}
