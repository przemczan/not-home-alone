import {
  calendarRoutes,
  dayReminderDaysChoices,
  mentionedMemberIds,
  timedReminderMinutesChoices,
  type CalendarComment as CalendarCommentBody,
  type CalendarEvent as CalendarEventBody,
  type CalendarEventChanges,
  type CalendarOccurrence,
  type CalendarOccurrenceItem,
  type CalendarParticipant,
  type CalendarReminderSettings as ReminderSettingsBody,
  type DayReminderChoice as DayReminderChoiceBody,
  type EventReminderChoice,
  type OutsideOccurrence as OutsideOccurrenceBody,
  type OwnReminders as OwnRemindersBody,
  type Repeat as RepeatBody,
  type ResolvedLink,
  type TimedReminderChoice as TimedReminderChoiceBody,
  type UpcomingBirthday,
} from "@nothomealone/contracts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import {
  moduleRoute,
  type ItemMadeThrough,
  type ItemsMadeThrough,
  type ModuleRoute,
} from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { AddComment } from "../../application/add-comment.ts";
import type { BirthdayItem, ListUpcomingBirthdays } from "../../application/birthdays.ts";
import type { ChangeEvent } from "../../application/change-event.ts";
import type { CreateEvent } from "../../application/create-event.ts";
import type { DeleteComment } from "../../application/delete-comment.ts";
import type { DeleteEvent } from "../../application/delete-event.ts";
import type { FieldChanges } from "../../application/field-changes.ts";
import type { GetEvent } from "../../application/get-event.ts";
import type { ListComments } from "../../application/list-comments.ts";
import type {
  CalendarItem,
  EventItem,
  ListOccurrences,
} from "../../application/list-occurrences.ts";
import type { OutsideItem } from "../../application/outside-events.ts";
import type { OwnReminders, OwnRemindersView } from "../../application/own-reminders.ts";
import type { ListParticipants } from "../../application/participants.ts";
import type {
  GetReminderSettings,
  SetReminderSettings,
} from "../../application/reminder-settings.ts";
import type { SearchEvents } from "../../application/search-events.ts";
import type { ShareEvent } from "../../application/share-event.ts";
import type { ShownEvent } from "../../application/shown-event.ts";
import type { EventComment } from "../../domain/comment.ts";
import type { PlaceLink, Repeat } from "../../domain/event.ts";
import type { Occurrence } from "../../domain/recurrence.ts";
import {
  dayChoice,
  isTimedChoice,
  timedChoice,
  timeOfMinute,
  type DayReminderChoice,
  type ReminderChoice,
  type ReminderSettings,
  type TimedReminderChoice,
} from "../../domain/reminder-choices.ts";
import type { Member, Members } from "../../ports/members.ts";
import type { PlatformPlaceLinks } from "../links/platform-place-links.ts";
import { callerOf, requireMember, viewerOf } from "./caller.ts";
import { answeringProblems } from "./problems.ts";

export interface CalendarServices {
  readonly listOccurrences: ListOccurrences;
  readonly searchEvents: SearchEvents;
  readonly listUpcomingBirthdays: ListUpcomingBirthdays;
  readonly listParticipants: ListParticipants;
  readonly createEvent: CreateEvent;
  readonly getEvent: GetEvent;
  readonly changeEvent: ChangeEvent;
  readonly deleteEvent: DeleteEvent;
  readonly shareEvent: ShareEvent;
  readonly getReminderSettings: GetReminderSettings;
  readonly setReminderSettings: SetReminderSettings;
  readonly ownReminders: OwnReminders;
  readonly listComments: ListComments;
  readonly addComment: AddComment;
  readonly deleteComment: DeleteComment;
  /** Which connection each event was added and last changed through. */
  readonly madeThrough: Pick<ItemsMadeThrough, "of">;
}

type PlaceLinkResolver = Pick<PlatformPlaceLinks, "resolve">;

/** An event's place link as the caller sees it, null for none. */
type PlaceLinkOf = (link: PlaceLink | null) => ResolvedLink | null;

/**
 * The module's routes, each answered by its application service. The contract names an
 * event's times `start` and `end`; the domain `startLocal` and `endLocal`, mapped here.
 */
