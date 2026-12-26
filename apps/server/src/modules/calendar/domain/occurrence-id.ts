import { isLocalDate, isLocalDateTime } from "./event-time.ts";

// One id for whatever an assistant can open or change, so the id a list or a search answers is all
// it needs: `<event id>`, `<event id>@<key>` for one day of a repeating event, or `outside-<id>`.

const KEY_MARK = "@";
const OUTSIDE_ID = /^outside-(?<id>\d{1,15})$/;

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

export function outsideOccurrenceIdOf(id: string): string {
  return `outside-${id}`;
}

/** The outside occurrence's own id, or undefined for an id of the family's events. */
export function parseOutsideOccurrenceId(id: string): string | undefined {
  return OUTSIDE_ID.exec(id)?.groups?.["id"];
}
