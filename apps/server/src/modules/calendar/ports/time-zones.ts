/** The time zones the calendar reads, inside the caller's transaction. */
export interface TimeZones {
  /** The family's IANA time zone: a timed event's by default, and the days a range is cut in. */
  family(): string;
}
