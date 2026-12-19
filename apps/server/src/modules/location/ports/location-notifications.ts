/** A change of a Child's "Decides about their own location", by a Parent. */
export interface ControlChange {
  readonly parentId: string;
  readonly parentName: string;
  readonly childId: string;
  readonly childName: string;
  /** The family's other Parents, who are told. */
  readonly otherParentIds: readonly string[];
}

/** The module's notifications (docs/location/spec.md#notifications). */
export interface LocationNotifications {
  /** Tells the other Parents that the Parent let the Child decide about their own location. */
  controlHandedOver(change: ControlChange): Promise<void>;
  /** Tells the other Parents, and the Child in their own words, that the Parent took it back. */
  controlTakenBack(change: ControlChange): Promise<void>;
}
