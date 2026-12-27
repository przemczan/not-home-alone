import { CalendarActionNotAllowed, CalendarEventNotFound } from "../domain/errors.ts";
import type { EventSeries } from "../domain/event.ts";
import { maySee } from "../domain/event-permissions.ts";
import type { EventRepository } from "../ports/event-repository.ts";
import type { Viewer } from "./actor.ts";

/**
 * The event, if the viewer sees it. Throws `CalendarEventNotFound` for an event of another family
 * and for another member's private event alike, so neither tells that it exists.
 */
export function visibleEvent(
  events: Pick<EventRepository, "find">,
  viewer: Viewer,
  eventId: string,
): EventSeries {
  const series = events.find(viewer.familyId, eventId);
  if (series === undefined || !maySee(viewer, series.event)) throw new CalendarEventNotFound();
  return series;
}

/** Throws `CalendarActionNotAllowed` unless the rule allowed it. */
export function requireAllowed(allowed: boolean, action: string): void {
  if (!allowed) throw new CalendarActionNotAllowed(action);
}
