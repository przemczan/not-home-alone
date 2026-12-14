/** Above this many, a count badge shows "99+", so it stays small. */
const MOST_SHOWN = 99;

/** An unread count as its badge shows it: the number, or "99+" above 99. */
export function shownCount(count: number): string {
  return count > MOST_SHOWN ? `${String(MOST_SHOWN)}+` : String(count);
}
