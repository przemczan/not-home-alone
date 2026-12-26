import type { EventFields } from "../domain/event.ts";
import { instantOf, localOf } from "../domain/event-time.ts";

/**
 * An event's times on the family's clock, as an assistant reads them, whatever zone the event keeps
 * them in. An all-day event has other names for its days, so its last isn't taken for the day after.
 */
export type FamilyTimes =
  | { readonly start: string; readonly end: string }
  | { readonly firstDay: string; readonly lastDay: string };

export function familyTimesOf(
  {
    allDay,
    startLocal,
    endLocal,
    timeZone,
  }: Pick<EventFields, "allDay" | "startLocal" | "endLocal" | "timeZone">,
  familyZone: string,
): FamilyTimes {
  if (allDay) return { firstDay: startLocal, lastDay: endLocal };
  const onFamilyClock = (local: string): string =>
    localOf(instantOf(local, timeZone ?? familyZone), familyZone);
  return { start: onFamilyClock(startLocal), end: onFamilyClock(endLocal) };
}
