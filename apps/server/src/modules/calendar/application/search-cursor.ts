import { InvalidSearchCursor } from "../domain/errors.ts";

/** Where an event found stands in the results' order. */
export interface SearchPlace {
  /** Whether it is over, as of the search's moment. */
  readonly over: boolean;
  readonly start: Date;
  readonly eventId: string;
  /** Its occurrence's key; empty for an event that doesn't repeat. */
  readonly key: string;
}

/** The moment the first page was worked out at, and the last event of the page before. */
export interface SearchCursor {
  readonly now: Date;
  readonly place: SearchPlace;
}

/** The opaque `nextCursor` of a page of events found. */
export function searchCursorOf({ now, place }: SearchCursor): string {
  const { over, start, eventId, key } = place;
  const parts = [now.getTime(), over, start.getTime(), eventId, key];
  return Buffer.from(JSON.stringify(parts)).toString("base64url");
}

/**
 * The cursor a page gave before `present`. Throws `InvalidSearchCursor` for anything else, a moment
 * no page was worked out at included: repeating events are followed up to it, however far it is.
 */
export function parseSearchCursor(cursor: string, present: Date): SearchCursor {
  const parts = partsOf(cursor);
  if (!Array.isArray(parts) || parts.length !== 5) throw new InvalidSearchCursor();
  const [firstPageAt, over, start, eventId, key] = parts as unknown[];
  if (typeof over !== "boolean" || typeof eventId !== "string" || typeof key !== "string") {
    throw new InvalidSearchCursor();
  }
  const now = momentOf(firstPageAt);
  if (now.getTime() < 0 || now > present) throw new InvalidSearchCursor();
  return { now, place: { over, start: momentOf(start), eventId, key } };
}

function partsOf(cursor: string): unknown {
  try {
    return JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new InvalidSearchCursor();
  }
}

function momentOf(value: unknown): Date {
  const moment = new Date(typeof value === "number" ? value : Number.NaN);
  if (Number.isNaN(moment.getTime())) throw new InvalidSearchCursor();
  return moment;
}
