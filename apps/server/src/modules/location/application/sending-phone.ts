import { ownSharingState } from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { Members } from "../ports/members.ts";
import type {
  ReminderPhone,
  ReminderPhoneRepository,
  ToldToSend,
} from "../ports/reminder-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConnectionSending } from "./connection-sending.ts";
import type { FamilySharing } from "./family-sharing.ts";
import type { FollowForConnections } from "./follow-for-connections.ts";
import type { OwnReminderSending } from "./own-reminder-sending.ts";
import { memberOf } from "./own-sharing.ts";

/** What a phone can send its location for beside sharing, or is told to. */
export type SendingFor = ToldToSend;

const NOTHING: SendingFor = { ownReminders: false, connections: false };

export interface SendingPhoneDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly phones: ReminderPhoneRepository;
  readonly ownReminderSending: OwnReminderSending;
  readonly connectionSending: ConnectionSending;
  readonly followForConnections: FollowForConnections;
  readonly transactions: TransactionRunner;
  readonly changes: LocationChanges;
  readonly clock: Clock;
}

/** What each phone reports it can send for beside sharing, and what it is told to send for. */
export class SendingPhone {
  readonly #dependencies: SendingPhoneDependencies;

  constructor(dependencies: SendingPhoneDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Records what the session's phone can send for, and answers what it is to send for now. A
   * shared device never sends, so nothing is kept of it.
   */
  report(actor: Actor, sessionId: string, can: SendingFor): SendingFor {
    if (actor.sharedDevice) return NOTHING;
    const { members, sharing, phones, transactions, changes, clock } = this.#dependencies;
    const { ownReminderSending, connectionSending, followForConnections } = this.#dependencies;
    const { familyId, memberId } = actor;
    const { told, changed } = transactions.run(() => {
      const member = memberOf(members, actor);
      const snapshot = sharing.read(familyId);
      const memberSharing = snapshot.sharingOf(memberId);
      const now = clock.now();
      const sendingSince = connectionSending.since(familyId, member, memberSharing, now);
      const toSend: SendingFor = {
        ownReminders:
          can.ownReminders &&
          ownReminderSending.since(familyId, member, memberSharing, now) !== null,
        connections: can.connections && sendingSince !== null,
      };
      followForConnections.forgetUnlessAllowed(familyId, memberId, {
        sharing: ownSharingState(member, memberSharing, snapshot.members, now),
        sendingSince,
      });
      const before = phones.list(familyId).find((phone) => phone.sessionId === sessionId);
      const after: ReminderPhone = {
        sessionId,
        memberId,
        canSend: can.ownReminders,
        toldToSend: toSend.ownReminders,
        canSendForConnections: can.connections,
        toldToSendForConnections: toSend.connections,
      };
      phones.save(familyId, after);
      return { told: toSend, changed: before === undefined || !isSamePhone(before, after) };
    });
    if (changed) changes.remindersChanged(memberId);
    return told;
  }
}

function isSamePhone(before: ReminderPhone, after: ReminderPhone): boolean {
  return (
    before.canSend === after.canSend &&
    before.toldToSend === after.toldToSend &&
    before.canSendForConnections === after.canSendForConnections &&
    before.toldToSendForConnections === after.toldToSendForConnections
  );
}
