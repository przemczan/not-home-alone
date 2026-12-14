/** The family's wall clock, which a recurring task's next due date is counted on. */
export interface FamilyCalendar {
  /** Today's date, `YYYY-MM-DD`, in the family's time zone; read inside the caller's transaction. */
  today(): string;
}
