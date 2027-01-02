import {
  locationOffAt,
  locationOffReason,
  type PhoneStateReport,
  type Position,
} from "../domain/positions.ts";
import {
  canShare,
  isChildWithoutControl,
  sharingViewerIds,
  type LocationMember,
  type MemberSharing,
} from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationOffReminders } from "../ports/location-notifications.ts";
import type { Members, NamedLocationMember } from "../ports/members.ts";
import type {
  Families,
  PhoneStateRepository,
  PositionRepository,
} from "../ports/position-repository.ts";
import type { FamilySharing } from "./family-sharing.ts";

/** Whether the member is a Child without control: the only members whose location off is watched. */
export function isWatchedForLocationOff(member: LocationMember, sharing: MemberSharing): boolean {
  return canShare(member) && isChildWithoutControl(member, sharing.settings);
}

/** The Parents who see the Child's position now, whom `child-location-off` tells. */
export function parentsWhoSee(
  child: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): readonly string[] {
  const viewerIds = sharingViewerIds(child, sharing, family, now);
  return family
    .filter((member) => member.role === "parent" && viewerIds.has(member.memberId))
    .map((member) => member.memberId);
}

/**
 * Watches a Child without control for their location going off for want of a new position
 * (docs/location/spec.md#notifications): keeps their reminder for when `locationOffAt` says,
 * and tells, when the reminder comes, whether it still holds.
 */
export class LocationOffWatch {
  readonly #members: Members;
  readonly #sharing: FamilySharing;
  readonly #positions: PositionRepository;
  readonly #phoneStates: PhoneStateRepository;
  readonly #families: Families;
  readonly #reminders: LocationOffReminders;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: Members;
    readonly sharing: FamilySharing;
    readonly positions: PositionRepository;
    readonly phoneStates: PhoneStateRepository;
    readonly families: Families;
    readonly reminders: LocationOffReminders;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#sharing = dependencies.sharing;
    this.#positions = dependencies.positions;
    this.#phoneStates = dependencies.phoneStates;
    this.#families = dependencies.families;
    this.#reminders = dependencies.reminders;
    this.#clock = dependencies.clock;
  }

  /**
   * Sets the member's reminder after their newest position or phone state changed, inside the
   * change's transaction: due at `locationOffAt` while their location is on, none
   * while it is already off, for a member not watched, or before their first position.
   */
  follow(
    member: NamedLocationMember,
    sharing: MemberSharing,
    family: readonly LocationMember[],
    state: { readonly latest: Position | undefined; readonly phone: PhoneStateReport | null },
    now: Date,
  ): void {
    const { latest, phone } = state;
    if (
      !isWatchedForLocationOff(member, sharing) ||
      latest === undefined ||
      locationOffReason(latest, phone, now) !== null
    ) {
      this.#reminders.cancel(member.memberId);
      return;
    }
    this.#remindWhenOff(member, sharing, family, latest, now);
  }

  /**
   * Sets the member's reminder after a change that came from no phone, such as a Parent taking
   * control back, so Parents are told even if the phone stays silent. While the location is already
   * off it leaves the reminder as it is: one due now may not have been sent yet.
   */
  settle(
    familyId: string,
    member: NamedLocationMember,
    sharing: MemberSharing,
    family: readonly LocationMember[],
    now: Date,
  ): void {
    if (!isWatchedForLocationOff(member, sharing)) return;
    const latest = this.#positions.latestOf(familyId, member.memberId);
    if (latest === undefined) return;
    const phone = this.#phoneStates.find(familyId, member.memberId);
    if (locationOffReason(latest, phone, now) !== null) return;
    this.#remindWhenOff(member, sharing, family, latest, now);
  }

  #remindWhenOff(
    member: NamedLocationMember,
    sharing: MemberSharing,
    family: readonly LocationMember[],
    latest: Position,
    now: Date,
  ): void {
    this.#reminders.remindAt({
      childId: member.memberId,
      childName: member.displayName,
      parentIds: parentsWhoSee(member, sharing, family, now),
      moment: locationOffAt(latest),
    });
  }

  /** Removes the member's reminder, such as when their history is deleted. */
  forget(memberId: string): void {
    this.#reminders.cancel(memberId);
  }

  /**
   * Whether the recipient is still to hear that the Child's location is off: the Child is still
   * without control, the recipient still sees them, and their location is off now.
   */
  stillOff(childId: string, recipientId: string): boolean {
    const familyId = this.#families.familyOf(childId);
    const child = this.#members.find(childId);
    if (familyId === undefined || child === undefined) return false;
    const now = this.#clock.now();
    const snapshot = this.#sharing.read(familyId);
    const sharing = snapshot.sharingOf(childId);
    if (!isWatchedForLocationOff(child, sharing)) return false;
    if (!sharingViewerIds(child, sharing, snapshot.members, now).has(recipientId)) return false;
    const latest = this.#positions.latestOf(familyId, childId);
    return locationOffReason(latest, this.#phoneStates.find(familyId, childId), now) !== null;
  }
}
