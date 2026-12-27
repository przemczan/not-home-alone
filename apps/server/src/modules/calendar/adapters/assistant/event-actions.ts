import {
  createCalendarEventSchema,
  eventDescriptionSchema,
  eventPlaceSchema,
  eventTitleSchema,
  localDateTimePattern,
  problemTypes,
  repeatSchema,
} from "@nothomealone/contracts";
import { z } from "zod";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import {
  assistantAction,
  oldAndNew,
  type AssistantAnswer,
  type AssistantContext,
  type ItemsMadeThrough,
  type ModuleAssistantActions,
} from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { ProfileBirthdayItem } from "../../application/birthdays.ts";
import type { ChangeEventSafely, EventState } from "../../application/change-event-safely.ts";
import type { CreateEvent } from "../../application/create-event.ts";
import { writerOf } from "../../application/event-writer.ts";
import { familyTimesOf } from "../../application/family-times.ts";
import type { GetEvent } from "../../application/get-event.ts";
import { eventItemOf, type ListOccurrences } from "../../application/list-occurrences.ts";
import type { OutsideEvents, OutsideItem } from "../../application/outside-events.ts";
import { reachedPlaceLinks } from "../../application/reached-place-links.ts";
import type { ShownEvent } from "../../application/shown-event.ts";
import { CalendarEventNotFound, OccurrenceNotFound } from "../../domain/errors.ts";
import type { EventFields, EventTimes } from "../../domain/event.ts";
import { dayPath, eventPath, occurrencePath } from "../../domain/event-path.ts";
import { dateOf, isLocalDateTime } from "../../domain/event-time.ts";
import {
  occurrenceIdOf,
  outsideOccurrenceIdOf,
  parseOccurrenceId,
  parseOutsideOccurrenceId,
  type OccurrenceName,
} from "../../domain/occurrence-id.ts";
import type { Members } from "../../ports/members.ts";
import type { PlaceLinks } from "../../ports/place-links.ts";
import type { TimeZones } from "../../ports/time-zones.ts";
import { answeringProblems } from "../http/problems.ts";

/** docs/integrations/assistants.md#actions: the most days `list_events` covers. */
export const LISTED_DAYS_MAX = 62;
const EVENT_ID_MAX_LENGTH = 100;

export interface EventAssistantServices {
  /** Refuses more than `LISTED_DAYS_MAX` days. */
  readonly listOccurrences: ListOccurrences;
  readonly createEvent: CreateEvent;
  readonly getEvent: GetEvent;
  readonly changeEvent: ChangeEventSafely;
  readonly outsideEvents: OutsideEvents;
  readonly placeLinks: PlaceLinks;
  readonly members: Pick<Members, "permissionOf">;
  readonly timeZones: Pick<TimeZones, "family">;
  readonly madeThrough: Pick<ItemsMadeThrough, "of">;
}

const takingPartSchema = createCalendarEventSchema.shape.participants.unwrap();
const momentSchema = z
  .string()
  .regex(localDateTimePattern)
  .refine(isLocalDateTime, { message: "There is no such day." });

/** A timed event's fields and an all-day one's have other names, so neither is read as the other. */
const timesInput = {
  start: momentSchema
    .optional()
    .describe(
      "When it starts, `YYYY-MM-DDTHH:MM` in the family's time zone. Goes with `end`; not for an all-day event.",
    ),
  end: momentSchema.optional().describe("When it ends, written as `start`."),
  firstDay: z.iso
    .date()
    .optional()
    .describe("An all-day event's first day, `YYYY-MM-DD`. Goes with `lastDay`, without a time."),
  lastDay: z.iso
    .date()
    .optional()
    .describe("An all-day event's last day, itself included: the same as `firstDay` for one day."),
};

