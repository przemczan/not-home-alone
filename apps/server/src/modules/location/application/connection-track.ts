import { coverThroughout } from "../domain/connection-places.ts";
import type { Place } from "../domain/place-names.ts";
import type { Position } from "../domain/positions.ts";
import { followTrack, type TrackStep } from "../domain/reminders.ts";
import { covers, type SharingInterval } from "../domain/who-sees-whom.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";
import type { PrivateTrackRepository, TrackPosition } from "../ports/reminder-repository.ts";
import { saveOnTrack, settleOnTrack } from "./private-track.ts";

/** Where a member is as connections are told it; `latest` undefined for nothing known. */
export interface ConnectionWhereabouts {
  readonly latest: TrackPosition | undefined;
  readonly insideIds: ReadonlySet<string>;
}

/**
 * Keeps where each member who let connections know is, inside the caller's transaction: all that
 * connections are told comes from it (docs/integrations/decisions/0008-places-for-connections.md).
 * It holds only positions taken while that use was allowed, and no family member ever reads it.
 */
export class ConnectionTrack {
  readonly #track: PrivateTrackRepository;
  readonly #places: PlaceRepository;

  constructor(dependencies: {
    readonly track: PrivateTrackRepository;
    readonly places: PlaceRepository;
  }) {
    this.#track = dependencies.track;
    this.#places = dependencies.places;
  }

  /**
   * Follows the positions taken in the `allowed` intervals and newer than the track's newest, and
   * answers the steps they made. After a gap in what was allowed the track starts again, so where
   * the member turns out to be is no arrival.
   */
  follow(
    familyId: string,
    memberId: string,
    sent: readonly Position[],
    allowed: readonly SharingInterval[],
  ): readonly TrackStep[] {
    const latest = this.#track.latestOf(familyId, memberId);
    const fixes = sent
      .filter((position) => allowed.some((interval) => covers(interval, position.recordedAt)))
      .filter((position) => latest === undefined || position.recordedAt > latest.recordedAt)
      .toSorted((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
    const newest = fixes.at(-1);
    if (newest === undefined) return [];
    const places = this.#places.list(familyId);
    let inside = this.#track.insideOf(familyId, memberId);
    let previousAt = latest?.recordedAt ?? null;
    const steps: TrackStep[] = [];
    for (const fix of fixes) {
      if (previousAt !== null && !coverThroughout(allowed, previousAt, fix.recordedAt)) {
        inside = new Set();
        previousAt = null;
      }
      const followed = followTrack(inside, previousAt, [fix], places);
      steps.push(...followed.steps);
      inside = followed.inside;
      previousAt = fix.recordedAt;
    }
    this.start(familyId, newest, inside);
    return steps;
  }

  /** Starts the track, or goes on with it, from a position allowed for connections. */
  start(familyId: string, newest: TrackPosition, insideIds: ReadonlySet<string>): void {
    saveOnTrack(this.#track, familyId, newest, insideIds);
  }

  /** Sets who is inside a place just added, moved or resized, which is no arrival or leave. */
  settle(familyId: string, place: Place): void {
    settleOnTrack(this.#track, familyId, place);
  }

  whereaboutsOf(familyId: string, memberId: string): ConnectionWhereabouts {
    return {
      latest: this.#track.latestOf(familyId, memberId),
      insideIds: this.#track.insideOf(familyId, memberId),
    };
  }

  clear(familyId: string, memberId: string): void {
    this.#track.clear(familyId, memberId);
  }
}
