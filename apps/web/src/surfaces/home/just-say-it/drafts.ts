import type {
  CreateCalendarEvent,
  CreateTask,
  SuggestedPerson,
  Suggestion,
  UnitKey,
} from "@nothomealone/contracts";
import type { NewShoppingItem } from "../../../api/shopping-list.ts";
import { formatQuantity, parseQuantity } from "../../../shell/item-amount.ts";

/** A suggested event as the member may change it, its times on its own zone's wall clock. */
export interface EventDraft {
  readonly kind: "event";
  readonly title: string;
  readonly place: string;
  readonly allDay: boolean;
  /** `YYYY-MM-DD`, or "" while it is typed again. */
  readonly startDate: string;
  /** `HH:mm`; kept while all day, for when the member switches that off. */
  readonly startTime: string;
  readonly endDate: string;
  readonly endTime: string;
  /** Null for an event suggested as all day, which then takes the family's. */
  readonly timeZone: string | null;
  /** Set for an event suggested over days, or once made all day: `asksForLastDay` then stays true. */
  readonly showsLastDay: boolean;
  /** The last whole start, in minutes, which the end moves with. */
  readonly anchor: number;
  readonly people: readonly SuggestedPerson[];
}

export interface ShoppingItemDraft {
  readonly kind: "shopping-item";
  readonly name: string;
  /** As typed; empty for none said. */
  readonly quantity: string;
  readonly unit: UnitKey | null;
  /** The list chosen; undefined for the one offered first, "" for one still to choose. */
  readonly listId: string | undefined;
}

export interface TaskDraft {
  readonly kind: "task";
  readonly title: string;
  /** `YYYY-MM-DD`, or "" for none. */
  readonly dueDate: string;
  /** `HH:mm`, or "" for none. */
  readonly dueTime: string;
  /** Null for anyone. */
  readonly person: SuggestedPerson | null;
}

export type Draft = EventDraft | ShoppingItemDraft | TaskDraft;

/** A wall clock's date and time in minutes, to compare and move; undefined while one is missing. */
function minutesOf(date: string, time: string): number | undefined {
  const at = Date.parse(`${date}T${time}Z`);
  return Number.isNaN(at) ? undefined : at / 60_000;
}

/** Splits `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm`, a date alone taking `timeIfNone`. */
function splitLocal(local: string, timeIfNone: string) {
  const [date = "", time = timeIfNone] = local.split("T");
  return { date, time };
}

export function draftOf(suggestion: Suggestion, language: string): Draft {
  switch (suggestion.kind) {
    case "event": {
      const start = splitLocal(suggestion.start, "09:00");
      const end = splitLocal(suggestion.end, "10:00");
      return {
        kind: "event",
        title: suggestion.title,
        place: suggestion.place,
        allDay: suggestion.allDay,
        startDate: start.date,
        startTime: start.time,
        endDate: end.date,
        endTime: end.time,
        timeZone: suggestion.timeZone,
        showsLastDay: suggestion.allDay || start.date !== end.date,
        anchor: minutesOf(start.date, start.time) ?? 0,
        people: suggestion.people,
      };
    }
    case "shopping-item":
      return {
        kind: "shopping-item",
        name: suggestion.name,
        quantity: suggestion.quantity === null ? "" : formatQuantity(suggestion.quantity, language),
        unit: suggestion.unit,
        listId: undefined,
      };
    default:
      return {
        kind: "task",
        title: suggestion.title,
        dueDate: suggestion.dueDate ?? "",
        dueTime: suggestion.dueTime ?? "",
        person: suggestion.person,
      };
  }
}

export function titleOf(draft: Draft): string {
  return (draft.kind === "shopping-item" ? draft.name : draft.title).trim();
}

/** The event with another start; its end moves with it, so it keeps its length. */
export function withStart(
  draft: EventDraft,
  start: Partial<Pick<EventDraft, "startDate" | "startTime">>,
): EventDraft {
  const next = { ...draft, ...start };
  const startsAt = minutesOf(next.startDate, next.startTime);
  const endsAt = minutesOf(draft.endDate, draft.endTime);
  if (startsAt === undefined) return next;
  if (endsAt === undefined) return { ...next, anchor: startsAt };
  const [endDate = "", endTime = ""] = new Date((endsAt + startsAt - draft.anchor) * 60_000)
    .toISOString()
    .slice(0, "YYYY-MM-DDTHH:mm".length)
    .split("T");
  return { ...next, endDate, endTime, anchor: startsAt };
}

