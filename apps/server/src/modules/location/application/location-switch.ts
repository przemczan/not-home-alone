import { ChildWithoutControl, InvalidPause, SharedDevice } from "../domain/errors.ts";
import {
  isChildWithoutControl,
  switched,
  turnsOn,
  type LocationMember,
  type MemberSharing,
} from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { Members } from "../ports/members.ts";
import type { LocationSettingsRepository } from "../ports/position-repository.ts";
import type {
  SharingSettingsRepository,
  TemporaryShareRepository,
} from "../ports/sharing-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConnectionsConsents } from "./connections-consents.ts";
import { publish, type FamilySharing } from "./family-sharing.ts";
import type { LocationSettling } from "./location-settling.ts";
import { allowedViewerIds, memberOf, ownSharingOf, type OwnSharing } from "./own-sharing.ts";

/** On with everything it is on for, as the screen named it. */
export interface TurnOn {
  readonly to: "on";
  readonly shareWith: readonly string[];
  /** The temporary shares that go on; the others end. */
  readonly temporaryShareIds: readonly string[];
  /** Whether connections may know; undefined to leave the choice as it is. */
  readonly mayKnow?: boolean | undefined;
}

export type LocationSwitchChange =
  TurnOn | { readonly to: "paused"; readonly until: Date } | { readonly to: "off" };

export interface LocationSwitchDependencies {
  readonly members: Members;
  readonly settings: SharingSettingsRepository;
  readonly temporaryShares: TemporaryShareRepository;
  readonly sharing: FamilySharing;
  readonly consents: ConnectionsConsents;
  readonly familySettings: Pick<LocationSettingsRepository, "historyDays">;
  readonly transactions: TransactionRunner;
  readonly settling: Pick<LocationSettling, "settleMember">;
  readonly changes: LocationChanges;
  readonly clock: Clock;
}

/** The one switch that decides every use of a member's location (location 0012). */
export class LocationSwitch {
  readonly #dependencies: LocationSwitchDependencies;

  constructor(dependencies: LocationSwitchDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Throws `ChildWithoutControl` for a Child without control, who has no switch, `SharedDevice`
   * when a shared device's session would turn it on, `InvalidPause` for a pause that doesn't end in
   * the future, and `LocationMemberNotAllowed` for a member who can't be named.
   */
  change(actor: Actor, change: LocationSwitchChange): OwnSharing {
    const { members, settings, temporaryShares, sharing } = this.#dependencies;
    const { familySettings, transactions, settling, changes, clock } = this.#dependencies;
    const { familyId, memberId } = actor;
    const now = clock.now();
    if (change.to === "paused" && change.until <= now) throw new InvalidPause();
    const { result, shown } = transactions.run(() =>
      sharing.change(familyId, memberId, now, () => {
        const member = memberOf(members, actor);
        temporaryShares.deleteEnded(familyId, memberId, now);
        const before = sharing.read(familyId).sharingOf(memberId);
        if (isChildWithoutControl(member, before.settings)) throw new ChildWithoutControl();
        const after = { ...before, settings: switched(member, before, change, now) };
        // Turning it on names who sees the member, so not even one who is on may do it there.
        if (actor.sharedDevice && (change.to === "on" || turnsOn(before, after, now))) {
          throw new SharedDevice();
        }
        if (change.to === "on") this.#turnOn(familyId, member, after, change, now);
        else settings.save(familyId, after.settings);
        return ownSharingOf(
          members,
          member,
          sharing.read(familyId).sharingOf(memberId),
          familySettings.historyDays(familyId),
          now,
        );
      }),
    );
    settling.settleMember(familyId, memberId);
    publish(changes, shown);
    changes.ownLocationChanged(memberId);
    return result;
  }

  /** Stores exactly what the change names. */
  #turnOn(
    familyId: string,
    member: LocationMember & { readonly displayName: string },
    { settings: switchedOn, temporaryShares: running }: MemberSharing,
    { shareWith, temporaryShareIds, mayKnow }: TurnOn,
    now: Date,
  ): void {
    const { members, settings, temporaryShares, consents } = this.#dependencies;
    settings.save(familyId, {
      ...switchedOn,
      chosenViewerIds: allowedViewerIds(members, member, shareWith, switchedOn.chosenViewerIds),
    });
    for (const share of running) {
      if (!temporaryShareIds.includes(share.id)) temporaryShares.delete(familyId, share.id);
    }
    if (mayKnow !== undefined) consents.saveOwn(familyId, member, mayKnow, now);
  }
}
