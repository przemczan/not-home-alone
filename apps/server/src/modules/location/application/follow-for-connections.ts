import { transitionsToTell, type TickedPlaceTransition } from "../domain/connection-places.ts";
import type { Position } from "../domain/positions.ts";
import type { OwnSharingState, SharingInterval } from "../domain/who-sees-whom.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { ConnectionTrack } from "./connection-track.ts";

/** Why connections may know of a member now: that they share, or that their phone sends for it. */
export interface AllowedNow {
  readonly sharing: OwnSharingState;
  /** `ConnectionSending.since`: null while nothing is sent for connections. */
  readonly sendingSince: Date | null;
}

/**
 * Follows a member's uploads for what connections are told, and forgets where they are once
 * nothing allows it (docs/integrations/decisions/0008-places-for-connections.md#the-own-track).
 */
export class FollowForConnections {
  readonly #choices: Pick<ConnectionsChoiceRepository, "of">;
  readonly #track: ConnectionTrack;

  constructor(dependencies: {
    readonly choices: Pick<ConnectionsChoiceRepository, "of">;
    readonly track: ConnectionTrack;
  }) {
    this.#choices = dependencies.choices;
    this.#track = dependencies.track;
  }

  /** When the member's newest position for connections was taken, if any. */
  latestAt(familyId: string, memberId: string): Date | undefined {
    return this.#track.whereaboutsOf(familyId, memberId).latest?.recordedAt;
  }

  /**
   * Answers what connections hear of the positions sent for them, shared ones included. Those taken
   * before the member let connections know, and late ones of a member who allows nothing now, tell
   * nothing. `shared` is when anyone saw them since location was last turned on.
   */
  follow(
    familyId: string,
    memberId: string,
    sent: readonly Position[],
    shared: readonly SharingInterval[],
    allowed: AllowedNow,
    now: Date,
  ): readonly TickedPlaceTransition[] {
    const { mayKnow, mayKnowSince } = this.#choices.of(familyId, memberId);
    if (!mayKnow) return [];
    if (this.forgetUnlessAllowed(familyId, memberId, allowed)) return [];
    const { sendingSince } = allowed;
    const known = sent.filter(
      ({ recordedAt }) => mayKnowSince === null || recordedAt >= mayKnowSince,
    );
    const steps = this.#track.follow(familyId, memberId, known, [
      ...shared,
      ...(sendingSince === null ? [] : [{ from: sendingSince, to: null }]),
    ]);
    return transitionsToTell(steps, now);
  }

  /** Whether nothing allows connections to know of the member now, so the track was cleared. */
  forgetUnlessAllowed(familyId: string, memberId: string, allowed: AllowedNow): boolean {
    if (allowed.sharing === "on" || allowed.sendingSince !== null) return false;
    this.#track.clear(familyId, memberId);
    return true;
  }
}