/**
 * Whether the form asks for the last day too: an event within one day has none to choose, until its
 * end is moved before its start, which only another day puts right.
 */
export function asksForLastDay(draft: EventDraft): boolean {
  return (
    draft.showsLastDay ||
    (draft.startDate !== "" && draft.endDate !== draft.startDate) ||
    fieldErrorsOf(draft).end === "calendar:form.endsBeforeStart"
  );
}

/** The translation keys of what is wrong with a draft's fields, by field; empty when nothing is. */
export type FieldErrors = Partial<Record<"title" | "quantity" | "start" | "end", string>>;

export function fieldErrorsOf(draft: Draft): FieldErrors {
  const untitled = titleOf(draft) === "";
  switch (draft.kind) {
    case "event": {
      const start = minutesOf(draft.startDate, draft.allDay ? "00:00" : draft.startTime);
      const end = minutesOf(draft.endDate, draft.allDay ? "00:00" : draft.endTime);
      return {
        ...(untitled ? { title: "calendar:form.needsTitle" } : {}),
        ...(start === undefined ? { start: "calendar:form.needsStart" } : {}),
        ...(end === undefined ? { end: "calendar:form.needsEnd" } : {}),
        ...(start !== undefined && end !== undefined && end < start
          ? { end: "calendar:form.endsBeforeStart" }
          : {}),
      };
    }
    case "shopping-item":
      return {
        ...(untitled ? { title: "justSayIt.fields.needsName" } : {}),
        ...(draft.quantity.trim() !== "" && parseQuantity(draft.quantity) === undefined
          ? { quantity: "shopping-list:item.quantityInvalid" }
          : {}),
      };
    default:
      return untitled ? { title: "tasks:form.titleRequired" } : {};
  }
}

/** The first person named whom the member still has to choose; undefined when there is none. */
export function unclearPersonOf(draft: Draft): SuggestedPerson | undefined {
  const people =
    draft.kind === "event" ? draft.people : draft.kind === "task" ? [draft.person] : [];
  return people.find((person) => person?.memberId === null) ?? undefined;
}

/** The draft with a member, or nobody, in place of the first person still to choose. */
export function withPersonChosen<PersonDraft extends EventDraft | TaskDraft>(
  draft: PersonDraft,
  chosen: SuggestedPerson | null,
): PersonDraft {
  if (draft.kind === "task") return { ...draft, person: chosen };
  const unclear = unclearPersonOf(draft);
  return {
    ...draft,
    people: draft.people.flatMap((person) => {
      if (person !== unclear) return [person];
      return chosen === null ? [] : [chosen];
    }),
  };
}

/** The members a draft's event is for, each once. */
export function memberIdsOf(draft: EventDraft): string[] {
  return [...new Set(draft.people.flatMap(({ memberId }) => memberId ?? []))];
}

/** The event to add; what the member wasn't shown takes the server's defaults, as New event does. */
export function newEventOf(draft: EventDraft): CreateCalendarEvent {
  return {
    title: draft.title.trim(),
    place: draft.place,
    ...(draft.allDay
      ? { allDay: true, start: draft.startDate, end: draft.endDate }
      : {
          allDay: false,
          start: `${draft.startDate}T${draft.startTime}`,
          end: `${draft.endDate}T${draft.endTime}`,
          ...(draft.timeZone === null ? {} : { timeZone: draft.timeZone }),
        }),
    participants: memberIdsOf(draft),
  };
}

export function newItemOf(draft: ShoppingItemDraft): NewShoppingItem {
  const quantity = parseQuantity(draft.quantity);
  return {
    name: draft.name.trim(),
    ...(quantity === undefined ? {} : { quantity }),
    ...(draft.unit === null ? {} : { unit: draft.unit }),
  };
}

export function newTaskOf(draft: TaskDraft): CreateTask {
  return {
    title: draft.title.trim(),
    assigneeId: draft.person?.memberId ?? null,
    dueDate: draft.dueDate || null,
    dueTime: draft.dueDate === "" ? null : draft.dueTime || null,
  };
}