/** What assistants may do with events (docs/integrations/assistants.md#actions). */
export function eventAssistantActions(services: EventAssistantServices): ModuleAssistantActions {
  const actorIn = ({ familyId, member }: AssistantContext): Actor =>
    actorOf({ familyId, ...member }, services.members);
  const placeLinksIn = ({ reaches }: AssistantContext): PlaceLinks =>
    reachedPlaceLinks(services.placeLinks, reaches);

  return {
    actions: [
      assistantAction({
        name: "list_events",
        title: "List events",
        description: `The events and members' birthdays on the days from one to another, at most ${String(LISTED_DAYS_MAX)}, by start. A timed one has start and end, an all-day one firstDay and lastDay, both included. A repeating event is listed on each of its days, each with an id of its own.`,
        input: z.strictObject({
          from: z.iso.date().describe("The first day, `YYYY-MM-DD`."),
          to: z.iso.date().describe("The last day, included."),
        }),
        needs: "view",
        effect: "reads",
        run: (context, days) =>
          answeringProblems(() => {
            const actor = actorIn(context);
            const listed = services.listOccurrences.execute(actor, {
              ...days,
              outside: context.outsideCalendars,
            });
            const madeThrough = services.madeThrough.of(
              listed.flatMap((item) => (item.kind === "event" ? [item.occurrence.eventId] : [])),
            );
            const placeOf = placesSeenBy(placeLinksIn(context), actor);
            const familyZone = services.timeZones.family();
            return {
              items: listed.map((item) => {
                if (item.kind === "birthday") return birthdaySummary(item);
                if (item.kind === "outside") return outsideSummary(context, item, familyZone);
                const { occurrence } = item;
                return {
                  ...eventSummary(context, item, placeOf, familyZone),
                  ...context.writtenBy(writerOf(occurrence, madeThrough.get(occurrence.eventId))),
                };
              }),
            };
          }),
      }),
      assistantAction({
        name: "add_event",
        title: "Add an event",
        description:
          "Adds an event, which the family sees unless it is private: from start to end, or all day from firstDay to lastDay.",
        input: z.strictObject({
          title: eventTitleSchema,
          ...timesInput,
          place: eventPlaceSchema.optional(),
          description: eventDescriptionSchema.optional(),
          takingPart: takingPartSchema
            .optional()
            .describe(
              "The members taking part, by id, the member too when they do. Nobody when left out.",
            ),
          repeat: repeatSchema.optional().describe("How it repeats, from its first day."),
          private: z
            .boolean()
            .optional()
            .describe("Whether only the member sees it. Only when they ask for that."),
        }),
        needs: "edit",
        effect: "adds",
        run: (context, { takingPart, start, end, firstDay, lastDay, ...details }) =>
          answeringProblems(() => {
            const times = timesOf({ start, end, firstDay, lastDay });
            if (times === undefined) throw timesRefused();
            const { event } = services.createEvent.execute(actorIn(context), {
              ...details,
              ...times,
              participantIds: takingPart,
            });
            return { fields: { id: event.id, link: context.link(eventPath(event.id)) } };
          }),
      }),
      assistantAction({
        name: "change_event",
        title: "Change an event",
        description:
          "Changes an event: only the fields given, whose old values it answers beside the new. The id of one day of a repeating event changes that day alone, unless everyDay is true. A repeating event's repeat, and its times for every day, can't be changed here.",
        input: z.strictObject({
          id: z
            .string()
            .min(1)
            .max(EVENT_ID_MAX_LENGTH)
            .describe("The id another action answered."),
          everyDay: z
            .boolean()
            .optional()
            .describe("Whether to change every day of a repeating event, past ones too."),
          title: eventTitleSchema.optional(),
          ...timesInput,
          place: eventPlaceSchema.min(1).optional().describe("Replaces the place."),
          description: eventDescriptionSchema.min(1).optional().describe("Replaces the text."),
          takingPart: takingPartSchema
            .min(1)
            .optional()
            .describe("Replaces the members taking part, by id."),
          repeat: repeatSchema
            .optional()
            .describe("Makes an event that doesn't repeat yet repeat, from its first day."),
        }),
        needs: "edit",
        effect: "changes",
        run: (context, { id, everyDay, takingPart, start, end, firstDay, lastDay, ...texts }) =>
          answeringProblems(() => {
            const actor = actorIn(context);
            const named = parseOccurrenceId(id);
            if (named === undefined) throw new CalendarEventNotFound();
            const name: OccurrenceName = everyDay === true ? { ...named, key: null } : named;
            // The old values' writer, so asked before the change is recorded.
            const madeThrough = services.madeThrough.of([name.eventId]).get(name.eventId);
            const placeLinks = placeLinksIn(context);
            const { event, before, after } = services.changeEvent.execute(
              actor,
              name,
              {
                ...texts,
                times: timesOf({ start, end, firstDay, lastDay }),
                participantIds: takingPart,
              },
              placeLinks,
            );
            const placeOf = placesSeenBy(placeLinks, actor);
            const familyZone = services.timeZones.family();
            const changeable = (state: EventState): Record<string, unknown> =>
              changeableOf(state, placeOf, familyZone);
            return {
              fields: {
                id: occurrenceIdOf(name),
                link: context.link(occurrencePath(name.eventId, name.key)),
                changed: oldAndNew(changeable(before), changeable(after)),
                ...context.writtenBy(writerOf(event, madeThrough)),
              },
            };
          }),
      }),
    ],
    readers: {
      event: (context, id) => {
        const actor = actorIn(context);
        const familyZone = services.timeZones.family();
        const outsideName = parseOutsideOccurrenceId(id);
        if (outsideName !== undefined) {
          // Without the tick an outside event answers as one that doesn't exist.
          const item = context.outsideCalendars
            ? services.outsideEvents.find(actor, outsideName, familyZone)
            : undefined;
          return item === undefined ? undefined : outsideInFull(context, item, familyZone);
        }
        const shown = seenEvent(services.getEvent, actor, parseOccurrenceId(id));
        if (shown === undefined) return undefined;
        const { event, occurrence } = shown;
        const placeOf = placesSeenBy(placeLinksIn(context), actor);
        return {
          fields: {
            ...eventSummary(context, eventItemOf(occurrence), placeOf, familyZone),
            ...(event.repeat === null ? {} : { repeat: event.repeat }),
            ...context.writtenBy(
              writerOf(event, services.madeThrough.of([event.id]).get(event.id)),
            ),
          },
          ...textOf(occurrence.description),
        };
      },
    },
  };
}

