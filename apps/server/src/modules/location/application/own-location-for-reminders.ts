import {
  LocationOff,
  OwnLocationFromSharedDevice,
  OwnLocationWithoutControl,
} from "../domain/errors.ts";
import {
  canShare,
  isChildWithoutControl,
  isTemporaryShareActive,
  locationState,
} from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import type { FamilySharing } from "./family-sharing.ts";
import type { LocationSwitch } from "./location-switch.ts";
import { memberOf } from "./own-sharing.ts";

/** Whether the caller's location is On, and why they can't turn it on in this session, if so. */
export interface OwnLocationSwitch {
  readonly on: boolean;
  readonly blockedBy: "view-only" | "child-without-control" | "shared-device" | null;
}

export interface OwnLocationDependencies {
  readonly members: Members;
  readonly sharing: FamilySharing;
  readonly locationSwitch: LocationSwitch;
  readonly clock: Clock;
}

/**
 * The old switch "Use my location for my own reminders", which the one switch replaced. It stays
 * for older apps (docs/location/decisions/0012-one-location-switch.md#older-apps-and-other-sides).
 */
export class OwnLocationForReminders {
  readonly #dependencies: OwnLocationDependencies;

  constructor(dependencies: OwnLocationDependencies) {
    this.#dependencies = dependencies;
  }

  read(actor: Actor): OwnLocationSwitch {
    const { members, sharing, clock } = this.#dependencies;
    const member = memberOf(members, actor);
    const memberSharing = sharing.read(actor.familyId).sharingOf(actor.memberId);
    if (isChildWithoutControl(member, memberSharing.settings)) {
      return { on: false, blockedBy: "child-without-control" };
    }
    if (!canShare(member)) return { on: false, blockedBy: "view-only" };
    return {
      on: locationState(member, memberSharing, clock.now()) === "on",
      blockedBy: actor.sharedDevice ? "shared-device" : null,
    };
  }

  /**
   * On turns the member's location On when that shows them to nobody; off changes nothing. Throws
   * `OwnLocationWithoutControl` or `OwnLocationFromSharedDevice` when switching it on isn't theirs
   * to do, and `LocationOff` when someone would see them.
   */
  set(actor: Actor, on: boolean): OwnLocationSwitch {
    const before = this.read(actor);
    if (!on) return before;
    if (before.blockedBy === "child-without-control") throw new OwnLocationWithoutControl();
    if (before.blockedBy === "shared-device") throw new OwnLocationFromSharedDevice();
    if (before.on) return before;
    if (this.#wouldShowThem(actor)) throw new LocationOff();
    const { locationSwitch } = this.#dependencies;
    locationSwitch.change(actor, { to: "on", shareWith: [], temporaryShareIds: [] });
    return this.read(actor);
  }

  #wouldShowThem({ familyId, memberId }: Actor): boolean {
    const { sharing, clock } = this.#dependencies;
    const { settings, temporaryShares } = sharing.read(familyId).sharingOf(memberId);
    return (
      settings.chosenViewerIds.length > 0 ||
      temporaryShares.some((share) => isTemporaryShareActive(share, clock.now()))
    );
  }
}
