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
  covers,
  intervalsSince,
  isChildWithoutControl,
  locationState,
  onSince,
  ownSharingState,
  sharingViewerIds,
  type LocationState,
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
import type { ReminderPhoneRepository, ReminderRepository } from "../ports/reminder-repository.ts";
import type { SharingPeriodRepository } from "../ports/sharing-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConnectionSending } from "./connection-sending.ts";
import type { FamilySharing } from "./family-sharing.ts";
import type { FollowForConnections } from "./follow-for-connections.ts";
import type { FollowReminders } from "./follow-reminders.ts";
import { isWatchedForLocationOff, parentsWhoSee, type LocationOffWatch } from "./location-off.ts";
import type { LocationSettling } from "./location-settling.ts";
import type { OwnReminderSending } from "./own-reminder-sending.ts";
import { memberOf } from "./own-sharing.ts";
import type { SendingFor } from "./sending-phone.ts";
import type { OwnTrack } from "./own-track.ts";
import { transitionsOf, type PlaceAlertToTell, type PlacePresence } from "./place-presence.ts";
import type { Watching } from "./watching.ts";

/** A fix as the phone sends it; the server adds whose it is and when it arrived. */
export type UploadedPosition = Omit<Position, "memberId" | "receivedAt">;

export interface UploadResult {
  readonly refused: readonly { readonly id: string; readonly reason: PositionRefusal }[];
  /** Whether an open map that may see the member shows them. */
  readonly watched: boolean;
  readonly sharing: OwnSharingState;
  /** The switch, whoever sees the member. */
  readonly location: LocationState;
  /** What the phone goes on sending for, whether the member shares or not. */
  readonly sendFor: SendingFor;
}

export interface SharingFromThePhoneDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly periods: SharingPeriodRepository;
  readonly positions: PositionRepository;
  readonly phoneStates: PhoneStateRepository;
  readonly settings: LocationSettingsRepository;
  readonly locationOff: LocationOffWatch;
  readonly watching: Watching;
  readonly transactions: TransactionRunner;
  readonly changes: LocationChanges;
  readonly notifications: LocationNotifications;
  readonly presence: PlacePresence;
  readonly ownTrack: OwnTrack;
  readonly followReminders: FollowReminders;
  readonly ownReminderSending: OwnReminderSending;
  readonly connectionSending: ConnectionSending;
  readonly followForConnections: FollowForConnections;
  readonly reminderPhones: ReminderPhoneRepository;
  readonly reminders: Pick<ReminderRepository, "listSetAbout">;
  readonly settling: Pick<LocationSettling, "settleMember">;
  readonly clock: Clock;
}

/**
 * Stores a batch of the phone's queue (docs/location/api.md#routes, location 0004 and 0006), each
 * position sorted by when it was taken (location 0011):
 *
 * - Taken while the member shared: stored, also when it comes during a later pause. The newest
 *   updates the member's newest position, and those newer than it are checked against the family's
 *   places for the alerts (location 0009).
 * - Taken only for the member's own reminders or for connections: it reaches the private track of
 *   what it was taken for and nothing else, so no family member can ever learn of it.
 * - None of them: refused as `not-sharing`.
 *
 * A shared position feeds both private tracks: the own reminders', and, for a member who lets
 * connections know, theirs (integrations 0008), but only one taken since location was last turned
 * on and since that use was chosen (location 0012), so a late upload never fills a cleared track. The reminders that come are marked used and told in
 * the transaction. The live events are published in it too, and sent once it commits.
 */
export class UploadPositions {
  readonly #dependencies: SharingFromThePhoneDependencies;

