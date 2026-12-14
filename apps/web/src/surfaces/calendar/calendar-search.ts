import { calendarViewKinds, type CalendarViewKind } from "@nothomealone/design-system";
import { z } from "zod";
import { calendarPath } from "./paths.ts";

/**
 * What the calendar screen shows, from its address
 * (`/calendar?view=month|week|day|list&date=YYYY-MM-DD&members=<id>,<id>&mine=1`): the view, the
 * day it shows, the members whose events it keeps, and whether only the member's own. Left out,
 * the view is the month and the day today in the zone shown.
 */
export interface CalendarSearch {
  readonly view?: CalendarViewKind;
  readonly date?: string;
  /**
   * Members by id, comma-separated in the order picked; left out keeps every member's events. Kept
   * as the address writes it: the router writes a list back as JSON.
   */
  readonly members?: string;
  /** `1`, as the router writes it back; a `true` would come back as `mine=true`. */
  readonly mine?: 1;
}

/** A change to what the screen shows: a field set to undefined leaves the address. */
export type CalendarSearchChange = {
  readonly [Field in keyof CalendarSearch]?: CalendarSearch[Field] | undefined;
};

/** The view the screen opens in without one in the address. */
export const defaultCalendarView: CalendarViewKind = "month";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

/** A real calendar date: `2026-02-30` is refused rather than rolled into March. */
function isDate(value: string): boolean {
  if (!datePattern.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// Each field is read on its own and falls back to nothing, so a hand-typed address with one bad
// part still opens the calendar with the rest of it. The router parses `mine=1` as the number 1.
const calendarSearchSchema = z.object({
  view: z.enum(calendarViewKinds).optional().catch(undefined),
  date: z.string().refine(isDate).optional().catch(undefined),
  members: z.string().optional().catch(undefined),
  mine: z
    .union([z.literal(1), z.literal("1"), z.literal(true)])
    .transform(() => 1 as const)
    .optional()
    .catch(undefined),
});

/** The members picked, by id; none keeps every member's events. */
export function pickedMembersOf(search: Pick<CalendarSearch, "members">): readonly string[] {
  return (search.members ?? "").split(",").filter((id) => id !== "");
}

/** Reads the calendar screen's search; anything unreadable is left out. */
export function validateCalendarSearch(search: Record<string, unknown>): CalendarSearch {
  const { view, date, members, mine } = calendarSearchSchema.parse(search);
  return {
    ...(view === undefined ? {} : { view }),
    ...(date === undefined ? {} : { date }),
    ...(members === undefined || pickedMembersOf({ members }).length === 0
      ? {}
      : { members: pickedMembersOf({ members }).join(",") }),
    ...(mine === undefined ? {} : { mine }),
  };
}

/**
 * The calendar screen showing `search`, as an address `Link` and `navigate` take as their `href`:
 * their `search` types know the platform's routes alone, so the search goes in the address.
 */
export function calendarViewHref({ view, date, members, mine }: CalendarSearchChange): string {
  const search = new URLSearchParams();
  if (view !== undefined) search.set("view", view);
  if (date !== undefined) search.set("date", date);
  if (members !== undefined && members !== "") search.set("members", members);
  if (mine === 1) search.set("mine", "1");
  const query = search.toString();
  return query === "" ? calendarPath : `${calendarPath}?${query}`;
}
