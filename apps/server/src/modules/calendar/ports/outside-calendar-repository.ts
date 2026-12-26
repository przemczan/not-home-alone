import type { OutsideCalendar } from "../domain/outside-calendar.ts";
import type { OutsideOccurrence } from "./outside-file-reader.ts";

/** An occurrence as kept, until its calendar's next good refresh replaces it. */
export type StoredOutsideOccurrence = OutsideOccurrence & {
  readonly id: string;
  readonly calendarId: string;
};

/** What a caller may change of a kept calendar; a field left out stays. */
export type OutsideCalendarChanges = Partial<Omit<OutsideCalendar, "id" | "familyId" | "ownerId">>;

/** The families' outside calendars, their occurrences and who hides them. */
export interface OutsideCalendarRepository {
  /** Every calendar of the family, private ones too, in no particular order. */
  list(familyId: string): readonly OutsideCalendar[];
  /** Every family's calendars, the longest without a refresh first. */
  listAll(): readonly OutsideCalendar[];
  find(familyId: string, id: string): OutsideCalendar | undefined;
  add(calendar: OutsideCalendar): void;
  update(familyId: string, id: string, changes: OutsideCalendarChanges): void;
  /** Deletes the calendar, its occurrences and everyone's hiding it. */
  delete(familyId: string, id: string): void;
  /** Puts these in place of all the calendar's occurrences; run in a transaction. */
  replaceOccurrences(
    familyId: string,
    calendarId: string,
    occurrences: readonly OutsideOccurrence[],
  ): void;
  /**
   * The calendars' occurrences that may touch the moments; an all-day one is found by the days of
   * any zone, so the caller checks each exactly.
   */
  occurrencesNear(
    familyId: string,
    calendarIds: readonly string[],
    range: { readonly from: Date; readonly to: Date },
  ): readonly StoredOutsideOccurrence[];
  /** The occurrence with the id, if it is one of these calendars'. */
  findOccurrence(
    familyId: string,
    calendarIds: readonly string[],
    id: string,
  ): StoredOutsideOccurrence | undefined;
  /** As `occurrencesNear`, of one calendar: the first `limit` by start. */
  nextOccurrences(
    familyId: string,
    calendarId: string,
    range: { readonly from: Date; readonly to: Date },
    limit: number,
  ): readonly StoredOutsideOccurrence[];
  /** The ids of the calendars the member hides. */
  hiddenBy(familyId: string, memberId: string): ReadonlySet<string>;
  setHidden(familyId: string, memberId: string, calendarId: string, hidden: boolean): void;
}
