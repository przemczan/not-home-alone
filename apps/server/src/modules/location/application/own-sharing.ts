import { LocationMemberNotAllowed } from "../domain/errors.ts";
import {
  isChildWithoutControl,
  isEligibleViewer,
  isStopped,
  locationState,
  pauseEnd,
  type LocationMember,
  type LocationState,
  type MemberSharing,
  type TemporaryShare,
} from "../domain/who-sees-whom.ts";
import type { Members, NamedLocationMember } from "../ports/members.ts";
import type { Actor } from "./actor.ts";

/** A member's own sharing settings as they read them. */
export interface OwnSharing {
  readonly location: LocationState;
  readonly shareWith: readonly string[];
  readonly pausedUntil: Date | null;
  readonly stopped: boolean;
  /** Their temporary shares that haven't ended, oldest first. */
  readonly temporaryShares: readonly TemporaryShare[];
  readonly checkInRecipients: readonly string[];
  /** For a Child only. */
  readonly decidesOwnLocation?: boolean;
  readonly noticeShown: boolean;
  /** How many days of positions the family keeps. */
  readonly historyDays: number;
  /** The other members with view or edit: the only ones the caller may add to a list. */
  readonly membersWithAccess: readonly string[];
}

export function ownSharingOf(
  members: Members,
  member: LocationMember,
  sharing: MemberSharing,
  historyDays: number,
  now: Date,
): OwnSharing {
  const { settings } = sharing;
  return {
    location: locationState(member, sharing, now),
    shareWith: settings.chosenViewerIds,
    pausedUntil: pauseEnd(member, sharing, now),
    // Whatever is stored, a Child without control can't stop.
    stopped: !isChildWithoutControl(member, settings) && isStopped(sharing, now),
    temporaryShares: sharing.temporaryShares.filter(
      (share) => share.until === null || share.until > now,
    ),
    checkInRecipients: settings.checkInRecipientIds,
    ...(member.role === "child" ? { decidesOwnLocation: settings.decidesOwnLocation } : {}),
    noticeShown: settings.noticeShownAt !== null,
    historyDays,
    membersWithAccess: members
      .list()
      .filter((viewer) => isEligibleViewer(member, viewer))
      .map((viewer) => viewer.memberId),
  };
}

/** The signed-in member as location sees them; the route's guard let only a member through. */
export function memberOf(members: Members, actor: Actor): NamedLocationMember {
  const member = members.find(actor.memberId);
  if (member === undefined) throw new Error(`The caller ${actor.memberId} isn't a member.`);
  return member;
}

/**
 * The ids, once each, after checking every one names a member the caller may share with: known,
 * not removed, with view or edit, and not the caller. Ids in `alreadyNamed`, the list as saved, are
 * kept unchecked: a member set to none stays named, to see the caller again once set back, and
 * sending the list back as read mustn't be refused for them.
 */
export function allowedViewerIds(
  members: Members,
  sharer: LocationMember,
  memberIds: readonly string[],
  alreadyNamed: readonly string[] = [],
): readonly string[] {
  const unique = [...new Set(memberIds)];
  const refused = unique.filter((memberId) => {
    if (alreadyNamed.includes(memberId)) return false;
    const viewer = members.find(memberId);
    return viewer === undefined || !isEligibleViewer(sharer, viewer);
  });
  if (refused.length > 0) throw new LocationMemberNotAllowed(refused);
  return unique;
}
