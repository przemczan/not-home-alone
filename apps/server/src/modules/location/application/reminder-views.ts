import { locationOffReason, type LocationOffReason } from "../domain/positions.ts";
import {
  whyNotWorking,
  type NotWorking,
  type OwnWorking,
  type SubjectWorking,
} from "../domain/reminder-working.ts";
import type { Reminder } from "../domain/reminders.ts";
import {
  canShare,
  isChildWithoutControl,
  ownSharingState,
  type LocationMember,
} from "../domain/who-sees-whom.ts";
import type { AppSessions } from "../ports/app-sessions.ts";
import type { LinkReader } from "../ports/linked-items.ts";
import type { Members } from "../ports/members.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";
import type { PhoneStateRepository, PositionRepository } from "../ports/position-repository.ts";
import type {
  OwnReminderConsentRepository,
  ReminderPhoneRepository,
} from "../ports/reminder-repository.ts";
import type { Actor } from "./actor.ts";
import type { FamilySharing, FamilySnapshot } from "./family-sharing.ts";
import { isWatchedForLocationOff } from "./location-off.ts";
import { memberOf } from "./own-sharing.ts";
import type { OwnTrack } from "./own-track.ts";

/** A reminder's owner as they ask for it; an admin may open more linked items. */
export type ReminderOwner = Actor & LinkReader;

/** A reminder as its owner reads it. */
export interface ReminderView {
  readonly reminder: Reminder;
  readonly notWorking: NotWorking | null;
}

export interface ReminderViewsDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly places: Pick<PlaceRepository, "list">;
  readonly positions: Pick<PositionRepository, "latestOf">;
  readonly phoneStates: Pick<PhoneStateRepository, "find">;
  readonly consents: Pick<OwnReminderConsentRepository, "onSince">;
  readonly phones: Pick<ReminderPhoneRepository, "list">;
  readonly ownTrack: Pick<OwnTrack, "newestAt">;
  readonly appSessions: AppSessions;
}

/** Shows a member their own reminders, each with why it can't work. */
export class ReminderViews {
  readonly #dependencies: ReminderViewsDependencies;

  constructor(dependencies: ReminderViewsDependencies) {
    this.#dependencies = dependencies;
  }

  of(owner: ReminderOwner, reminders: readonly Reminder[], now: Date): readonly ReminderView[] {
    const { members, sharing, places } = this.#dependencies;
    const member = memberOf(members, owner);
    const snapshot = sharing.read(owner.familyId);
    const familyPlaces = places.list(owner.familyId);
    const subjects = new Map<string, SubjectWorking>();
    const subjectOf = (memberId: string): SubjectWorking => {
      const known = subjects.get(memberId);
      if (known !== undefined) return known;
      const subject: SubjectWorking =
        memberId === owner.memberId
          ? { kind: "own", own: this.#ownWorking(owner, member, snapshot, now) }
          : { kind: "other", ...this.#shownTo(owner, snapshot, memberId, now) };
      subjects.set(memberId, subject);
      return subject;
    };
    return reminders.map((reminder) => ({
      reminder,
      notWorking: whyNotWorking(reminder, familyPlaces, subjectOf(reminder.subjectId)),
    }));
  }

  #ownWorking(
    owner: ReminderOwner,
    member: LocationMember,
    snapshot: FamilySnapshot,
    now: Date,
  ): OwnWorking {
    const { consents, phones, appSessions } = this.#dependencies;
    const { familyId, memberId } = owner;
    const sharing = snapshot.sharingOf(memberId);
    const live = new Set(appSessions.liveOf(memberId));
    const reported = phones
      .list(familyId)
      .filter((phone) => phone.memberId === memberId && live.has(phone.sessionId));
    return {
      canSendLocation: canShare(member),
      sharing: ownSharingState(member, sharing, snapshot.members, now),
      ownLocationUsed:
        !isChildWithoutControl(member, sharing.settings) &&
        consents.onSince(familyId, memberId) !== null,
      phones: reported,
      hasSilentApp: live.size > reported.length,
      phoneOff: this.#phoneOff(familyId, memberId, now),
      onSharedDevice: owner.sharedDevice,
    };
  }

  /** What the phone reported since its newest position, whichever track that one is on. */
  #phoneOff(familyId: string, memberId: string, now: Date): LocationOffReason | null {
    const { positions, ownTrack, phoneStates } = this.#dependencies;
    const shared = positions.latestOf(familyId, memberId)?.recordedAt;
    const own = ownTrack.newestAt(familyId, memberId);
    const newest = shared === undefined || (own !== undefined && own > shared) ? own : shared;
    return locationOffReason(
      newest === undefined ? undefined : { recordedAt: newest },
      phoneStates.find(familyId, memberId),
      now,
    );
  }

  #shownTo(owner: ReminderOwner, snapshot: FamilySnapshot, memberId: string, now: Date) {
    const { sharing, positions, phoneStates } = this.#dependencies;
    const { familyId } = owner;
    const member = snapshot.members.find((candidate) => candidate.memberId === memberId);
    return {
      shown: sharing.shownOf(snapshot, memberId, now).get(owner.memberId),
      locationOff:
        member !== undefined &&
        isWatchedForLocationOff(member, snapshot.sharingOf(memberId)) &&
        locationOffReason(
          positions.latestOf(familyId, memberId),
          phoneStates.find(familyId, memberId),
          now,
        ) !== null,
    };
  }
}
