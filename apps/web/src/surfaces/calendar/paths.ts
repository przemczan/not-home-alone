import {
  CALENDAR_MODULE_KEY,
  EVENT_TITLE_MAX_LENGTH,
  eventCategories,
  type EventCategory,
} from "@nothomealone/contracts";
import type { NewEventPrefill, NewEventTarget } from "../../shell/surfaces.ts";

// Plain strings: the router's types know the platform's routes alone (src/router.tsx), so a
// surface's own paths can't be checked at build time anyway.

/** The calendar screen. */
export const calendarPath: string = `/${CALENDAR_MODULE_KEY}`;

/** The screen that makes an event. */
export const newEventPath: string = `${calendarPath}/new`;

/** The screen listing the birthdays of the next 12 months. */
export const birthdaysPath: string = `${calendarPath}/birthdays`;

/** The calendar's settings: the phone calendar feed. */
export const calendarSettingsPath: string = `${calendarPath}/settings`;

/** The screen that makes a birthday: a new event of the Birthday category. */
export const newBirthdayHref: string = `${newEventPath}?category=birthday`;

/** A member's own page, which a profile birthday opens. */
export function memberPath(memberId: string): string {
  return `/members/${encodeURIComponent(memberId)}`;
}

/**
 * Where a new event starts, picked on the calendar, on the family's wall clock: `?start=` a date
 * and time, or `?date=` a day for an all-day event; and `?category=` the category it starts in.
 */
export interface NewEventSearch {
  /** `YYYY-MM-DDTHH:mm`. */
  readonly start?: string;
  /** `YYYY-MM-DD`; given without `start`. */
  readonly date?: string;
  readonly category?: EventCategory;
}

/** The screen that makes an event starting where it was picked. */
export function newEventHref({ start, date }: NewEventSearch): string {
  if (start !== undefined) return `${newEventPath}?${new URLSearchParams({ start }).toString()}`;
  if (date !== undefined) return `${newEventPath}?${new URLSearchParams({ date }).toString()}`;
  return newEventPath;
}

/** The screen that makes an event, filled in for another module through the shell's `newEvent`. */
export function newEventTarget({ title, start }: NewEventPrefill): NewEventTarget {
  return {
    href: newEventHref(start.includes("T") ? { start } : { date: start }),
    state: { newEventTitle: title },
  };
}

/** The title a history entry gives a new event, cut to its limit; empty for anything but text. */
export function newEventTitleOf(state: unknown): string {
  if (typeof state !== "object" || state === null || !("newEventTitle" in state)) return "";
  const title = state.newEventTitle;
  return typeof title === "string" ? title.slice(0, EVENT_TITLE_MAX_LENGTH) : "";
}

/**
 * Reads `?start=` or `?date=`, and `?category=`; anything else is left out, so the form starts at
 * its own time and category.
 */
export function validateNewEventSearch(search: Record<string, unknown>): NewEventSearch {
  const found = eventCategories.find((category) => category === search["category"]);
  const category = found === undefined ? {} : { category: found };
  const start = search["start"];
  if (typeof start === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(start)) {
    return { start, ...category };
  }
  const date = search["date"];
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return { date, ...category };
  return category;
}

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
