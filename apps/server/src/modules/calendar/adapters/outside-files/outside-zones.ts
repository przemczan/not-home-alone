import { Temporal } from "temporal-polyfill";
import { isTimeZone } from "../../domain/event-time.ts";
import { fileTimeZone } from "./file-time-zone.ts";
import { textOf, type IcalComponent } from "./ical-components.ts";
import type { OutsideZone } from "./outside-zone.ts";
import { ianaZoneOfWindows } from "./windows-zones.ts";

export type ZoneFinder = (timeZoneId: string) => OutsideZone;

export function ianaZone(timeZone: string): OutsideZone {
  return {
    momentOf: (wallClock) => wallClock.toZonedDateTime(timeZone).epochMilliseconds,
    wallClockAt: (moment) =>
      Temporal.Instant.fromEpochMilliseconds(moment).toZonedDateTimeISO(timeZone).toPlainDateTime(),
  };
}

export const UTC_ZONE = ianaZone("UTC");

/**
 * Finds a calendar's zones by TZID: an IANA name, a Windows name, or else the offsets of the
 * calendar's own VTIMEZONE, worked out up to `horizon`. Throws for a zone none of them gives, so no
 * event is shown at a guessed time.
 */
export function zonesOf(calendar: IcalComponent, horizon: number): ZoneFinder {
  const found = new Map<string, OutsideZone | undefined>();
  return (timeZoneId) => {
    if (!found.has(timeZoneId)) found.set(timeZoneId, findZone(calendar, timeZoneId, horizon));
    const zone = found.get(timeZoneId);
    if (zone === undefined) throw new RangeError("Unknown time zone");
    return zone;
  };
}

function findZone(
  calendar: IcalComponent,
  timeZoneId: string,
  horizon: number,
): OutsideZone | undefined {
  const known = ianaNameOf(timeZoneId) ?? ianaZoneOfWindows(timeZoneId);
  if (known !== undefined) return ianaZone(known);
  try {
    const definition = calendar.children.find(
      (one) => one.name === "VTIMEZONE" && textOf(one, "TZID") === timeZoneId,
    );
    return definition === undefined ? undefined : fileTimeZone(definition, horizon);
  } catch {
    return undefined;
  }
}

/** The name itself, or the one after a vendor's prefix, as in `/mozilla.org/20050126_1/Europe/Warsaw`. */
function ianaNameOf(timeZoneId: string): string | undefined {
  if (!timeZoneId.startsWith("/")) return isTimeZone(timeZoneId) ? timeZoneId : undefined;
  const segments = timeZoneId.split("/").slice(1);
  return segments.map((_, index) => segments.slice(index).join("/")).find(isTimeZone);
}