  constructor(dependencies: SharingFromThePhoneDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(
    actor: Actor,
    sessionId: string,
    uploaded: readonly UploadedPosition[],
  ): Promise<UploadResult> {
    const { positions, sharing, transactions, changes, watching, clock } = this.#dependencies;
    const { presence, ownTrack, ownReminderSending, notifications } = this.#dependencies;
    const { connectionSending, followForConnections } = this.#dependencies;
    const now = clock.now();
    const { familyId, memberId } = actor;
    const outcome = transactions.run(() => {
      const member = memberOf(this.#dependencies.members, actor);
      const snapshot = sharing.read(familyId);
      const memberSharing = snapshot.sharingOf(memberId);
      const state = ownSharingState(member, memberSharing, snapshot.members, now);
      const viewerIds = sharingViewerIds(member, memberSharing, snapshot.members, now);
      const latest = positions.latestOf(familyId, memberId);
      const { from, to } = timeOf(uploaded, now);
      if (state === "on") sharing.recordUnrecorded(familyId, snapshot, memberId, from);
      const sharedWith = this.#dependencies.periods.listWithAnyoneBetween(
        familyId,
        memberId,
        earliestOf(from, latest?.recordedAt, followForConnections.latestAt(familyId, memberId)),
        to,
      );
      const connectionsSince = connectionSending.since(familyId, member, memberSharing, now);
      // What a phone that can't send for connections sends, such as an older app's for reminders,
      // isn't theirs.
      const phoneConnectionsSince = this.#canSendForConnections(familyId, sessionId)
        ? connectionsSince
        : null;
      const ownTrackSince = ownReminderSending.trackSince(familyId, member, memberSharing, now);
      // A shared device and a Child without control send for sharing alone.
      const ownSince =
        actor.sharedDevice || isChildWithoutControl(member, memberSharing.settings)
          ? null
          : ownTrackSince;
      const historyDays = this.#dependencies.settings.historyDays(familyId);

      const refused: { id: string; reason: PositionRefusal }[] = [];
      const shared: Position[] = [];
      const ownOnly: Position[] = [];
      const forConnections: Position[] = [];
      for (const position of uploaded) {
        const { id, recordedAt } = position;
        const wasShared = sharedWith.some((interval) => covers(interval, recordedAt));
        const isForOwn = ownSince !== null && ownSince <= recordedAt;
        const isForConnections =
          phoneConnectionsSince !== null && phoneConnectionsSince <= recordedAt;
        const reason =
          refusalOf(position, now, historyDays) ??
          (wasShared || isForOwn || isForConnections ? null : ("not-sharing" as const));
        if (reason !== null) {
          refused.push({ id, reason });
          continue;
        }
        const taken: Position = { ...position, memberId, receivedAt: now };
        if (wasShared || isForConnections) forConnections.push(taken);
        if (wasShared) shared.push(taken);
        else if (isForOwn) ownOnly.push(taken);
      }

      // With no history kept, only the newest position is.
      if (historyDays > 0) positions.addNew(familyId, shared);
      const newest = newestOf(shared);
      const changed =
        newest !== undefined && (latest === undefined || newest.recordedAt > latest.recordedAt);
      const sharedSteps = presence.follow(
        familyId,
        memberId,
        takenAfter(shared, latest),
        latest?.recordedAt ?? null,
      );
      const transitions = transitionsOf(sharedSteps);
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
      const toldToConnections = followForConnections.follow(
        familyId,
        memberId,
        forConnections,
        intervalsSince(sharedWith, onSince(member, memberSharing, now)),
        { sharing: state, sendingSince: connectionsSince },
        now,
      );
      const ownSteps = ownTrack.follow(
        familyId,
        memberId,
        [...shared, ...ownOnly].filter(
          ({ recordedAt }) => ownTrackSince !== null && ownTrackSince <= recordedAt,
        ),
      );
      const reminders = this.#dependencies.followReminders.follow(
        { familyId, member, ownSteps, sharedSteps, viewerIds, sharedWith },
        now,
      );
      // Read again: the last reminder about themselves may just have come.
      const sendFor: SendingFor = {
        ownReminders:
          ownSince !== null &&
          ownReminderSending.since(familyId, member, memberSharing, now) !== null,
        connections: phoneConnectionsSince !== null,
      };
      const phoneToldAnew = this.#dependencies.reminderPhones.told(familyId, sessionId, sendFor);
      const reminderOwnerIds = new Set([
        ...reminders.map((notice) => notice.ownerId),
        ...(phoneToldAnew ? [memberId] : []),
      ]);
      if (changed) changes.positionChanged(viewerIds, memberId);
      for (const { kind, placeId, at } of toldToConnections) {
        if (kind === "arrived") changes.memberArrivedAtPlace(memberId, placeId, at);
        else changes.memberLeftPlace(memberId, placeId, at);
      }
      for (const ownerId of reminderOwnerIds) changes.remindersChanged(ownerId);
      return {
        refused,
        state,
        location: locationState(member, memberSharing, now),
        viewerIds,
        member,
        alerts: presence.alertsOf(familyId, memberId, transitions, viewerIds),
        sendFor,
        // Last, as a check-in's: one throwing rolls the upload back with the reminders marked used.
        remindersTold: reminders.map((notice) => notifications.reminderCame(notice)),
      };
    });
    if (outcome.remindersTold.length > 0) {
      // The last reminder about themselves may have come, and with it what their own track was for.
      this.#dependencies.settling.settleMember(familyId, memberId);
      await Promise.all(outcome.remindersTold);
    }
    await this.#tell(outcome.member.displayName, outcome.alerts);
    return {
      refused: outcome.refused,
      watched: watching.isWatched(familyId, memberId, outcome.viewerIds, now),
      sharing: outcome.state,
      location: outcome.location,
      sendFor: outcome.sendFor,
    };
  }

