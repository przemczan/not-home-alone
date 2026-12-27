import {
  ChildWithoutControl,
  ControlNotAllowed,
  LocationMemberNotFound,
} from "../domain/errors.ts";
import type { HomeOrAwayNow } from "../domain/home-or-away.ts";
import { isChildWithoutControl } from "../domain/who-sees-whom.ts";
import type { Connections, NamedConnection } from "../ports/connections.ts";
import type { HomeOrAwayChoiceRepository } from "../ports/home-or-away-choice-repository.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { Members, NamedLocationMember } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { FamilySharing } from "./family-sharing.ts";
import { memberOf } from "./own-sharing.ts";
import type { WhoIsHome } from "./who-is-home.ts";

/** A member's choice "Connections may know when I'm home", as whoever chooses reads it. */
export interface HomeOrAwayChoice {
  readonly connectionsMayKnow: boolean;
  readonly decidedBy: "member" | "parent";
  /** What connections are told now; null while they aren't told. */
  readonly now: HomeOrAwayNow | null;
  /** The connections that may know now. */
  readonly connections: readonly NamedConnection[];
}

export interface HomeOrAwayChoicesDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly choices: HomeOrAwayChoiceRepository;
  readonly whoIsHome: WhoIsHome;
  readonly connections: Connections;
  readonly notifications: LocationNotifications;
  readonly transactions: TransactionRunner;
}

/**
 * Each member's choice whether connections may know when they are home, off until chosen
 * (docs/integrations/home-assistant.md#who-chooses): their own, or a Parent's for a Child without
 * control. Changing it sends no event; turning it off works at once, as every answer and every
 * delivery of an event reads it.
 */
export class HomeOrAwayChoices {
  readonly #dependencies: HomeOrAwayChoicesDependencies;

  constructor(dependencies: HomeOrAwayChoicesDependencies) {
    this.#dependencies = dependencies;
  }

  /** The caller's own, which a Child without control reads too. */
  own(actor: Actor): HomeOrAwayChoice {
    return this.#choiceOf(actor.familyId, memberOf(this.#dependencies.members, actor));
  }

  /** Throws `ChildWithoutControl` for a Child a Parent decides for. */
  setOwn(actor: Actor, connectionsMayKnow: boolean): HomeOrAwayChoice {
    const { members, choices, transactions } = this.#dependencies;
    const member = memberOf(members, actor);
    transactions.run(() => {
      if (this.#parentDecidesFor(actor.familyId, member)) throw new ChildWithoutControl();
      choices.save(actor.familyId, member.memberId, connectionsMayKnow);
    });
    return this.#choiceOf(actor.familyId, member);
  }

  /**
   * A Child's, for a Parent. Throws `ControlNotAllowed` for any other caller and for a member who
   * decides alone, and `LocationMemberNotFound` for an unknown or removed one.
   */
  ofChild(actor: Actor, childId: string): HomeOrAwayChoice {
    return this.#choiceOf(actor.familyId, this.#parentAndChild(actor, childId).child);
  }

  /** Throws as `ofChild` does. The Child is told when it changes. */
  async setOfChild(
    actor: Actor,
    childId: string,
    connectionsMayKnow: boolean,
  ): Promise<HomeOrAwayChoice> {
    const { choices, transactions, notifications } = this.#dependencies;
    const { familyId } = actor;
    const { parent, child, changed } = transactions.run(() => {
      const both = this.#parentAndChild(actor, childId);
      const before = choices.chosenBy(familyId).has(childId);
      if (before !== connectionsMayKnow) choices.save(familyId, childId, connectionsMayKnow);
      return { ...both, changed: before !== connectionsMayKnow };
    });
    if (changed) {
      const kind = connectionsMayKnow ? "turned-on" : "turned-off";
      await notifications.homeOrAway({ kind, parentName: parent.displayName }, [childId]);
    }
    return this.#choiceOf(familyId, child);
  }

  #choiceOf(familyId: string, member: NamedLocationMember): HomeOrAwayChoice {
    const { choices, whoIsHome, connections } = this.#dependencies;
    const connectionsMayKnow = choices.chosenBy(familyId).has(member.memberId);
    return {
      connectionsMayKnow,
      decidedBy: this.#parentDecidesFor(familyId, member) ? "parent" : "member",
      now: connectionsMayKnow ? whoIsHome.of(familyId, member) : null,
      connections: connections.thatMayKnowWhoIsHome(),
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