function seenEvent(
  getEvent: GetEvent,
  actor: Actor,
  name: OccurrenceName | undefined,
): ShownEvent | undefined {
  if (name === undefined) return undefined;
  try {
    return getEvent.execute(actor, name.eventId, name.key ?? undefined);
  } catch (error) {
    if (error instanceof CalendarEventNotFound || error instanceof OccurrenceNotFound) {
      return undefined;
    }
    throw error;
  }
}

interface GivenTimes {
  readonly start: string | undefined;
  readonly end: string | undefined;
  readonly firstDay: string | undefined;
  readonly lastDay: string | undefined;
}

/** Undefined when none is given; throws for half a pair, or both pairs. */
function timesOf({ start, end, firstDay, lastDay }: GivenTimes): EventTimes | undefined {
  const isTimed = start !== undefined || end !== undefined;
  const isAllDay = firstDay !== undefined || lastDay !== undefined;
  if (!isTimed && !isAllDay) return undefined;
  if (!isAllDay && start !== undefined && end !== undefined) {
    return { allDay: false, startLocal: start, endLocal: end };
  }
  if (!isTimed && firstDay !== undefined && lastDay !== undefined) {
    return { allDay: true, startLocal: firstDay, endLocal: lastDay };
  }
  throw timesRefused();
}

function timesRefused(): HttpProblem {
  return new HttpProblem(400, problemTypes.validationFailed, {
    detail: "Give start and end together, or firstDay and lastDay together for an all-day event.",
  });
}

/** An event's place as the assistant sees it now; empty for none, and for a linked one it can't. */
type PlaceOf = (fields: Pick<EventFields, "place" | "placeLink">) => string;

function placesSeenBy(placeLinks: PlaceLinks, actor: Actor): PlaceOf {
  const titles = new Map<string, string>();
  return ({ place, placeLink }) => {
    if (placeLink === null) return place;
    const key = `${placeLink.module}:${placeLink.itemId}`;
    const title = titles.get(key) ?? placeLinks.availableTitle(actor, placeLink) ?? "";
    titles.set(key, title);
    return title;
  };
}

function eventSummary(
  context: AssistantContext,
  { occurrence, turns }: ReturnType<typeof eventItemOf>,
  placeOf: PlaceOf,
  familyZone: string,
): Record<string, unknown> {
  const { eventId, key, title, category, participantIds, placeLink, timeZone } = occurrence;
  const place = placeOf(occurrence);
  return {
    kind: "event",
    id: occurrenceIdOf(occurrence),
    title,
    ...familyTimesOf(occurrence, familyZone),
    ...(place === "" ? {} : { place }),
    // So an event isn't taken for one without a place.
    ...(place === "" && placeLink !== null ? { placeNotShown: true } : {}),
    category,
    ...(turns === null ? {} : { turns }),
    takingPart: participantIds,
    ...(occurrence.private ? { private: true } : {}),
    ...(occurrence.repeats ? { repeats: true } : {}),
    ...(timeZone === null || timeZone === familyZone ? {} : { keptInTimeZone: timeZone }),
    link: context.link(occurrencePath(eventId, key)),
  };
}

function birthdaySummary(item: ProfileBirthdayItem): Record<string, unknown> {
  return {
    kind: "birthday",
    memberId: item.memberId,
    name: item.displayName,
    day: item.date,
    ...(item.turns === null ? {} : { turns: item.turns }),
  };
}

function outsideSummary(
  context: AssistantContext,
  item: OutsideItem,
  familyZone: string,
): Record<string, unknown> {
  const { allDay, texts } = item.occurrence;
  return {
    kind: "event",
    id: outsideOccurrenceIdOf(item.occurrence),
    title: context.outsideText(texts.title),
    ...familyTimesOf({ ...item, allDay }, familyZone),
    ...(texts.place === "" ? {} : { place: context.outsideText(texts.place) }),
    link: context.link(dayPath(dateOf(item.startLocal))),
    ...context.writtenBy({ kind: "outside", name: item.calendarName }),
  };
}

function outsideInFull(
  context: AssistantContext,
  item: OutsideItem,
  familyZone: string,
): AssistantAnswer {
  return {
    fields: outsideSummary(context, item, familyZone),
    ...textOf(context.outsideText(item.occurrence.texts.description)),
  };
}

function textOf(description: string): Pick<AssistantAnswer, "text"> {
  return description === "" ? {} : { text: description };
}

function changeableOf(
  state: EventState,
  placeOf: PlaceOf,
  familyZone: string,
): Record<string, unknown> {
  return {
    title: state.title,
    description: state.description,
    place: placeOf(state),
    takingPart: state.participantIds,
    repeat: state.repeat,
    start: null,
    end: null,
    firstDay: null,
    lastDay: null,
    ...familyTimesOf(state, familyZone),
  };
}
