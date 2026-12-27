import { PRESENCE_MAX_ACCURACY_M, staysInside } from "../domain/place-presence.ts";
import type { Place } from "../domain/place-names.ts";
import type { LastHeard, Position } from "../domain/positions.ts";
import { followTrack, type TrackStep } from "../domain/reminders.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";
import type { OwnTrackRepository } from "../ports/reminder-repository.ts";

/**
 * Keeps each member's own track, which only their own reminders read (location 0011), inside the
 * caller's transaction: their newest position, shared or not, and the places they are inside by it.
 */
export class OwnTrack {
  readonly #track: OwnTrackRepository;
  readonly #places: PlaceRepository;

  constructor(dependencies: {
    readonly track: OwnTrackRepository;
    readonly places: PlaceRepository;
  }) {
    this.#track = dependencies.track;
    this.#places = dependencies.places;
  }

  /** Follows the positions newer than the track's newest, and answers the steps they made. */
  follow(familyId: string, memberId: string, accepted: readonly Position[]): readonly TrackStep[] {
    const latest = this.#track.latestOf(familyId, memberId);
    const fixes = accepted
      .filter((position) => position.accuracyM <= PRESENCE_MAX_ACCURACY_M)
      .filter((position) => latest === undefined || position.recordedAt > latest.recordedAt)
      .toSorted((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
    const newest = fixes.at(-1);
    if (newest === undefined) return [];
    const { inside, steps } = followTrack(
      this.#track.insideOf(familyId, memberId),
      latest?.recordedAt ?? null,
      fixes,
      this.#places.list(familyId),
    );
    const { recordedAt, latitude, longitude, accuracyM, silentAtRest } = newest;
    this.#track.saveLatest(familyId, {
      memberId,
      recordedAt,
      latitude,
      longitude,
      accuracyM,
      silentAtRest,
    });
    this.#track.replaceInsideOf(familyId, memberId, inside);
    return steps;
  }

  /** Sets who is inside a place just added, moved or resized, which is no arrival or leave. */
  settle(familyId: string, place: Place): void {
    const before = this.#track.membersInside(familyId, place.id);
    const inside = this.#track
      .listLatest(familyId)
      .filter((latest) => staysInside(before.has(latest.memberId), latest, place))
      .map((latest) => latest.memberId);
    this.#track.replaceMembersInside(familyId, place.id, new Set(inside));
  }

  /** When the member's phone was last heard from, shared or not; for the member alone. */
  lastHeard(familyId: string, memberId: string): LastHeard | undefined {
    return this.#track.latestOf(familyId, memberId);
  }

  clear(familyId: string, memberId: string): void {
    this.#track.clear(familyId, memberId);
  }
}
