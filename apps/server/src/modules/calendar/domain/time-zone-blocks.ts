import { tzlib_get_ical_block, tzlib_get_timezones } from "timezones-ical-library";
import { component, unfoldLines } from "./ical-writer.ts";

// The feed's VTIMEZONE blocks come from timezones-ical-library, which turns the tz database into
// RFC 5545 rules: a repeat that never ends needs each zone's rule for daylight saving, not a list
// of changes that stops some year. The library is pure data, as rrule-temporal is to recurrence.ts.

/** Every zone the library has a block for, its own aliases included. */
let knownZones: ReadonlySet<string> | undefined;

/**
 * The zone's VTIMEZONE as unfolded content lines, BEGIN to END, or undefined for a zone the library
 * lacks. The library answers an alias with its zone's block, such as `Etc/UTC` for `UTC`; the
 * block's TZID is the name asked for, so it matches the TZID of the events' times.
 */
export function timeZoneBlock(timeZone: string): string[] | undefined {
  // The library logs to the console for a zone it lacks; asking its list first keeps that quiet.
  if (!zonesOfLibrary().has(timeZone)) return undefined;
  const answer = tzlib_get_ical_block(timeZone);
  const block = Array.isArray(answer) ? answer[0] : undefined;
  if (block === undefined || block === "") return undefined;
  const lines = unfoldLines(block);
  if (lines[0] !== "BEGIN:VTIMEZONE" || lines.at(-1) !== "END:VTIMEZONE") return undefined;
  return component(
    "VTIMEZONE",
    lines.slice(1, -1).map((line) => named(line, timeZone)),
  );
}

function zonesOfLibrary(): ReadonlySet<string> {
  if (knownZones === undefined) {
    const zones = tzlib_get_timezones();
    knownZones = new Set(Array.isArray(zones) ? zones : []);
  }
  return knownZones;
}

/** The block's lines that name its zone name the zone asked for. */
function named(line: string, timeZone: string): string {
  if (line.startsWith("TZID:")) return `TZID:${timeZone}`;
  if (line.startsWith("X-LIC-LOCATION:")) return `X-LIC-LOCATION:${timeZone}`;
  return line;
}