export function calendarRouteHandlers(
  services: CalendarServices,
  members: Pick<Members, "permissionOf">,
  placeLinks: PlaceLinkResolver,
): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  const linksOf = (context: RequestContext): PlaceLinkOf =>
    context.connection === null
      ? resolvedPlaceLinksFor(placeLinks, callerOf(context))
      : notAvailableToConnections;
  const shownBody = (context: RequestContext, shown: ShownEvent): CalendarEventBody =>
    eventBody(
      shown,
      linksOf(context),
      services.madeThrough.of([shown.event.id]).get(shown.event.id),
    );
  return [
    moduleRoute(calendarRoutes.listCalendarOccurrences, async ({ query }, context) =>
      answeringProblems(() => {
        const takingPart = query.takingPart === "true";
        const outside = query.outside === "true";
        if (takingPart || outside) requireMember(context);
        const occurrences = services.listOccurrences.execute(viewerOf(context), {
          from: query.from,
          to: query.to,
          timeZone: query.timeZone,
          takingPart,
          outside,
        });
        const placeLinkOf = linksOf(context);
        return {
          status: 200,
          body: { occurrences: occurrences.map((item) => itemBody(item, placeLinkOf)) },
        };
      }),
    ),
    moduleRoute(calendarRoutes.searchCalendarEvents, async ({ query }, context) =>
      answeringProblems(() => {
        const page = services.searchEvents.execute(actor(context), query.query, query.cursor);
        const placeLinkOf = linksOf(context);
        return {
          status: 200,
          body: {
            occurrences: page.items.map((item) => eventItemBody(item, placeLinkOf)),
            total: page.total,
            nextCursor: page.nextCursor,
          },
        };
      }),
    ),
    moduleRoute(calendarRoutes.listUpcomingBirthdays, async ({ query }, context) =>
      answeringProblems(() => {
        const birthdays = services.listUpcomingBirthdays.execute(actor(context), {
          from: query.from,
          to: query.to,
        });
        return { status: 200, body: { birthdays: birthdays.map(upcomingBirthdayBody) } };
      }),
    ),
    moduleRoute(calendarRoutes.listCalendarParticipants, async () =>
      answeringProblems(() => ({
        status: 200,
        body: { participants: services.listParticipants.execute().map(participantBody) },
      })),
    ),
    moduleRoute(calendarRoutes.createCalendarEvent, async ({ body }, context) =>
      answeringProblems(() => {
        const shown = services.createEvent.execute(actor(context), {
          title: body.title,
          description: body.description,
          place: body.place,
          placeLink: body.placeLink,
          category: body.category,
          allDay: body.allDay,
          startLocal: body.start,
          endLocal: body.end,
          timeZone: body.timeZone,
          participantIds: body.participants,
          private: body.private,
          repeat: body.repeat,
          birthYear: body.birthYear,
        });
        return { status: 201, body: shownBody(context, shown) };
      }),
    ),
    moduleRoute(calendarRoutes.getCalendarEvent, async ({ params, query }, context) =>
      answeringProblems(() => {
        const shown = services.getEvent.execute(
          viewerOf(context),
          params.eventId,
          query.occurrence,
        );
        return { status: 200, body: shownBody(context, shown) };
      }),
    ),
    moduleRoute(calendarRoutes.changeCalendarEvent, async ({ params, body }, context) =>
      answeringProblems(() => {
        const shown = services.changeEvent.execute(actor(context), params.eventId, {
          scope: body.scope,
          occurrence: body.occurrence,
          changes: fieldChangesOf(body.changes),
        });
        return { status: 200, body: shownBody(context, shown) };
      }),
    ),
    moduleRoute(calendarRoutes.deleteCalendarEvent, async ({ params, query }, context) =>
      answeringProblems(() => {
        services.deleteEvent.execute(actor(context), params.eventId, query.scope, query.occurrence);
        return { status: 204 };
      }),
    ),
    moduleRoute(calendarRoutes.shareCalendarEvent, async ({ params }, context) =>
      answeringProblems(() => {
        const shown = services.shareEvent.execute(actor(context), params.eventId);
        return { status: 200, body: shownBody(context, shown) };
      }),
    ),
    moduleRoute(calendarRoutes.getCalendarReminderSettings, async (_request, context) =>
      answeringProblems(() => ({
        status: 200,
        body: settingsBody(services.getReminderSettings.execute(actor(context))),
      })),
    ),
    moduleRoute(calendarRoutes.setCalendarReminderSettings, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: settingsBody(
          services.setReminderSettings.execute(actor(context), {
            timed: body.timed === null ? null : timedChoice(body.timed.minutesBefore),
            allDay: body.allDay === null ? null : dayChoiceOf(body.allDay),
            birthdays: body.birthdays === null ? null : dayChoiceOf(body.birthdays),
          }),
        ),
      })),
    ),
    moduleRoute(calendarRoutes.getMyEventReminders, async ({ params, query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: ownRemindersBody(
          services.ownReminders.get(actor(context), params.eventId, query.occurrence),
        ),
      })),
    ),
    moduleRoute(calendarRoutes.setMyEventReminders, async ({ params, query, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: ownRemindersBody(
          services.ownReminders.set(
            actor(context),
            params.eventId,
            body.choices.map(reminderChoiceOf),
            query.occurrence,
          ),
        ),
      })),
    ),
    moduleRoute(calendarRoutes.resetMyEventReminders, async ({ params, query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: ownRemindersBody(
          services.ownReminders.reset(actor(context), params.eventId, query.occurrence),
        ),
      })),
    ),
    moduleRoute(calendarRoutes.listCalendarEventComments, async ({ params, query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          comments: services.listComments
            .execute(actor(context), params.eventId, query.occurrence)
            .map(commentBody),
        },
      })),
    ),
    moduleRoute(calendarRoutes.addCalendarEventComment, async ({ params, query, body }, context) =>
      answeringProblems(async () => ({
        status: 201,
        body: commentBody(
          await services.addComment.execute(
            actor(context),
            params.eventId,
            query.occurrence,
            body.body,
            mentionedMemberIds(body.body),
          ),
        ),
      })),
    ),
    moduleRoute(calendarRoutes.deleteCalendarEventComment, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteComment.execute(actor(context), params.eventId, params.commentId);
        return { status: 204 };
      }),
    ),
  ];
}