  /** Whether the session's phone reported that it can; a shared device's never does. */
  #canSendForConnections(familyId: string, sessionId: string): boolean {
    return this.#dependencies.reminderPhones
      .list(familyId)
      .some((phone) => phone.sessionId === sessionId && phone.canSendForConnections);
  }

  async #tell(memberName: string, alerts: readonly PlaceAlertToTell[]): Promise<void> {
    for (const { kind, place, recipientIds } of alerts) {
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

/** From the oldest position's time, at most now, to just past the newest's. */
function timeOf(
  uploaded: readonly UploadedPosition[],
  now: Date,
): { readonly from: Date; readonly to: Date } {
  const times = uploaded.map((position) => position.recordedAt.getTime());
  return {
    from: new Date(Math.min(now.getTime(), ...times)),
    to: new Date(Math.max(now.getTime(), ...times) + 1),
  };
}

function earliestOf(first: Date, ...others: readonly (Date | undefined)[]): Date {
  return others.reduce<Date>(
    (earliest, each) => (each !== undefined && each < earliest ? each : earliest),
    first,
  );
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
    const { reminders } = this.#dependencies;
    const now = clock.now();
    const { familyId, memberId } = actor;
    const outcome = transactions.run(() => {
      const member = memberOf(this.#dependencies.members, actor);
      const report: PhoneStateReport = { state, at: now };
      const latest = positions.latestOf(familyId, memberId);
      const before = phoneStates.find(familyId, memberId);
      const wasOff = locationOffReason(latest, before, now);
      phoneStates.save(familyId, memberId, report);
      // Their own reminders say whether the phone lets them come.
      const changesReminders =
        before?.state !== state &&
        reminders
          .listSetAbout(familyId, memberId)
          .some((reminder) => reminder.ownerId === memberId);
      const snapshot = sharing.read(familyId);
      const memberSharing = snapshot.sharingOf(memberId);
      if (!isWatchedForLocationOff(member, memberSharing)) return { changesReminders };
      this.#dependencies.locationOff.follow(
        member,
        memberSharing,
        snapshot.members,
        { latest, phone: report },
        now,
      );
      const isOff = locationOffReason(latest, report, now);
      return {
        changesReminders,
        watched: {
          member,
          isOff,
          switched: (wasOff === null) !== (isOff === null),
          viewerIds: sharingViewerIds(member, memberSharing, snapshot.members, now),
          parentIds: parentsWhoSee(member, memberSharing, snapshot.members, now),
        },
      };
    });
    if (outcome.changesReminders) changes.remindersChanged(memberId);
    const { watched } = outcome;
    if (watched === undefined) return;
    if (watched.switched) {
      for (const viewerId of watched.viewerIds) changes.memberShown(viewerId, memberId);
    }
    // Only going off is told: a report while already off, such as a phone silent for too long, isn't.
    if (watched.switched && watched.isOff !== null && watched.isOff !== "no-position") {
      await this.#dependencies.notifications.childLocationOff({
        childId: memberId,
        childName: watched.member.displayName,
        reason: watched.isOff,
        parentIds: watched.parentIds,
      });
    }
  }
}
