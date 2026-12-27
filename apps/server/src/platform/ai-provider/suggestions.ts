import {
  dueDateSchema,
  dueTimeSchema,
  eventPlaceSchema,
  eventTitleSchema,
  itemNameSchema,
  QUANTITY_DECIMAL_PLACES,
  quantitySchema,
  suggestionKinds,
  SUGGESTIONS_MAX,
  suggestionSchema,
  taskTitleSchema,
  unitKeySchema,
  type EventSuggestion,
  type ShoppingItemSuggestion,
  type SuggestedPerson,
  type Suggestion,
  type SuggestionKind,
  type TaskSuggestion,
} from "@nothomealone/contracts";
import { z } from "zod";
import { normalisedName, wordsOf } from "../search/word-match.ts";
import { addDays, localDay, localTime, zonedTime } from "../zoned-time.ts";
import { SPEAKER } from "./question.ts";

/** Who the names in an answer may be. */
export interface NamedMember {
  readonly memberId: string;
  readonly displayName: string;
}

/** What the server knows and the provider wasn't told, to turn its answer into suggestions. */
export interface SuggestionContext {
  readonly kinds: readonly SuggestionKind[];
  /** The member who typed the sentence. */
  readonly memberId: string;
  readonly memberTimeZone: string;
  readonly familyTimeZone: string;
  /** The members who may take part in an event, and those a task may be given to. */
  readonly eventMembers: readonly NamedMember[];
  readonly taskMembers: readonly NamedMember[];
}

/** The entries of an answer that are read: a few more than are shown, as some may not hold. */
const ENTRIES_READ_MAX = 5 * SUGGESTIONS_MAX;
const PEOPLE_MAX = 20;
const PERSON_NAME_MAX_LENGTH = 100;

const optionalText = z.string().trim().catch("");

/** An answer's entry as read: a field that is missing or of another type counts as not said. */
const entrySchema = z.object({
  kind: z.enum(suggestionKinds),
  title: z.string(),
  date: optionalText,
  time: optionalText,
  endDate: optionalText,
  endTime: optionalText,
  place: optionalText,
  quantity: z.number().catch(0),
  unit: optionalText,
  people: z.array(z.string()).catch([]),
});
type Entry = z.infer<typeof entrySchema>;

const answerSchema = z.object({ suggestions: z.array(z.unknown()) });

/**
 * The suggestions of a provider's answer, each field checked by the API's own rules, or null when
 * the answer can't be used: it isn't what was asked for, or none of what it suggests holds. A
 * field that isn't valid is left out; a suggestion without a valid title, or an event without a
 * day, is dropped.
 */
export function suggestionsOf(answer: unknown, context: SuggestionContext): Suggestion[] | null {
  const parsed = answerSchema.safeParse(answer);
  if (!parsed.success) return null;
  const entries = parsed.data.suggestions
    .slice(0, ENTRIES_READ_MAX)
    .map((entry) => entrySchema.safeParse(entry).data);
  const isUnasked = (entry: Entry | undefined): boolean =>
    entry !== undefined && !context.kinds.includes(entry.kind);
  // What the member can't add is no fault of the answer: nothing to add was found.
  if (entries.every(isUnasked)) return [];
  const suggestions = entries
    .map((entry) =>
      entry === undefined || isUnasked(entry) ? undefined : suggestionOf(entry, context),
    )
    .filter((suggestion) => suggestion !== undefined);
  return suggestions.length === 0 ? null : suggestions.slice(0, SUGGESTIONS_MAX);
}

function suggestionOf(entry: Entry, context: SuggestionContext): Suggestion | undefined {
  // A time worked out from a valid one may not hold itself, as the day after 9999-12-31.
  return suggestionSchema.safeParse(readAs[entry.kind](entry, context)).data;
}

const readAs: Readonly<
  Record<SuggestionKind, (entry: Entry, context: SuggestionContext) => Suggestion | undefined>
> = { event: eventOf, "shopping-item": shoppingItemOf, task: taskOf };

function eventOf(entry: Entry, context: SuggestionContext): EventSuggestion | undefined {
  const title = eventTitleSchema.safeParse(entry.title);
  const date = dayOf(entry.date);
  if (!title.success || date === undefined) return undefined;
  const time = timeOf(entry.time);
  const endDate = dayOf(entry.endDate);
  const times =
    time === undefined
      ? {
          allDay: true,
          start: date,
          end: endDate !== undefined && endDate > date ? endDate : date,
          timeZone: null,
        }
      : {
          allDay: false,
          start: `${date}T${time}`,
          end: endOf({ date, time }, endDate, timeOf(entry.endTime)),
          timeZone: context.memberTimeZone,
        };
  return {
    kind: "event",
    title: title.data,
    place: eventPlaceSchema.safeParse(entry.place).data ?? "",
    ...times,
    people: peopleOf(entry.people, context.eventMembers, context.memberId),
  };
}

