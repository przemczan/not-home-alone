import { CALENDAR_MODULE_KEY } from "@nothomealone/contracts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The calendar screen. */
export const calendarPath: string = `/${CALENDAR_MODULE_KEY}`;

/** The screen that makes an event. */
export const newEventPath: string = `${calendarPath}/new`;

/**
 * One event's screen, at an occurrence of a repeating one (`?at=<occurrence key>`), as `Link` and
 * `navigate` take their `href`: their `search` types know the platform's routes alone, so the
 * search goes in the address, and the route's `validateSearch` reads it back.
 */
export function eventPath(eventId: string, occurrence?: string | null): string {
  const path = `${calendarPath}/events/${encodeURIComponent(eventId)}`;
  if (occurrence === undefined || occurrence === null) return path;
  return `${path}?${new URLSearchParams({ at: occurrence }).toString()}`;
}

/** What an event's screen reads of its address: the occurrence shown, by its key. */
export interface EventSearch {
  readonly at?: string;
}

/** Reads `?at=`; anything but a date or a date and time is left out, so the first occurrence shows. */
export function validateEventSearch(search: Record<string, unknown>): EventSearch {
  const at = search["at"];
  return typeof at === "string" && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(at) ? { at } : {};
}
