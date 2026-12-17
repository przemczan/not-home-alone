/**
 * The app's path of an event: its series, by the event's id, which opens its first occurrence left.
 * A reminder adds `?at=` for its own occurrence; a link to the event never does, so it survives a
 * changed or deleted occurrence.
 */
export function eventPath(eventId: string): string {
  return `/calendar/events/${encodeURIComponent(eventId)}`;
}