/** When a timed event ends: an hour after it starts, unless the answer gives a later time. */
function endOf(
  start: { readonly date: string; readonly time: string },
  endDate: string | undefined,
  endTime: string | undefined,
): string {
  const { date, time } = start;
  if (endTime !== undefined || endDate !== undefined) {
    const lastDay = endDate ?? date;
    // "From 22:00 to 2:00" ends the next day, also when the answer gives the start's day again.
    const endsNextDay = lastDay === date && endTime !== undefined && endTime < time;
    const end = `${endsNextDay ? addDays(date, 1) : lastDay}T${endTime ?? time}`;
    if (end > `${date}T${time}`) return end;
  }
  const hour = Number(time.slice(0, 2)) + 1;
  return hour === 24
    ? `${addDays(date, 1)}T00${time.slice(2)}`
    : `${date}T${String(hour).padStart(2, "0")}${time.slice(2)}`;
}

function shoppingItemOf(entry: Entry): ShoppingItemSuggestion | undefined {
  const name = itemNameSchema.safeParse(entry.title);
  if (!name.success) return undefined;
  const rounded = Number(entry.quantity.toFixed(QUANTITY_DECIMAL_PLACES));
  return {
    kind: "shopping-item",
    name: name.data,
    quantity: quantitySchema.safeParse(rounded).data ?? null,
    unit: unitKeySchema.safeParse(entry.unit).data ?? null,
  };
}

function taskOf(entry: Entry, context: SuggestionContext): TaskSuggestion | undefined {
  const title = taskTitleSchema.safeParse(entry.title);
  if (!title.success) return undefined;
  const [person = null] = peopleOf(entry.people, context.taskMembers, context.memberId);
  return {
    kind: "task",
    title: title.data,
    ...dueOf(dayOf(entry.date), timeOf(entry.time), context),
    person,
  };
}

/** A task is due on the family's clock, while the member said a time on their own. */
function dueOf(
  date: string | undefined,
  time: string | undefined,
  { memberTimeZone, familyTimeZone }: SuggestionContext,
): Pick<TaskSuggestion, "dueDate" | "dueTime"> {
  if (date === undefined) return { dueDate: null, dueTime: null };
  if (time === undefined || memberTimeZone === familyTimeZone) {
    return { dueDate: date, dueTime: time ?? null };
  }
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const due = zonedTime(date, hour, memberTimeZone, minute);
  return { dueDate: localDay(due, familyTimeZone), dueTime: localTime(due, familyTimeZone) };
}

/** Each person once: a member by their id, anyone else by the name given. */
function peopleOf(
  names: readonly string[],
  members: readonly NamedMember[],
  callerId: string,
): SuggestedPerson[] {
  const people = new Map<string, SuggestedPerson>();
  for (const given of names.slice(0, PEOPLE_MAX)) {
    const name = given.trim().slice(0, PERSON_NAME_MAX_LENGTH);
    const normalised = normalisedName(name);
    if (normalised === "") continue;
    const matches =
      normalised === SPEAKER
        ? members.filter(({ memberId }) => memberId === callerId)
        : namesakesOf(normalised, members);
    const [match] = matches;
    const person =
      match !== undefined && matches.length === 1
        ? { name: match.displayName, memberId: match.memberId }
        : { name, memberId: null };
    people.set(person.memberId ?? normalised, person);
  }
  return [...people.values()];
}

/** The members of the name in full, or else those with it as their first name. */
function namesakesOf(normalised: string, members: readonly NamedMember[]): readonly NamedMember[] {
  const inFull = members.filter(({ displayName }) => normalisedName(displayName) === normalised);
  return inFull.length > 0
    ? inFull
    : members.filter(({ displayName }) => wordsOf(normalisedName(displayName))[0] === normalised);
}

/** A real day of the calendar, `YYYY-MM-DD`. */
function dayOf(text: string): string | undefined {
  return dueDateSchema.safeParse(text).data;
}

/** `HH:MM`, a small model's `9:00` read as `09:00`. */
function timeOf(text: string): string | undefined {
  return dueTimeSchema.safeParse(text.padStart(5, "0")).data;
}