function fieldChangesOf(changes: CalendarEventChanges): FieldChanges {
  return {
    title: changes.title,
    description: changes.description,
    place: changes.place,
    placeLink: changes.placeLink,
    category: changes.category,
    allDay: changes.allDay,
    startLocal: changes.start,
    endLocal: changes.end,
    timeZone: changes.timeZone,
    participantIds: changes.participants,
    repeat: changes.repeat,
    birthYear: changes.birthYear,
  };
}

/** A timed occurrence's moments; an all-day one is dates everywhere, so it has none. */
function momentsOf(occurrence: Occurrence): { startsAt: string | null; endsAt: string | null } {
  if (occurrence.allDay) return { startsAt: null, endsAt: null };
  return { startsAt: occurrence.start.toISOString(), endsAt: occurrence.end.toISOString() };
}

/**
 * The caller's resolutions of the place links one answer shows, each item resolved once: never
 * the stored module key and item id, which another reader may see differently.
 */
function resolvedPlaceLinksFor(
  placeLinks: PlaceLinkResolver,
  caller: Omit<Actor, "permission">,
): PlaceLinkOf {
  const resolved = new Map<string, ResolvedLink>();
  return (link) => {
    if (link === null) return null;
    const key = `${link.module}:${link.itemId}`;
    let answer = resolved.get(key);
    if (answer === undefined) {
      answer = placeLinks.resolve(caller, link);
      resolved.set(key, answer);
    }
    return answer;
  };
}

/**
 * A place's title comes from another module, which an integration session never reaches, so it
 * learns only that there is a link.
 */
function notAvailableToConnections(link: PlaceLink | null): ResolvedLink | null {
  return link === null ? null : { state: "not-available", module: link.module };
}

function eventBody(
  shown: ShownEvent,
  placeLinkOf: PlaceLinkOf,
  madeThrough: ItemMadeThrough | undefined,
): CalendarEventBody {
  const { event, occurrence } = shown;
  return {
    id: event.id,
    occurrence: occurrence.key,
    title: occurrence.title,
    description: occurrence.description,
    place: occurrence.place,
    placeLink: placeLinkOf(occurrence.placeLink),
    category: occurrence.category,
    private: event.private,
    ownerId: event.ownerId,
    participants: shown.participants.map((participant) => ({
      memberId: participant.memberId,
      displayName: participant.displayName,
      removed: participant.removed,
    })),
    allDay: occurrence.allDay,
    start: occurrence.startLocal,
    end: occurrence.endLocal,
    timeZone: occurrence.timeZone,
    ...momentsOf(occurrence),
    repeat: event.repeat === null ? null : repeatBody(event.repeat),
    changed: occurrence.changed,
    birthYear: event.birthYear,
    createdAt: event.createdAt.toISOString(),
    updatedAt: shown.updatedAt.toISOString(),
    ...madeThrough,
  };
}

function itemBody(item: CalendarItem, placeLinkOf: PlaceLinkOf): CalendarOccurrenceItem {
  if (item.kind === "birthday") {
    return {
      kind: "birthday",
      id: item.id,
      memberId: item.memberId,
      displayName: item.displayName,
      date: item.date,
      allDay: true,
      start: item.date,
      end: item.date,
      turns: item.turns,
    };
  }
  return item.kind === "outside" ? outsideItemBody(item) : eventItemBody(item, placeLinkOf);
}

