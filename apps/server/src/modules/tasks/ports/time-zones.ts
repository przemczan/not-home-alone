/** The time zones reminders are worked out in, read inside the caller's transaction. */
export interface TimeZones {
  /** The family's IANA time zone, which due times are on. */
  family(): string;
  /** The member's own IANA time zone, otherwise the family's. */
  ofMember(memberId: string): string;
}
