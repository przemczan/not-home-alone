/** The time zones the calendar reads, inside the caller's transaction. */
export interface TimeZones {
  /** The family's IANA time zone: a timed event's by default, and the days a range is cut in. */
  family(): string;
  /**
   * The member's own IANA time zone, otherwise the family's: the wall clock their all-day and
   * birthday reminders fire on (docs/calendar/decisions/0011-reminders-as-built.md).
   */
  ofMember(memberId: string): string;
}
