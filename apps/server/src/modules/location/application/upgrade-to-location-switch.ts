import {
  settingsNeverStored,
  upgradeToSwitch,
  type BeforeSwitch,
} from "../domain/switch-upgrade.ts";
import { isChildWithoutControl, isStopped } from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { Connections } from "../ports/connections.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { NamedLocationMember } from "../ports/members.ts";
import type { PlaceRepository } from "../ports/place-repository.ts";
import type { Families } from "../ports/position-repository.ts";
import type {
  OwnReminderConsentRepository,
  ReminderRepository,
} from "../ports/reminder-repository.ts";
import type { SharingSettingsRepository } from "../ports/sharing-repository.ts";
import type { SwitchUpgradeRepository } from "../ports/switch-upgrade-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { FamilySharing, FamilySnapshot } from "./family-sharing.ts";

export interface UpgradeToLocationSwitchDependencies {
  readonly families: Families;
  readonly upgrades: SwitchUpgradeRepository;
  readonly sharing: Pick<FamilySharing, "read">;
  readonly settings: Pick<SharingSettingsRepository, "find" | "save">;
  readonly ownReminderConsents: OwnReminderConsentRepository;
  readonly reminders: Pick<ReminderRepository, "listSetAbout">;
  readonly choices: Pick<ConnectionsChoiceRepository, "of">;
  readonly places: Pick<PlaceRepository, "list">;
  readonly connections: Connections;
  readonly notifications: Pick<LocationNotifications, "locationSwitchNews">;
  readonly transactions: TransactionRunner;
  /** Whether Location is switched on for the family now. */
  readonly isOn: () => boolean;
  readonly clock: Clock;
}

/**
 * Moves the settings from before the one switch to its state, once per family, and tells each
 * member whom it changes something for
 * (docs/location/decisions/0012-one-location-switch.md#what-the-update-does).
 */
export class UpgradeToLocationSwitch {
  readonly #dependencies: UpgradeToLocationSwitchDependencies;

  constructor(dependencies: UpgradeToLocationSwitchDependencies) {
    this.#dependencies = dependencies;
  }

  /** Before anything reads the switch, as until then it says what the member never chose. */
  upgrade(): void {
    const { families, upgrades, transactions } = this.#dependencies;
    for (const familyId of families.ids()) {
      if (!upgrades.isToUpgrade(familyId)) continue;
      transactions.run(() => {
        this.#upgradeFamily(familyId);
        upgrades.upgraded(familyId);
      });
    }
  }

  /**
   * A notice is forgotten only once sent, so what fails is tried at the next start. While Location
   * is switched off they wait, as what they open can't be opened.
   */
  async tell(): Promise<void> {
    const { families, upgrades, notifications, isOn } = this.#dependencies;
    if (!isOn()) return;
    for (const familyId of families.ids()) {
      for (const { memberId, ...notice } of upgrades.noticesToTell(familyId)) {
        await notifications.locationSwitchNews(notice, memberId);
        upgrades.told(familyId, memberId);
      }
    }
  }

  #upgradeFamily(familyId: string): void {
    const { sharing, ownReminderConsents } = this.#dependencies;
    const snapshot = sharing.read(familyId);
    const connectionsAsk = this.#connectionsAsk(familyId);
    for (const member of snapshot.members) {
      if (isChildWithoutControl(member, snapshot.sharingOf(member.memberId).settings)) {
        // Or it would come back with control.
        ownReminderConsents.delete(familyId, member.memberId);
      } else {
        this.#upgradeMember(familyId, this.#before(familyId, member, snapshot, connectionsAsk));
      }
    }
  }

  #upgradeMember(familyId: string, before: BeforeSwitch): void {
    const { settings, upgrades, clock } = this.#dependencies;
    const { memberId } = before.member;
    const now = clock.now();
    const after = upgradeToSwitch(before, now);
    // A member with nothing stored reads as Off, so a row is made only for one who stays On.
    const isStored = settings.find(familyId, memberId) !== undefined;
    if (isStored || !isStopped({ ...before.sharing, settings: after.settings }, now)) {
      settings.save(familyId, after.settings);
    }
    if (after.notice !== null) upgrades.addNotice(familyId, { memberId, ...after.notice });
  }

  #before(
    familyId: string,
    member: NamedLocationMember,
    snapshot: FamilySnapshot,
    connectionsAsk: boolean,
  ): BeforeSwitch {
    const { settings, ownReminderConsents, reminders, choices } = this.#dependencies;
    const { memberId } = member;
    const { temporaryShares } = snapshot.sharingOf(memberId);
    const { mayKnow, withoutSharingSince } = choices.of(familyId, memberId);
    return {
      member,
      sharing: {
        settings: settings.find(familyId, memberId) ?? settingsNeverStored(memberId),
        temporaryShares,
      },
      family: snapshot.members,
      ownRemindersAllowed: ownReminderConsents.has(familyId, memberId),
      ownRemindersSet: reminders
        .listSetAbout(familyId, memberId)
        .filter(({ ownerId }) => ownerId === memberId).length,
      connections: mayKnow ? (withoutSharingSince === null ? "older" : "also") : "no",
      connectionsAsk,
    };
  }

  #connectionsAsk(familyId: string): boolean {
    const { places, connections } = this.#dependencies;
    return (
      places.list(familyId).some((place) => place.connectionsMayKnow) &&
      connections.thatMayKnowWhoIsHome().length > 0
    );
  }
}
