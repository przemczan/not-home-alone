import type { Place } from "../domain/place-names.ts";
import { staysInside } from "../domain/place-presence.ts";
import type { PrivateTrackRepository, TrackPosition } from "../ports/reminder-repository.ts";

/** Keeps the track's newest position, and the places the member is inside by it. */
export function saveOnTrack(
  track: PrivateTrackRepository,
  familyId: string,
  newest: TrackPosition,
  insideIds: ReadonlySet<string>,
): void {
  const { memberId, recordedAt, latitude, longitude, accuracyM, silentAtRest } = newest;
  track.saveLatest(familyId, {
    memberId,
    recordedAt,
    latitude,
    longitude,
    accuracyM,
    silentAtRest,
  });
  track.replaceInsideOf(familyId, memberId, insideIds);
}

/** Sets who is inside a place just added, moved or resized, which is no arrival or leave. */
export function settleOnTrack(track: PrivateTrackRepository, familyId: string, place: Place): void {
  const before = track.membersInside(familyId, place.id);
  const inside = track
    .listLatest(familyId)
    .filter((latest) => staysInside(before.has(latest.memberId), latest, place))
    .map((latest) => latest.memberId);
  track.replaceMembersInside(familyId, place.id, new Set(inside));
}
