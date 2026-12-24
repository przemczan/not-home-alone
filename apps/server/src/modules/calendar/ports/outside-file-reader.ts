/** An outside event's texts, each cut to the calendar's own limit; its occurrences share them. */
export interface OutsideTexts {
  /** Empty when the event has none. */
  readonly title: string;
  readonly place: string;
  readonly description: string;
}

/** When an outside occurrence is: whole days, from the first to the last, or two moments. */
export type OutsideTimes =
  | { readonly allDay: true; readonly startDate: string; readonly endDate: string }
  | { readonly allDay: false; readonly startsAt: Date; readonly endsAt: Date };

/** One occurrence of an outside calendar's event, as its file gives it. */
export type OutsideOccurrence = OutsideTimes & { readonly texts: OutsideTexts };

export interface OutsideFileReading {
  /** The zone events that name none are in. */
  readonly familyTimeZone: string;
  /** Only the occurrences that overlap these moments; all-day ones are placed on UTC's days. */
  readonly from: Date;
  readonly to: Date;
}

export type OutsideFileFailure =
  | "not-a-calendar"
  | "too-many-events"
  | "too-many-occurrences"
  | "reading-timed-out"
  | "reading-failed";

export type OutsideFile =
  | {
      readonly kind: "read";
      readonly occurrences: readonly OutsideOccurrence[];
      /** How many events couldn't be read, so they are left out. */
      readonly skipped: number;
    }
  | { readonly kind: "failed"; readonly reason: OutsideFileFailure };

/**
 * Reads an iCal file and works out its occurrences, away from the server's own thread and within
 * a time limit (docs/calendar/decisions/0014-outside-calendars.md).
 */
export interface OutsideFileReader {
  /** Never rejects: a failure is a result. The caller asks for one file at a time. */
  read(file: Uint8Array, reading: OutsideFileReading): Promise<OutsideFile>;
}
