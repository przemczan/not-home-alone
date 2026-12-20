import type { Place } from "./place-names.ts";

/**
 * A check-in (docs/location/spec.md#features): one of the app's fixed texts, sent with the
 * sender's position to the members they pick, and perhaps posted to the family chat. Location
 * stores nothing of it.
 */

/** Where the sender was, as its readers see it named (docs/location/maps.md#place-names). */
export type CheckInPlace =
  | { readonly kind: "place"; readonly place: Place }
  /** Near a road or area of the map file, as one line: "Marszałkowska, Śródmieście". */
  | { readonly kind: "near"; readonly near: string }
  | { readonly kind: "unnamed" };

/** The position the phone took for the check-in. */
export interface CheckInPosition {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracyM: number;
  readonly recordedAt: Date;
}

/** A near name's road and area as one line; undefined when it names neither. */
export function nearLine(near: {
  readonly road: string | null;
  readonly area: string | null;
}): string | undefined {
  const line = [near.road, near.area].filter((part) => part !== null && part !== "").join(", ");
  return line === "" ? undefined : line;
}
