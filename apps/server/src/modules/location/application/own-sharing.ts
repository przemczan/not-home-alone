import { LocationMemberNotAllowed } from "../domain/errors.ts";
import {
  activePause,
  isEligibleViewer,
  type LocationMember,
  type MemberSharing,
  type TemporaryShare,
} from "../domain/who-sees-whom.ts";
import type { Members, NamedLocationMember } from "../ports/members.ts";
import type { Actor } from "./actor.ts";

/** A member's own sharing settings as they read them. */
export interface OwnSharing {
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
}

export function ownSharingOf(
  member: LocationMember,
  sharing: MemberSharing,
  historyDays: number,
  now: Date,
): OwnSharing {
  const { settings } = sharing;
  return {
    shareWith: settings.chosenViewerIds,
    pausedUntil: activePause(settings, now),
    stopped: settings.stopped,
    temporaryShares: sharing.temporaryShares.filter(
      (share) => share.until === null || share.until > now,
    ),
    checkInRecipients: settings.checkInRecipientIds,
    ...(member.role === "child" ? { decidesOwnLocation: settings.decidesOwnLocation } : {}),
    noticeShown: settings.noticeShownAt !== null,
    historyDays,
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
