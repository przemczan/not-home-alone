import { PRESENCE_MAX_ACCURACY_M } from "../domain/place-presence.ts";
import {
  isChildWithoutControl,
  isStopped,
  onSince,
  ownSharingState,
  switched,
  type MemberSharing,
} from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { Connections } from "../ports/connections.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { NamedLocationMember } from "../ports/members.ts";
import type { PlacePresenceRepository } from "../ports/place-repository.ts";
import type { Families, PositionRepository } from "../ports/position-repository.ts";
import type { ReminderRepository } from "../ports/reminder-repository.ts";
import type { SharingSettingsRepository } from "../ports/sharing-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { ConnectionSending } from "./connection-sending.ts";
import type { ConnectionTrack } from "./connection-track.ts";
import type { FamilySharing, FamilySnapshot } from "./family-sharing.ts";
import type { FollowForConnections } from "./follow-for-connections.ts";
import type { LocationOffWatch } from "./location-off.ts";
import type { OwnReminderSending } from "./own-reminder-sending.ts";
import type { OwnTrack } from "./own-track.ts";

export interface LocationSettlingDependencies {
  readonly families: Families;
  readonly sharing: FamilySharing;
  readonly settings: Pick<SharingSettingsRepository, "save">;
  readonly choices: Pick<ConnectionsChoiceRepository, "of" | "isToAsk" | "asked">;
  readonly connections: Connections;
  readonly reminders: Pick<ReminderRepository, "forgetOwnNotYetTold">;
  readonly positions: Pick<PositionRepository, "latestOf">;
  readonly presence: Pick<PlacePresenceRepository, "of">;
  readonly ownTrack: OwnTrack;
  readonly connectionTrack: ConnectionTrack;
  readonly ownReminderSending: OwnReminderSending;
  readonly connectionSending: ConnectionSending;
  readonly followForConnections: FollowForConnections;
  readonly locationOff: Pick<LocationOffWatch, "settle">;
  readonly notifications: Pick<LocationNotifications, "connectionsNews">;
  readonly transactions: TransactionRunner;
  /** Whether Location is switched on for the family now. */
  readonly isOn: () => boolean;
  /** Hears of a question that couldn't be delivered, which holds nothing else up. */
  readonly deliveryFailed: (error: unknown) => void;
  readonly clock: Clock;
}

/** What a member's settling changes, to be worked through with their sharing as it is now. */
interface Settled {
  readonly familyId: string;
  readonly member: NamedLocationMember;
  readonly sharing: MemberSharing;
  readonly snapshot: FamilySnapshot;
  readonly now: Date;
}

/**
 * Brings what is kept for a member's uses of location in line with their switch and choices
 * (location 0012): a track that nothing allows now is cleared, the own reminders' starts from a
 * shared position, a Child without control is watched for their location going off, and an older
 * yes to connections that covers nothing now is asked about, once.
 *
 * Called after every change that may matter, and hourly for what ends by itself.
 */
export class LocationSettling {
  readonly #dependencies: LocationSettlingDependencies;
  readonly #delivering = new Set<Promise<void>>();

  constructor(dependencies: LocationSettlingDependencies) {
    this.#dependencies = dependencies;
  }

  settleMember(familyId: string, memberId: string): void {
    this.#settle(familyId, (member) => member.memberId === memberId);
  }

  /** After a change that may touch anyone, such as of a role or a permission. */
  settleFamily(familyId: string): void {
    this.#settle(familyId, () => true);
  }

  settleEveryone(): void {
    for (const familyId of this.#dependencies.families.ids()) this.settleFamily(familyId);
  }

  /** Settles once every question sent so far is delivered. */
  async delivered(): Promise<void> {
    await Promise.all(this.#delivering);
  }

  #settle(familyId: string, isToSettle: (member: NamedLocationMember) => boolean): void {
    const { sharing, locationOff, transactions, clock } = this.#dependencies;
    transactions.run(() => {
      const now = clock.now();
      const snapshot = sharing.read(familyId);
      const toAskIds: string[] = [];
      for (const member of snapshot.members.filter(isToSettle)) {
        const memberSharing = this.#endedShares(
          familyId,
          member,
          snapshot.sharingOf(member.memberId),
          now,
        );
        const settled: Settled = { familyId, member, sharing: memberSharing, snapshot, now };
        this.#settleOwnTrack(settled);
        this.#settleConnectionTrack(settled);
        locationOff.settle(familyId, member, memberSharing, snapshot.members, now);
        if (this.#isToAsk(settled)) toAskIds.push(member.memberId);
      }
      this.#ask(familyId, toAskIds);
    });
  }

  /** Location that was on only for a "Share for a while" is Off for good once none runs. */
  #endedShares(
    familyId: string,
    member: NamedLocationMember,
    sharing: MemberSharing,
    now: Date,
  ): MemberSharing {
    if (!sharing.settings.onForSharesOnly || !isStopped(sharing, now)) return sharing;
    const settings = switched(member, sharing, { to: "off" }, now);
    this.#dependencies.settings.save(familyId, settings);
    return { ...sharing, settings };
  }

