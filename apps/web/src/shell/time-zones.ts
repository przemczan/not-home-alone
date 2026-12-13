import type { SelectOption } from "@nothomealone/design-system";

/**
 * The time zones to choose the family's from: every one the browser knows, and UTC, which some
 * browsers leave out. `current` is kept even when the browser doesn't know it, so a select never
 * shows a value that isn't one of its options.
 */
export function timeZoneOptions(current: string): SelectOption[] {
  const zones = new Set(Intl.supportedValuesOf("timeZone"));
  zones.add("UTC");
  if (current !== "") zones.add(current);
  return [...zones]
    .toSorted((a, b) => a.localeCompare(b))
    .map((zone) => ({ value: zone, label: zone.replaceAll("_", " ") }));
}
