import { onSince, ownSharingState } from "../domain/who-sees-whom.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { NamedLocationMember } from "../ports/members.ts";
import type { PlacePresenceRepository } from "../ports/place-repository.ts";
import type { PositionRepository } from "../ports/position-repository.ts";
import type { ConnectionTrack } from "./connection-track.ts";
import type { FamilySharing } from "./family-sharing.ts";

export interface ConnectionsConsentsDependencies {
  readonly sharing: FamilySharing;
  readonly choices: Pick<ConnectionsChoiceRepository, "of" | "save">;
  readonly track: ConnectionTrack;
  readonly positions: Pick<PositionRepository, "latestOf">;
  readonly presence: Pick<PlacePresenceRepository, "of">;
}

/**
 * Saves what members let connections know, with the track that follows from it, inside the caller's
 * transaction (docs/integrations/decisions/0008-places-for-connections.md#the-choice).
 */
export class ConnectionsConsents {
  readonly #dependencies: ConnectionsConsentsDependencies;

  constructor(dependencies: ConnectionsConsentsDependencies) {
    this.#dependencies = dependencies;
  }

  /** A member's own yes also covers the times when nobody sees them. */
  saveOwn(familyId: string, member: NamedLocationMember, mayKnow: boolean, now: Date): void {
    const { withoutSharingSince } = this.#dependencies.choices.of(familyId, member.memberId);
    const since = mayKnow ? (withoutSharingSince ?? now) : null;
    this.#save(familyId, member, mayKnow, since, now);
  }

  /** A Parent's yes for a Child covers only the times when someone sees the Child. */
  saveForChild(familyId: string, child: NamedLocationMember, mayKnow: boolean, now: Date): void {
    this.#save(familyId, child, mayKnow, null, now);
  }

  #save(
    familyId: string,
    member: NamedLocationMember,
    mayKnow: boolean,
    withoutSharingSince: Date | null,
    now: Date,
  ): void {
    const { choices, track } = this.#dependencies;
    const { memberId } = member;
    const before = choices.of(familyId, memberId);
    const mayKnowSince = before.mayKnow ? before.mayKnowSince : now;
    choices.save(familyId, memberId, {
      mayKnow,
      mayKnowSince: mayKnow ? mayKnowSince : null,
      withoutSharingSince,
    });
    if (!mayKnow) track.clear(familyId, memberId);
    else if (!before.mayKnow) this.#startTrack(familyId, member, now);
  }

  /**
   * While someone sees the member, connections know where they are at once, from what is shared,
   * unless it was taken before location was last turned on.
   */
  #startTrack(familyId: string, member: NamedLocationMember, now: Date): void {
    const { sharing, track, positions, presence } = this.#dependencies;
    const { memberId } = member;
    const snapshot = sharing.read(familyId);
    const memberSharing = snapshot.sharingOf(memberId);
    const since = onSince(member, memberSharing, now);
    const isSeen = ownSharingState(member, memberSharing, snapshot.members, now) === "on";
    const latest = positions.latestOf(familyId, memberId);
    if (!isSeen || since === null || latest === undefined || latest.recordedAt < since) return;
    const insideIds = presence.of(familyId, memberId).map(({ placeId }) => placeId);
    track.start(familyId, latest, new Set(insideIds));
  }
}
