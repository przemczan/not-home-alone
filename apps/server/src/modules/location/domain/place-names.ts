/** A position's place name from the family's places (docs/location/maps.md#place-names). */

/** The mean Earth radius, in metres, which the haversine distance uses. */
const EARTH_RADIUS_M = 6_371_008.8;

export interface Place {
  readonly id: string;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusM: number;
}

export interface Point {
  readonly latitude: number;
  readonly longitude: number;
}

/** The place the point lies in, the nearest one's centre when places overlap; undefined for none. */
export function placeContaining(point: Point, places: readonly Place[]): Place | undefined {
  let found: { readonly place: Place; readonly distanceM: number } | undefined;
  for (const place of places) {
    const distanceM = distanceInMetres(point, place);
    if (distanceM > place.radiusM) continue;
    if (found === undefined || distanceM < found.distanceM) found = { place, distanceM };
  }
  return found?.place;
}

/** The great-circle distance between two points, by the haversine formula. */
export function distanceInMetres(a: Point, b: Point): number {
  const latitudeDelta = toRadians(b.latitude - a.latitude);
  const longitudeDelta = toRadians(b.longitude - a.longitude);
  const h =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}
