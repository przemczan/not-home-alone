/** Names for a position outside the family's places (docs/location/maps.md#place-names). */

export interface NearName {
  readonly road: string | null;
  readonly area: string | null;
}

/** Names the road and area a point lies near, from the map file; undefined when it can't. */
export interface NearNames {
  near(point: {
    readonly latitude: number;
    readonly longitude: number;
  }): Promise<NearName | undefined>;
}
