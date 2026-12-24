import {
  shownMemberColour,
  type CalendarBirthdayItem,
  type CalendarOccurrence,
  type Member,
  type OutsideOccurrence,
  type ShownMemberColour,
} from "@nothomealone/contracts";

/** The members' colours by id, in family order: the order they were added. */
export type MemberColours = ReadonlyMap<string, ShownMemberColour>;

export function memberColoursOf(
  members: readonly Pick<Member, "id" | "colour" | "customColour">[],
): MemberColours {
  return new Map(members.map((member) => [member.id, shownMemberColour(member)]));
}

type Whose =
  | Pick<CalendarOccurrence, "participantIds" | "ownerId">
  | Pick<CalendarBirthdayItem, "memberId">
  | Pick<OutsideOccurrence, "calendarId">;

/**
 * The members an occurrence belongs to: those taking part, or its owner when nobody does; a
 * profile birthday belongs to its member, and an outside calendar's event to nobody.
 */
function membersOf(occurrence: Whose): readonly string[] {
  if ("memberId" in occurrence) return [occurrence.memberId];
  if ("calendarId" in occurrence) return [];
  return occurrence.participantIds.length > 0 ? occurrence.participantIds : [occurrence.ownerId];
}

/** An occurrence's colours: one to draw it in, and a dot for each member it belongs to. */
export interface OccurrenceColours {
  readonly colour: ShownMemberColour | null;
  readonly dots: readonly ShownMemberColour[];
}

/**
 * The colours of the members an occurrence belongs to, in family order: it is drawn in the first
 * one's, with a dot for each. A member the list doesn't know, such as one not loaded yet, has none.
 */
export function coloursOf(occurrence: Whose, colours: MemberColours): OccurrenceColours {
  const belongsTo = new Set(membersOf(occurrence));
  const dots = [...colours]
    .filter(([memberId]) => belongsTo.has(memberId))
    .map(([, colour]) => colour);
  return { colour: dots[0] ?? null, dots };
}

/**
 * The occurrences of the members picked: those any of them takes part in, or own when nobody takes
 * part. Nobody picked keeps them all.
 */
export function ofMembers<T extends Whose>(
  occurrences: readonly T[],
  picked: readonly string[],
): readonly T[] {
  if (picked.length === 0) return occurrences;
  const pickedIds = new Set(picked);
  return occurrences.filter((occurrence) =>
    membersOf(occurrence).some((memberId) => pickedIds.has(memberId)),
  );
}
