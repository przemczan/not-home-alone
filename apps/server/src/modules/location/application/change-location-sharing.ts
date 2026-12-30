import { ChildWithoutControl, SharedDevice } from "../domain/errors.ts";
import {
  activePause,
  addsViewers,
  isChildWithoutControl,
  isStopped,
  switched,
  turnsOn,
  type SharingSettings,
  type SwitchChange,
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
import { publish, type FamilySharing } from "./family-sharing.ts";
import type { LocationSettling } from "./location-settling.ts";
import { allowedViewerIds, memberOf, ownSharingOf, type OwnSharing } from "./own-sharing.ts";

/** The caller's sharing settings, whole, as they ask for them. */
export interface SharingChange {
  readonly shareWith: readonly string[];
  readonly pausedUntil: Date | null;
  readonly stopped: boolean;
  readonly checkInRecipients: readonly string[];
}

/** Replaces the caller's sharing settings (docs/location/spec.md#who-sees-whom). */
export class ChangeLocationSharing {
  readonly #members: Members;
  readonly #settings: SharingSettingsRepository;
  readonly #temporaryShares: TemporaryShareRepository;
  readonly #sharing: FamilySharing;
  readonly #transactions: TransactionRunner;
  readonly #settling: Pick<LocationSettling, "settleMember">;
  readonly #changes: LocationChanges;
  readonly #familySettings: LocationSettingsRepository;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: Members;
    readonly settings: SharingSettingsRepository;
    readonly temporaryShares: TemporaryShareRepository;
    readonly sharing: FamilySharing;
    readonly transactions: TransactionRunner;
    readonly settling: Pick<LocationSettling, "settleMember">;
    readonly changes: LocationChanges;
    readonly familySettings: LocationSettingsRepository;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#settings = dependencies.settings;
    this.#temporaryShares = dependencies.temporaryShares;
    this.#sharing = dependencies.sharing;
    this.#transactions = dependencies.transactions;
    this.#settling = dependencies.settling;
    this.#changes = dependencies.changes;
    this.#familySettings = dependencies.familySettings;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `LocationMemberNotAllowed` for a member who can't be named, `ChildWithoutControl` for a
   * Child without control who pauses or stops, and `SharedDevice` when a shared device's session
   * would let anyone new see the caller, or turn their location on.
   */
  execute(actor: Actor, change: SharingChange): OwnSharing {
    const now = this.#clock.now();
    const { result, shown } = this.#transactions.run(() =>
      this.#sharing.change(actor.familyId, actor.memberId, now, () => {
        const member = memberOf(this.#members, actor);
        this.#temporaryShares.deleteEnded(actor.familyId, actor.memberId, now);
        const snapshot = this.#sharing.read(actor.familyId);
        const before = snapshot.sharingOf(actor.memberId);
        const shareWith = allowedViewerIds(
          this.#members,
          member,
          change.shareWith,
          before.settings.chosenViewerIds,
        );
        const checkInRecipients = allowedViewerIds(
          this.#members,
          member,
          change.checkInRecipients,
          before.settings.checkInRecipientIds,
        );
        const withoutControl = isChildWithoutControl(member, before.settings);
        const pausedUntil = change.stopped
          ? null
          : activePause({ ...before.settings, pausedUntil: change.pausedUntil }, now);
        if (withoutControl && (change.stopped || pausedUntil !== null)) {
          throw new ChildWithoutControl();
        }
        const settings: SharingSettings = {
          ...(withoutControl
            ? before.settings
            : switched(member, before, switchChange(change.stopped, pausedUntil), now)),
          // On for shares only until they choose someone or switch it off, or on once those ended.
          onForSharesOnly:
            before.settings.onForSharesOnly &&
            !isStopped(before, now) &&
            !change.stopped &&
            shareWith.length === 0,
          // A Child without control always shares with every Parent, so only other Children count.
          chosenViewerIds: withoutControl
            ? shareWith.filter((viewerId) => this.#members.find(viewerId)?.role === "child")
            : shareWith,
          checkInRecipientIds: checkInRecipients,
        };
        const after = { ...before, settings };
        if (
          actor.sharedDevice &&
          (turnsOn(before, after, now) || addsViewers(member, before, after, snapshot.members, now))
        ) {
          throw new SharedDevice();
        }
        this.#settings.save(actor.familyId, settings);
        return ownSharingOf(
          this.#members,
          member,
          after,
          this.#familySettings.historyDays(actor.familyId),
          now,
        );
      }),
    );
    this.#settling.settleMember(actor.familyId, actor.memberId);
    publish(this.#changes, shown);
    this.#changes.ownLocationChanged(actor.memberId);
    return result;
  }
}

function switchChange(stopped: boolean, pausedUntil: Date | null): SwitchChange {
  if (stopped) return { to: "off" };
  return pausedUntil === null ? { to: "on" } : { to: "paused", until: pausedUntil };
}
