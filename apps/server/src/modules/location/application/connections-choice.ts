import {
  ChildWithoutControl,
  ConnectionsChoiceFromSharedDevice,
  ControlNotAllowed,
  LocationMemberNotFound,
} from "../domain/errors.ts";
import type { UnknownReason } from "../domain/connection-places.ts";
import type { StoredPlace } from "../domain/places.ts";
import { isChildWithoutControl } from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { Connections, NamedConnection } from "../ports/connections.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { Members, NamedLocationMember } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConnectionsConsents } from "./connections-consents.ts";
import type { FamilySharing } from "./family-sharing.ts";
import type { LocationSettling } from "./location-settling.ts";
import { memberOf } from "./own-sharing.ts";
import type { MemberAtPlace, PlacesForConnections } from "./places-for-connections.ts";

/** "Connections may know which places I'm at", as whoever chooses reads it. */
export interface ConnectionsChoice {
  readonly mayKnow: boolean;
  /** Whether the member's phone may send for it while they don't share. */
  readonly withoutSharing: boolean;
  readonly decidedBy: "member" | "parent";
  /** The connections that ask for it now. */
  readonly connections: readonly NamedConnection[];
  /** The ticked places, by name. */
  readonly places: readonly StoredPlace[];
  /** What connections are told now; null while the choice is off. */
  readonly told: readonly MemberAtPlace[] | null;
  readonly unknownBecause: UnknownReason | null;
}

export interface ConnectionsChoicesDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly choices: ConnectionsChoiceRepository;
  readonly placesForConnections: PlacesForConnections;
  readonly consents: ConnectionsConsents;
  readonly connections: Connections;
  readonly notifications: LocationNotifications;
  readonly transactions: TransactionRunner;
  readonly settling: Pick<LocationSettling, "settleMember">;
  readonly changes: LocationChanges;
  readonly clock: Clock;
}

/**
 * Each member's choice whether connections may know which ticked places they are at, off until
 * chosen (docs/integrations/decisions/0008-places-for-connections.md#the-choice): their own, or a
 * Parent's for a Child without control. Changing it sends connections no event; turning it off works at once,
 * as every answer and every delivery of an event reads it.
 */
export class ConnectionsChoices {
  readonly #dependencies: ConnectionsChoicesDependencies;

  constructor(dependencies: ConnectionsChoicesDependencies) {
    this.#dependencies = dependencies;
  }

  /** The caller's own, which a Child without control reads too. */
  own(actor: Actor): ConnectionsChoice {
    return this.#choiceOf(actor.familyId, memberOf(this.#dependencies.members, actor));
  }

  /**
   * A yes also lets the member's phone send for it without sharing. Throws `ChildWithoutControl`
   * for a Child a Parent decides for, and `ConnectionsChoiceFromSharedDevice` for a yes from a
   * shared device.
   */
  setOwn(actor: Actor, mayKnow: boolean): ConnectionsChoice {
    const { members, consents, transactions, clock } = this.#dependencies;
    const { familyId } = actor;
    const member = memberOf(members, actor);
    transactions.run(() => {
      if (this.#parentDecidesFor(familyId, member)) throw new ChildWithoutControl();
      if (mayKnow && actor.sharedDevice) throw new ConnectionsChoiceFromSharedDevice();
      consents.saveOwn(familyId, member, mayKnow, clock.now());
    });
    this.#changed(familyId, member.memberId);
    return this.#choiceOf(familyId, member);
  }

  /**
   * A Child's, for a Parent. Throws `ControlNotAllowed` for any other caller and for a member who
   * decides alone, and `LocationMemberNotFound` for an unknown or removed one.
   */
  ofChild(actor: Actor, childId: string): ConnectionsChoice {
    return this.#choiceOf(actor.familyId, this.#parentAndChild(actor, childId).child);
  }

  /** Throws as `ofChild` does. It never covers sending without sharing. The Child is told. */
  async setOfChild(actor: Actor, childId: string, mayKnow: boolean): Promise<ConnectionsChoice> {
    const { choices, consents, transactions, notifications, clock } = this.#dependencies;
    const { familyId } = actor;
    const { parent, child, changed } = transactions.run(() => {
      const both = this.#parentAndChild(actor, childId);
      const before = choices.of(familyId, childId).mayKnow;
      if (before !== mayKnow) {
        consents.saveForChild(familyId, both.child, mayKnow, clock.now());
      }
      return { ...both, changed: before !== mayKnow };
    });
    if (changed) {
      this.#changed(familyId, childId);
      const kind = mayKnow ? "turned-on" : "turned-off";
      await notifications.connectionsNews({ kind, parentName: parent.displayName }, [childId]);
    }
    return this.#choiceOf(familyId, child);
  }

  #changed(familyId: string, memberId: string): void {
    const { settling, changes } = this.#dependencies;
    settling.settleMember(familyId, memberId);
    changes.ownLocationChanged(memberId);
  }

  #choiceOf(familyId: string, member: NamedLocationMember): ConnectionsChoice {
    const { choices, placesForConnections, connections } = this.#dependencies;
    const { mayKnow, withoutSharingSince } = choices.of(familyId, member.memberId);
    const told = mayKnow ? placesForConnections.toldOf(familyId, member) : null;
    return {
      mayKnow,
      withoutSharing: withoutSharingSince !== null,
      decidedBy: this.#parentDecidesFor(familyId, member) ? "parent" : "member",
      connections: connections.thatMayKnowWhoIsHome(),
      places: placesForConnections.ticked(familyId),
      told: told?.places ?? null,
      unknownBecause: told?.unknownBecause ?? null,
    };
  }

  #parentDecidesFor(familyId: string, member: NamedLocationMember): boolean {
    const { settings } = this.#dependencies.sharing.read(familyId).sharingOf(member.memberId);
    return isChildWithoutControl(member, settings);
  }

  #parentAndChild(
    actor: Actor,
    childId: string,
  ): { readonly parent: NamedLocationMember; readonly child: NamedLocationMember } {
    const { members } = this.#dependencies;
    const parent = memberOf(members, actor);
    if (parent.role !== "parent") {
      throw new ControlNotAllowed("Only a Parent chooses what connections may know of a Child.");
    }
    const child = members.find(childId);
    if (child === undefined) throw new LocationMemberNotFound();
    if (!this.#parentDecidesFor(actor.familyId, child)) {
      throw new ControlNotAllowed("This member decides alone what connections may know of them.");
    }
    return { parent, child };
  }
}
