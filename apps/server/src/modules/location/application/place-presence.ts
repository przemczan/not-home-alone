import { presenceAfter, staysInside, type PlaceTransitionKind } from "../domain/place-presence.ts";
import type { Place } from "../domain/place-names.ts";
import type { StoredPlace } from "../domain/places.ts";
import type { Position } from "../domain/positions.ts";
import type {
  PlaceAlertRepository,
  PlacePresenceRepository,
  PlaceRepository,
  Presence,
} from "../ports/place-repository.ts";
import type { PositionRepository } from "../ports/position-repository.ts";

/** An arrival or a leave, with the members to tell of it. */
export interface PlaceTransition {
  readonly kind: PlaceTransitionKind;
  readonly place: StoredPlace;
  /** The time of the position that made it. */
  readonly at: Date;
  readonly recipientIds: readonly string[];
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
   * where they are after the last, and answers each arrival and leave, oldest first, with the
   * members to tell: those whose alert asks for it and to whom the member shows now, `viewerIds`.
   */
  follow(
    familyId: string,
    memberId: string,
    fixes: readonly Position[],
    viewerIds: ReadonlySet<string>,
  ): readonly PlaceTransition[] {
    if (fixes.length === 0) return [];
    const places = this.#places.list(familyId);
    let insideSince = new Map(
      this.#presence.of(familyId, memberId).map((each) => [each.placeId, each.since]),
    );
    const changes: Omit<PlaceTransition, "recipientIds">[] = [];
    for (const fix of fixes) {
      const step = presenceAfter(new Set(insideSince.keys()), fix, places);
      changes.push(
        ...step.arrived.map((place) => ({ kind: "arrived" as const, place, at: fix.recordedAt })),
        ...step.left.map((place) => ({ kind: "left" as const, place, at: fix.recordedAt })),
      );
      insideSince = new Map(
        [...step.inside].map((placeId) => [placeId, insideSince.get(placeId) ?? fix.recordedAt]),
      );
    }
    this.#presence.replaceOf(familyId, memberId, presenceOf(memberId, insideSince));
    if (changes.length === 0) return [];
    const alerts = this.#alerts.about(familyId, memberId);
    return changes.map((change) => ({
      ...change,
      recipientIds: alerts
        .filter(
          (alert) =>
            alert.placeId === change.place.id &&
            (change.kind === "arrived" ? alert.onArrive : alert.onLeave) &&
            viewerIds.has(alert.recipientId),
        )
        .map((alert) => alert.recipientId),
    }));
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

function presenceOf(memberId: string, insideSince: ReadonlyMap<string, Date>): Presence[] {
  return [...insideSince].map(([placeId, since]) => ({ memberId, placeId, since }));
}
