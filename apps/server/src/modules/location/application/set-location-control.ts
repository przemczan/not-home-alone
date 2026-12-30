import { ControlNotAllowed, LocationMemberNotFound } from "../domain/errors.ts";
import {
  isEligibleViewer,
  SINCE_ALWAYS,
  type LocationMember,
  type SharingSettings,
} from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { ControlChange, LocationNotifications } from "../ports/location-notifications.ts";
import type { Members, NamedLocationMember } from "../ports/members.ts";
import type { SharingSettingsRepository } from "../ports/sharing-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { publish, type FamilySharing } from "./family-sharing.ts";
import type { LocationSettling } from "./location-settling.ts";
import { memberOf } from "./own-sharing.ts";

/**
 * Sets a Child's "Decides about their own location", which any Parent does alone
 * (docs/location/decisions/0002-child-control-and-consent.md).
 */
export class SetLocationControl {
  readonly #members: Members;
  readonly #settings: SharingSettingsRepository;
  readonly #sharing: FamilySharing;
  readonly #choices: ConnectionsChoiceRepository;
  readonly #transactions: TransactionRunner;
  readonly #settling: Pick<LocationSettling, "settleMember">;
  readonly #changes: LocationChanges;
  readonly #notifications: LocationNotifications;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: Members;
    readonly settings: SharingSettingsRepository;
    readonly sharing: FamilySharing;
    readonly choices: ConnectionsChoiceRepository;
    readonly transactions: TransactionRunner;
    readonly settling: Pick<LocationSettling, "settleMember">;
    readonly changes: LocationChanges;
    readonly notifications: LocationNotifications;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#settings = dependencies.settings;
    this.#sharing = dependencies.sharing;
    this.#choices = dependencies.choices;
    this.#transactions = dependencies.transactions;
    this.#settling = dependencies.settling;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ControlNotAllowed` for a caller who isn't a Parent or a member who isn't a Child, and
   * `LocationMemberNotFound` for an unknown or removed one. Setting what is set already changes
   * nothing and tells no one.
   */
  async execute(actor: Actor, childId: string, decidesOwnLocation: boolean): Promise<void> {
    const { parent, child } = parentAndChild(this.#members, actor, childId);
    const now = this.#clock.now();
    const { result: changed, shown } = this.#transactions.run(() =>
      this.#sharing.change(actor.familyId, childId, now, () => {
        const settings = this.#sharing.read(actor.familyId).sharingOf(childId).settings;
        if (settings.decidesOwnLocation === decidesOwnLocation) return false;
        const family = this.#members.list();
        this.#settings.save(
          actor.familyId,
          decidesOwnLocation ? handedOver(child, settings, family) : takenBack(settings, family),
        );
        if (!decidesOwnLocation) this.#endSendingWithoutSharing(actor.familyId, childId);
        return true;
      }),
    );
    if (!changed) return;
    this.#settling.settleMember(actor.familyId, childId);
    publish(this.#changes, shown);
    this.#changes.ownLocationChanged(childId);
    const change = controlChange(parent, child, this.#members.list());
    if (decidesOwnLocation) await this.#notifications.controlHandedOver(change);
    else await this.#notifications.controlTakenBack(change);
    await this.#tellWhoDecidesNow(actor.familyId, change, decidesOwnLocation);
  }

  /** A Child without control always shares, so their own yes to sending without it ends here. */
  #endSendingWithoutSharing(familyId: string, childId: string): void {
    const consent = this.#choices.of(familyId, childId);
    if (consent.withoutSharingSince === null) return;
    this.#choices.save(familyId, childId, { ...consent, withoutSharingSince: null });
  }

  /**
   * What connections may know of the Child stays as it was, so whoever decides about it now is told
   * while they may know (docs/integrations/decisions/0008-places-for-connections.md#the-choice).
   */
  async #tellWhoDecidesNow(
    familyId: string,
    { parentId, parentName, childId, childName, otherParentIds }: ControlChange,
    decidesOwnLocation: boolean,
  ): Promise<void> {
    if (!this.#choices.chosenBy(familyId).has(childId)) return;
    if (decidesOwnLocation) {
      await this.#notifications.connectionsNews({ kind: "child-decides", parentName }, [childId]);
    } else {
      await this.#notifications.connectionsNews({ kind: "parents-decide", childName }, [
        parentId,
        ...otherParentIds,
      ]);
    }
  }
}

/** Reads a Child's "Decides about their own location", for a Parent. */
export class GetLocationControl {
  readonly #members: Members;
  readonly #sharing: FamilySharing;

  constructor(dependencies: { readonly members: Members; readonly sharing: FamilySharing }) {
    this.#members = dependencies.members;
    this.#sharing = dependencies.sharing;
  }

  /** Throws as `SetLocationControl` does, for the same callers and members. */
  execute(actor: Actor, childId: string): boolean {
    parentAndChild(this.#members, actor, childId);
    return this.#sharing.read(actor.familyId).sharingOf(childId).settings.decidesOwnLocation;
  }
}

/**
 * The caller, a Parent, and the Child named. Throws `ControlNotAllowed` for a caller who isn't a
 * Parent or a member who isn't a Child, and `LocationMemberNotFound` for an unknown or removed one.
 */
function parentAndChild(
  members: Members,
  actor: Actor,
  childId: string,
): { readonly parent: NamedLocationMember; readonly child: NamedLocationMember } {
  const parent = memberOf(members, actor);
  if (parent.role !== "parent") {
    throw new ControlNotAllowed("Only a Parent decides who decides about a Child's location.");
  }
  const child = members.find(childId);
  if (child === undefined) throw new LocationMemberNotFound();
  if (child.role !== "child") {
    throw new ControlNotAllowed("Only a Child's location is decided about by a Parent.");
  }
  return { parent, child };
}

/** The Child goes on sharing with every Parent who sees them now, until they change it. */
function handedOver(
  child: LocationMember,
  settings: SharingSettings,
  family: readonly LocationMember[],
): SharingSettings {
  const parentIds = family
    .filter((member) => member.role === "parent" && isEligibleViewer(child, member))
    .map((member) => member.memberId);
  return {
    ...settings,
    decidesOwnLocation: true,
    chosenViewerIds: [...new Set([...settings.chosenViewerIds, ...parentIds])],
    pausedUntil: null,
    stopped: false,
    // They shared all along, so their tracks go on without a break.
    onSince: SINCE_ALWAYS,
    onForSharesOnly: false,
  };
}

/**
 * The Child shares with every Parent again, with no pause or stop left; of their choices, only the
 * other Children still count.
 */
function takenBack(settings: SharingSettings, family: readonly LocationMember[]): SharingSettings {
  const childIds = new Set(
    family.filter((member) => member.role === "child").map((member) => member.memberId),
  );
  return {
    ...settings,
    decidesOwnLocation: false,
    chosenViewerIds: settings.chosenViewerIds.filter((viewerId) => childIds.has(viewerId)),
    pausedUntil: null,
    stopped: false,
    // They shared all along, so their tracks go on without a break.
    onSince: SINCE_ALWAYS,
    onForSharesOnly: false,
  };
}

function controlChange(
  parent: NamedLocationMember,
  child: NamedLocationMember,
  family: readonly NamedLocationMember[],
): ControlChange {
  return {
    parentId: parent.memberId,
    parentName: parent.displayName,
    childId: child.memberId,
    childName: child.displayName,
    otherParentIds: family
      .filter((member) => member.role === "parent" && member.memberId !== parent.memberId)
      .map((member) => member.memberId),
  };
}
