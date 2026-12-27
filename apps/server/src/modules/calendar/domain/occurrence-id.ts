import { isLocalDate, isLocalDateTime } from "./event-time.ts";

// One id for whatever an assistant can open or change, so the id a list or a search answers is all
// it needs: `<event id>`, `<event id>@<key>` for one day of a repeating event, or
// `outside-<id>-<start>`. A refresh gives an outside occurrence's id to another one, so its start is
// part of the name: an old name opens nothing rather than the wrong event.

const KEY_MARK = "@";
const OUTSIDE_ID = /^outside-(?<id>\d{1,15})-(?<start>[\dTZ:.-]{10,30})$/;

/** An event, or one of its occurrences by its key. */
export interface OccurrenceName {
  readonly eventId: string;
  /** Null for the event as a whole. */
  readonly key: string | null;
}

export function occurrenceIdOf({ eventId, key }: OccurrenceName): string {
  return key === null ? eventId : `${eventId}${KEY_MARK}${key}`;
}

/** Undefined when what follows the event's id is no occurrence's key. */
export function parseOccurrenceId(id: string): OccurrenceName | undefined {
  const mark = id.indexOf(KEY_MARK);
  if (mark === -1) return { eventId: id, key: null };
  const key = id.slice(mark + 1);
  if (!isLocalDate(key) && !isLocalDateTime(key)) return undefined;
  return { eventId: id.slice(0, mark), key };
}

/** An outside occurrence as its name holds it: `start` is its first day, or its moment in UTC. */
export interface OutsideOccurrenceName {
  readonly id: string;
  readonly start: string;
}

export function outsideOccurrenceNameOf(
  occurrence: { readonly id: string } & (
    | { readonly allDay: true; readonly startDate: string }
    | { readonly allDay: false; readonly startsAt: Date }
  ),
): OutsideOccurrenceName {
  return {
    id: occurrence.id,
    start: occurrence.allDay ? occurrence.startDate : occurrence.startsAt.toISOString(),
  };
}

export function outsideOccurrenceIdOf(
  occurrence: Parameters<typeof outsideOccurrenceNameOf>[0],
): string {
  const { id, start } = outsideOccurrenceNameOf(occurrence);
  return `outside-${id}-${start}`;
}

/** The outside occurrence's name, or undefined for an id of the family's events. */
export function parseOutsideOccurrenceId(outsideId: string): OutsideOccurrenceName | undefined {
  const { id, start } = OUTSIDE_ID.exec(outsideId)?.groups ?? {};
  return id === undefined || start === undefined ? undefined : { id, start };
}
