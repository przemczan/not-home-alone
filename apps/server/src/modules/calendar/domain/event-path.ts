/**
 * The app's path of an event: its series, by the event's id, which opens its first occurrence left.
 * A reminder adds `?at=` for its own occurrence; a link to the event never does, so it survives a
 * changed or deleted occurrence.
 */
export function eventPath(eventId: string): string {
  return `/calendar/events/${encodeURIComponent(eventId)}`;
}

/** The screen of an event's occurrence: `?at=` its key, null for an event that doesn't repeat. */
export function occurrencePath(eventId: string, key: string | null): string {
  const path = eventPath(eventId);
  return key === null ? path : `${path}?at=${encodeURIComponent(key)}`;
}

/** The calendar on the day, `YYYY-MM-DD`: where an outside event, which has no screen, is seen. */
export function dayPath(date: string): string {
  return `/calendar?view=day&date=${date}`;
}
