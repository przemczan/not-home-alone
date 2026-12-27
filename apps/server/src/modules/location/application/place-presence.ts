import { staysInside, type PlaceTransitionKind } from "../domain/place-presence.ts";
import type { Place } from "../domain/place-names.ts";
import type { StoredPlace } from "../domain/places.ts";
import type { Position } from "../domain/positions.ts";
import { followTrack, type TrackStep } from "../domain/reminders.ts";
import type {
  PlaceAlertRepository,
  PlacePresenceRepository,
  PlaceRepository,
  Presence,
} from "../ports/place-repository.ts";
import type { PositionRepository } from "../ports/position-repository.ts";

/** An arrival at a place or a leave of it. */
export interface PlaceTransition {
  readonly kind: PlaceTransitionKind;
  readonly place: StoredPlace;
  /** The time of the position that made it. */
  readonly at: Date;
}

/** An arrival or a leave, with the members to tell of it. */
export interface PlaceAlertToTell extends PlaceTransition {
  readonly recipientIds: readonly string[];
}

/** Every arrival and leave of the steps, oldest first, whether or not anyone is told of it. */
export function transitionsOf(steps: readonly TrackStep[]): readonly PlaceTransition[] {
  return steps.flatMap(({ arrived, left, recordedAt: at }) => [
    ...arrived.map((place) => ({ kind: "arrived" as const, place, at })),
    ...left.map((place) => ({ kind: "left" as const, place, at })),
  ]);
}

/**
 * Keeps which places each member is inside in step with their newest position
 * (docs/location/places.md, location 0009), inside the caller's transaction.
 */
export class PlacePresence {
  readonly #places: PlaceRepository;
  readonly #alerts: PlaceAlertRepository;
  readonly #presence: PlacePresenceRepository;
  readonly #positions: PositionRepository;

  constructor(dependencies: {
    readonly places: PlaceRepository;
    readonly alerts: PlaceAlertRepository;
    readonly presence: PlacePresenceRepository;
    readonly positions: PositionRepository;
  }) {
    this.#places = dependencies.places;
    this.#alerts = dependencies.alerts;
    this.#presence = dependencies.presence;
    this.#positions = dependencies.positions;
  }

  /**
   * Checks the member's new positions, oldest taken first, against the family's places, stores
   * where they are after the last, and answers the steps they made, every arrival and leave in
   * them. `previousAt` is when the newest position before them was taken, null for none.
   */
  follow(
    familyId: string,
    memberId: string,
    fixes: readonly Position[],
    previousAt: Date | null,
  ): readonly TrackStep[] {
    if (fixes.length === 0) return [];
    const before = new Map(
      this.#presence.of(familyId, memberId).map((each) => [each.placeId, each.since]),
    );
    const { inside, steps } = followTrack(
      new Set(before.keys()),
      previousAt,
      fixes,
      this.#places.list(familyId),
    );
    const since = new Map(before);
    for (const step of steps) {
      for (const place of step.arrived) since.set(place.id, step.recordedAt);
    }
    this.#presence.replaceOf(
      familyId,
      memberId,
      [...since]
        .filter(([placeId]) => inside.has(placeId))
        .map(([placeId, at]) => ({ memberId, placeId, since: at })),
    );
    return steps;
  }

  /**
   * The transitions with the members to tell: those whose alert asks for it and to whom the member
   * shows now, `viewerIds`. One with nobody to tell is left out.
   */
  alertsOf(
    familyId: string,
    memberId: string,
    transitions: readonly PlaceTransition[],
    viewerIds: ReadonlySet<string>,
  ): readonly PlaceAlertToTell[] {
    if (transitions.length === 0) return [];
    const alerts = this.#alerts.about(familyId, memberId);
    return transitions
      .map((transition) => ({
        ...transition,
        recipientIds: alerts
          .filter(
            (alert) =>
              alert.placeId === transition.place.id &&
              (transition.kind === "arrived" ? alert.onArrive : alert.onLeave) &&
              viewerIds.has(alert.recipientId),
          )
          .map((alert) => alert.recipientId),
      }))
      .filter((alert) => alert.recipientIds.length > 0);
  }

  /**
   * Sets who is inside the place from each member's newest position, without alerts, for a place
   * just added or whose pin or radius changed: someone already at home when "Home" is added isn't
   * told they arrived with their next position.
   */
  settle(familyId: string, place: Place): void {
    const before = new Map(
      this.#presence.inPlace(familyId, place.id).map((each) => [each.memberId, each.since]),
    );
    const after: Presence[] = [];
    for (const latest of this.#positions.listLatest(familyId)) {
      const since = before.get(latest.memberId);
      if (!staysInside(since !== undefined, latest, place)) continue;
      after.push({
        memberId: latest.memberId,
        placeId: place.id,
        since: since ?? latest.recordedAt,
      });
    }
    this.#presence.replaceInPlace(familyId, place.id, after);
  }
}
