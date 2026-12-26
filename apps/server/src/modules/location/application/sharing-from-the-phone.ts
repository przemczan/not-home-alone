import {
  locationOffReason,
  newestOf,
  refusalOf,
  type PhoneState,
  type PhoneStateReport,
  type Position,
  type PositionRefusal,
} from "../domain/positions.ts";
import {
  ownSharingState,
  sharingViewerIds,
  type OwnSharingState,
} from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { Members } from "../ports/members.ts";
import type {
  LocationSettingsRepository,
  PhoneStateRepository,
  PositionRepository,
} from "../ports/position-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { FamilySharing } from "./family-sharing.ts";
import { publishHomeNews, type HomeEvents } from "./home-events.ts";
import { isWatchedForLocationOff, parentsWhoSee, type LocationOffWatch } from "./location-off.ts";
import { memberOf } from "./own-sharing.ts";
import type { PlacePresence, PlaceTransition } from "./place-presence.ts";
import type { Watching } from "./watching.ts";

/** A fix as the phone sends it; the server adds whose it is and when it arrived. */
export type UploadedPosition = Omit<Position, "memberId" | "receivedAt">;

export interface UploadResult {
  readonly refused: readonly { readonly id: string; readonly reason: PositionRefusal }[];
  /** Whether an open map that may see the member shows them. */
  readonly watched: boolean;
  readonly sharing: OwnSharingState;
}

export interface SharingFromThePhoneDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly positions: PositionRepository;
  readonly phoneStates: PhoneStateRepository;
  readonly settings: LocationSettingsRepository;
  readonly locationOff: LocationOffWatch;
  readonly watching: Watching;
  readonly transactions: TransactionRunner;
  readonly changes: LocationChanges;
  readonly notifications: LocationNotifications;
  readonly presence: PlacePresence;
  readonly homeEvents: HomeEvents;
  readonly clock: Clock;
}

/**
 * Stores a batch of the phone's queue (docs/location/api.md#routes, location 0004 and 0006): every
 * position is refused while the member doesn't share, one refused on its own is named, and the
 * newest updates the member's newest position, which the viewers hear of after it commits. The
 * positions newer than the member's previous newest are checked against the family's places in the
 * order they were taken, and the arrive and leave alerts go once it commits (location 0009), with
 * what connections hear of who is home.
 */
export class UploadPositions {
  readonly #dependencies: SharingFromThePhoneDependencies;

  constructor(dependencies: SharingFromThePhoneDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(actor: Actor, uploaded: readonly UploadedPosition[]): Promise<UploadResult> {
    const { positions, sharing, transactions, changes, watching, clock } = this.#dependencies;
    const now = clock.now();
    const { familyId, memberId } = actor;
    const outcome = transactions.run(() => {
      const member = memberOf(this.#dependencies.members, actor);
      const snapshot = sharing.read(familyId);
      const memberSharing = snapshot.sharingOf(memberId);
      const state = ownSharingState(member, memberSharing, snapshot.members, now);
      const viewerIds = sharingViewerIds(member, memberSharing, snapshot.members, now);
      if (state !== "on") {
        const refused = uploaded.map(({ id }) => ({ id, reason: "not-sharing" as const }));
        return {
          refused,
          state,
          viewerIds,
          changed: false,
          member,
          transitions: [],
          homeNews: null,
        };
      }
      const historyDays = this.#dependencies.settings.historyDays(familyId);
      const refused: { id: string; reason: PositionRefusal }[] = [];
      const accepted: Position[] = [];
      for (const position of uploaded) {
        const reason = refusalOf(position, now, historyDays);
        if (reason === null) accepted.push({ ...position, memberId, receivedAt: now });
        else refused.push({ id: position.id, reason });
      }
      // With no history kept, only the newest position is.
      if (historyDays > 0) positions.addNew(familyId, accepted);
      const newest = newestOf(accepted);
      const latest = positions.latestOf(familyId, memberId);
      const changed =
        newest !== undefined && (latest === undefined || newest.recordedAt > latest.recordedAt);
      const fixes = takenAfter(accepted, latest);
      const transitions = this.#dependencies.presence.follow(familyId, memberId, fixes, viewerIds);
      if (changed) {
        positions.saveLatest(familyId, newest);
        this.#dependencies.locationOff.follow(
          member,
          memberSharing,
          snapshot.members,
          { latest: newest, phone: this.#dependencies.phoneStates.find(familyId, memberId) },
          now,
        );
      }
      // Read once the newest position is stored, as whether everyone is out depends on it.
      const homeNews = this.#dependencies.homeEvents.newsOf(
        familyId,
        memberId,
        transitions,
        fixes,
        latest,
      );
      return { refused, state, viewerIds, changed, member, transitions, homeNews };
    });
    if (outcome.changed) changes.positionChanged(outcome.viewerIds, memberId);
    if (outcome.homeNews !== null) publishHomeNews(changes, outcome.homeNews);
    await this.#tell(outcome.member.displayName, outcome.transitions);
    return {
      refused: outcome.refused,
      watched: watching.isWatched(familyId, memberId, outcome.viewerIds, now),
      sharing: outcome.state,
    };
  }

  async #tell(memberName: string, transitions: readonly PlaceTransition[]): Promise<void> {
    for (const { kind, place, recipientIds } of transitions) {
      await this.#dependencies.notifications.placeAlert({
        kind,
        placeId: place.id,
        placeName: place.name,
        memberName,
        recipientIds,
      });
    }
  }
}