  #settleOwnTrack(settled: Settled): void {
    const { ownTrack, reminders, ownReminderSending } = this.#dependencies;
    const { familyId, member, sharing, now } = settled;
    const { memberId } = member;
    const isNeeded = ownReminderSending.trackSince(familyId, member, sharing, now) !== null;
    const latest = ownTrack.lastHeard(familyId, memberId);
    if (!isNeeded || (latest !== undefined && isBeforeOn(latest.recordedAt, settled))) {
      ownTrack.clear(familyId, memberId);
      reminders.forgetOwnNotYetTold(familyId, memberId);
    }
    if (isNeeded && ownTrack.lastHeard(familyId, memberId) === undefined) {
      this.#startOwnTrack(settled);
    }
  }

  /** From the position others see, so that "when I leave" comes on the first leave. */
  #startOwnTrack(settled: Settled): void {
    const { positions, presence, ownTrack } = this.#dependencies;
    const { familyId, member } = settled;
    const latest = positions.latestOf(familyId, member.memberId);
    if (latest === undefined || sharingStateOf(settled) !== "on") return;
    if (isBeforeOn(latest.recordedAt, settled) || latest.accuracyM > PRESENCE_MAX_ACCURACY_M) {
      return;
    }
    const insideIds = presence.of(familyId, member.memberId).map(({ placeId }) => placeId);
    ownTrack.start(familyId, latest, new Set(insideIds));
  }

  #settleConnectionTrack(settled: Settled): void {
    const { choices, connectionTrack, connectionSending } = this.#dependencies;
    const { followForConnections } = this.#dependencies;
    const { familyId, member, sharing, now } = settled;
    const { memberId } = member;
    const latestAt = followForConnections.latestAt(familyId, memberId);
    if (latestAt === undefined) return;
    if (!choices.of(familyId, memberId).mayKnow || isBeforeOn(latestAt, settled)) {
      connectionTrack.clear(familyId, memberId);
      return;
    }
    followForConnections.forgetUnlessAllowed(familyId, memberId, {
      sharing: sharingStateOf(settled),
      sendingSince: connectionSending.since(familyId, member, sharing, now),
    });
  }

  /** On with nobody, which an older yes to connections doesn't cover. */
  #isToAsk(settled: Settled): boolean {
    const { choices, connections, isOn } = this.#dependencies;
    const { familyId, member, sharing, now } = settled;
    if (!choices.isToAsk(familyId, member.memberId)) return false;
    return (
      onSince(member, sharing, now) !== null &&
      sharingStateOf(settled) !== "on" &&
      !isChildWithoutControl(member, sharing.settings) &&
      connections.thatMayKnowWhoIsHome().length > 0 &&
      // The question can't be opened while Location is switched off.
      isOn()
    );
  }

  /** Last in the transaction, as a reminder that comes: they are marked and told, or neither. */
  #ask(familyId: string, memberIds: readonly string[]): void {
    if (memberIds.length === 0) return;
    const { choices, notifications, deliveryFailed } = this.#dependencies;
    for (const memberId of memberIds) choices.asked(familyId, memberId);
    const delivering = notifications
      .connectionsNews({ kind: "ask-without-sharing" }, memberIds)
      .catch(deliveryFailed)
      .finally(() => this.#delivering.delete(delivering));
    this.#delivering.add(delivering);
  }
}

function sharingStateOf({ member, sharing, snapshot, now }: Settled) {
  return ownSharingState(member, sharing, snapshot.members, now);
}

/** Whether the moment is from before location was last turned on. */
function isBeforeOn(moment: Date, { member, sharing, now }: Settled): boolean {
  const since = onSince(member, sharing, now);
  return since === null || moment < since;
}
