import { ParticipantNotAllowed } from "../domain/errors.ts";
import { mayTakePart } from "../domain/event-permissions.ts";
import type { Member, Members } from "../ports/members.ts";

/**
 * Throws `ParticipantNotAllowed` for a member newly taking part who may not: removed, unknown, or
 * with none on the calendar. Those already taking part stay, a removed one too, so a change of
 * other fields never fails on them. Being an admin adds nothing to a module permission.
 */
export function checkParticipants(
  members: Members,
  participantIds: readonly string[],
  alreadyTakingPart: readonly string[] = [],
): void {
  const kept = new Set(alreadyTakingPart);
  for (const memberId of participantIds) {
    if (kept.has(memberId)) continue;
    const member = members.find(memberId);
    if (member === undefined || !takesPart(members, member)) {
      throw new ParticipantNotAllowed(
        "Only a member with view or edit on the calendar takes part.",
      );
    }
  }
}

/** The members who may take part in an event: those with view or edit on the calendar, by display name. */
export class ListParticipants {
  readonly #members: Members;

  constructor(members: Members) {
    this.#members = members;
  }

  execute(): Member[] {
    return this.#members
      .list()
      .filter((member) => takesPart(this.#members, member))
      .toSorted(
        (one, other) =>
          one.displayName.localeCompare(other.displayName) ||
          (one.memberId < other.memberId ? -1 : one.memberId > other.memberId ? 1 : 0),
      );
  }
}

function takesPart(members: Members, member: Member): boolean {
  return mayTakePart(members.permissionOf({ ...member, isAdmin: false }));
}