/** The positions taken after the member's previous newest, oldest first. */
function takenAfter(
  accepted: readonly Position[],
  latest: Position | undefined,
): readonly Position[] {
  return accepted
    .filter((position) => latest === undefined || position.recordedAt > latest.recordedAt)
    .toSorted((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
}

/**
 * Records what the phone sees of its own location (docs/location/api.md#routes). For a Child
 * without control, the Parents who see them are told at once when the phone reports location off
 * or the permission revoked, and each viewer's map refetches when their location goes off or on.
 */
export class SetPhoneState {
  readonly #dependencies: SharingFromThePhoneDependencies;

  constructor(dependencies: SharingFromThePhoneDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(actor: Actor, state: PhoneState): Promise<void> {
    const { positions, phoneStates, sharing, transactions, changes, clock } = this.#dependencies;
    const now = clock.now();
    const { familyId, memberId } = actor;
    const outcome = transactions.run(() => {
      const member = memberOf(this.#dependencies.members, actor);
      const report: PhoneStateReport = { state, at: now };
      const latest = positions.latestOf(familyId, memberId);
      const wasOff = locationOffReason(latest, phoneStates.find(familyId, memberId), now);
      phoneStates.save(familyId, memberId, report);
      const snapshot = sharing.read(familyId);
      const memberSharing = snapshot.sharingOf(memberId);
      if (!isWatchedForLocationOff(member, memberSharing)) return undefined;
      this.#dependencies.locationOff.follow(
        member,
        memberSharing,
        snapshot.members,
        { latest, phone: report },
        now,
      );
      const isOff = locationOffReason(latest, report, now);
      return {
        member,
        isOff,
        switched: (wasOff === null) !== (isOff === null),
        viewerIds: sharingViewerIds(member, memberSharing, snapshot.members, now),
        parentIds: parentsWhoSee(member, memberSharing, snapshot.members, now),
      };
    });
    if (outcome === undefined) return;
    if (outcome.switched) {
      for (const viewerId of outcome.viewerIds) changes.memberShown(viewerId, memberId);
    }
    // Only going off is told: a report while already off, such as 2 hours without a position, isn't.
    if (outcome.switched && outcome.isOff !== null && outcome.isOff !== "no-position") {
      await this.#dependencies.notifications.childLocationOff({
        childId: memberId,
        childName: outcome.member.displayName,
        reason: outcome.isOff,
        parentIds: outcome.parentIds,
      });
    }
  }
}