function outsideItemBody(item: OutsideItem): OutsideOccurrenceBody {
  const { occurrence } = item;
  const { id, calendarId, texts } = occurrence;
  return {
    kind: "outside",
    id,
    calendarId,
    title: texts.title,
    place: texts.place,
    description: texts.description,
    allDay: occurrence.allDay,
    start: item.startLocal,
    end: item.endLocal,
    timeZone: item.timeZone,
    startsAt: occurrence.allDay ? null : occurrence.startsAt.toISOString(),
    endsAt: occurrence.allDay ? null : occurrence.endsAt.toISOString(),
  };
}

function eventItemBody(
  { occurrence, turns }: EventItem,
  placeLinkOf: PlaceLinkOf,
): CalendarOccurrence {
  return {
    kind: "event",
    eventId: occurrence.eventId,
    occurrence: occurrence.key,
    title: occurrence.title,
    place: occurrence.place,
    placeLink: placeLinkOf(occurrence.placeLink),
    category: occurrence.category,
    private: occurrence.private,
    ownerId: occurrence.ownerId,
    participantIds: [...occurrence.participantIds],
    repeats: occurrence.repeats,
    allDay: occurrence.allDay,
    start: occurrence.startLocal,
    end: occurrence.endLocal,
    timeZone: occurrence.timeZone,
    ...momentsOf(occurrence),
    turns,
  };
}

function upcomingBirthdayBody(item: BirthdayItem): UpcomingBirthday {
  if (item.source === "profile") {
    return {
      source: "profile",
      id: item.id,
      memberId: item.memberId,
      displayName: item.displayName,
      date: item.date,
      turns: item.turns,
    };
  }
  return {
    source: "event",
    eventId: item.eventId,
    occurrence: item.key,
    title: item.title,
    date: item.date,
    turns: item.turns,
  };
}

function commentBody(comment: EventComment): CalendarCommentBody {
  return {
    id: comment.id,
    eventId: comment.eventId,
    occurrence: comment.occurrence,
    authorId: comment.authorId,
    body: comment.body,
    createdAt: comment.createdAt.toISOString(),
  };
}

function participantBody(member: Member): CalendarParticipant {
  return { memberId: member.memberId, displayName: member.displayName };
}

function repeatBody(repeat: Repeat): RepeatBody {
  switch (repeat.unit) {
    case "day":
    case "year":
      return { unit: repeat.unit, interval: repeat.interval, ends: repeat.ends };
    case "week":
      return {
        unit: "week",
        interval: repeat.interval,
        weekdays: [...repeat.weekdays],
        ends: repeat.ends,
      };
  }
  return {
    unit: "month",
    interval: repeat.interval,
    dayOfMonth: repeat.dayOfMonth,
    ends: repeat.ends,
  };
}

function dayChoiceOf(body: {
  readonly daysBefore: number;
  readonly time: string;
}): DayReminderChoice {
  return dayChoice(body.daysBefore, body.time);
}

function reminderChoiceOf(body: EventReminderChoice): ReminderChoice {
  return "minutesBefore" in body ? timedChoice(body.minutesBefore) : dayChoiceOf(body);
}

/** The contract's literal for `value`; the domain only ever holds offered choices. */
function offeredChoice<Choice extends number>(choices: readonly Choice[], value: number): Choice {
  const offered = choices.find((choice) => choice === value);
  if (offered === undefined) throw new Error(`${value} isn't an offered reminder choice`);
  return offered;
}

function timedChoiceBody(choice: TimedReminderChoice): TimedReminderChoiceBody {
  return { minutesBefore: offeredChoice(timedReminderMinutesChoices, choice.minutesBefore) };
}

function dayChoiceBody(choice: DayReminderChoice): DayReminderChoiceBody {
  return {
    daysBefore: offeredChoice(dayReminderDaysChoices, choice.daysBefore),
    time: timeOfMinute(choice.minute),
  };
}

function reminderChoiceBody(choice: ReminderChoice): EventReminderChoice {
  return isTimedChoice(choice) ? timedChoiceBody(choice) : dayChoiceBody(choice);
}

function settingsBody(settings: ReminderSettings): ReminderSettingsBody {
  return {
    timed: settings.timed === null ? null : timedChoiceBody(settings.timed),
    allDay: settings.allDay === null ? null : dayChoiceBody(settings.allDay),
    birthdays: settings.birthdays === null ? null : dayChoiceBody(settings.birthdays),
  };
}

function ownRemindersBody(view: OwnRemindersView): OwnRemindersBody {
  return {
    own: view.own === undefined ? null : view.own.map(reminderChoiceBody),
    kind: view.allDay ? "allDay" : "timed",
    effective: {
      source: view.effective.source,
      choices: view.effective.choices.map(reminderChoiceBody),
    },
  };
}
