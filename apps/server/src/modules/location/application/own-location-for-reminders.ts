import { OwnLocationFromSharedDevice, OwnLocationWithoutControl } from "../domain/errors.ts";
import { canShare, isChildWithoutControl } from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { Members } from "../ports/members.ts";
import type {
  OwnReminderConsentRepository,
  ReminderPhoneRepository,
  ReminderRepository,
} from "../ports/reminder-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { FamilySharing } from "./family-sharing.ts";
import { memberOf } from "./own-sharing.ts";
import type { OwnReminderSending } from "./own-reminder-sending.ts";
import type { OwnTrack } from "./own-track.ts";

/** The caller's switch, and why they can't turn it on in this session; null when they can. */
export interface OwnLocationSwitch {
  readonly on: boolean;
  readonly blockedBy: "view-only" | "child-without-control" | "shared-device" | null;
}

export interface OwnLocationDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly consents: OwnReminderConsentRepository;
  readonly phones: ReminderPhoneRepository;
  readonly reminders: Pick<ReminderRepository, "forgetOwnNotYetTold">;
  readonly ownTrack: OwnTrack;
  readonly ownReminderSending: OwnReminderSending;
  readonly transactions: TransactionRunner;
  readonly changes: LocationChanges;
  readonly clock: Clock;
}

/** "Use my location for my own reminders", a consent beside sharing (location 0011). */
export class OwnLocationForReminders {
  readonly #dependencies: OwnLocationDependencies;

  constructor(dependencies: OwnLocationDependencies) {
    this.#dependencies = dependencies;
  }

  read(actor: Actor): OwnLocationSwitch {
    const { members, sharing, consents } = this.#dependencies;
    const member = memberOf(members, actor);
    const { settings } = sharing.read(actor.familyId).sharingOf(actor.memberId);
    if (isChildWithoutControl(member, settings)) {
      return { on: false, blockedBy: "child-without-control" };
    }
    const on = consents.onSince(actor.familyId, actor.memberId) !== null;
    if (!canShare(member)) return { on, blockedBy: "view-only" };
    return { on, blockedBy: actor.sharedDevice ? "shared-device" : null };
  }

  /**
   * Switching it off clears the own track at once, with the arrivals it noticed. Throws
   * `OwnLocationWithoutControl` or `OwnLocationFromSharedDevice` when switching it on isn't theirs
   * to do.
   */
  set(actor: Actor, on: boolean): OwnLocationSwitch {
    const { consents, reminders, ownTrack, transactions, changes, clock } = this.#dependencies;
    const { familyId, memberId } = actor;
    const now = transactions.run(() => {
      if (on) {
        const { blockedBy } = this.read(actor);
        if (blockedBy === "child-without-control") throw new OwnLocationWithoutControl();
        if (blockedBy === "shared-device") throw new OwnLocationFromSharedDevice();
        consents.switchOn(familyId, memberId, clock.now());
      } else {
        consents.switchOff(familyId, memberId);
        ownTrack.clear(familyId, memberId);
        reminders.forgetOwnNotYetTold(familyId, memberId);
      }
      return this.read(actor);
    });
    changes.remindersChanged(memberId);
    return now;
  }

  /**
   * Records whether the session's phone can send for own reminders, and answers whether it is to
   * send now. A shared device never sends, so nothing is kept of it.
   */
  reportPhone(actor: Actor, sessionId: string, canSend: boolean): boolean {
    if (actor.sharedDevice) return false;
    const { members, sharing, phones, ownReminderSending, transactions, changes } =
      this.#dependencies;
    const { familyId, memberId } = actor;
    const { toSend, changed } = transactions.run(() => {
      const { settings } = sharing.read(familyId).sharingOf(memberId);
      const isNeeded =
        ownReminderSending.since(familyId, memberOf(members, actor), settings) !== null;
      const toldToSend = canSend && isNeeded;
      const before = phones.list(familyId).find((phone) => phone.sessionId === sessionId);
      phones.save(familyId, { sessionId, memberId, canSend, toldToSend });
      return {
        toSend: toldToSend,
        changed: before?.canSend !== canSend || before.toldToSend !== toldToSend,
      };
    });
    if (changed) changes.remindersChanged(memberId);
    return toSend;
  }
}
