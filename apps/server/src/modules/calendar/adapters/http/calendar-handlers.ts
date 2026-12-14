import {
  calendarRoutes,
  problemTypes,
  type CalendarEvent as CalendarEventBody,
  type CalendarEventChanges,
  type CalendarOccurrenceItem,
  type CalendarParticipant,
  type Repeat as RepeatBody,
  type UpcomingBirthday,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { BirthdayItem, ListUpcomingBirthdays } from "../../application/birthdays.ts";
import type { ChangeEvent } from "../../application/change-event.ts";
import type { CreateEvent } from "../../application/create-event.ts";
import type { DeleteEvent } from "../../application/delete-event.ts";
import type { FieldChanges } from "../../application/field-changes.ts";
import type { GetEvent } from "../../application/get-event.ts";
import type { CalendarItem, ListOccurrences } from "../../application/list-occurrences.ts";
import type { ListParticipants } from "../../application/participants.ts";
import type { ShareEvent } from "../../application/share-event.ts";
import type { ShownEvent } from "../../application/shown-event.ts";
import type { Repeat } from "../../domain/event.ts";
import type { Occurrence } from "../../domain/recurrence.ts";
import type { Member, Members } from "../../ports/members.ts";
import { answeringProblems } from "./problems.ts";

export interface CalendarServices {
  readonly listOccurrences: ListOccurrences;
  readonly listUpcomingBirthdays: ListUpcomingBirthdays;
  readonly listParticipants: ListParticipants;
  readonly createEvent: CreateEvent;
  readonly getEvent: GetEvent;
  readonly changeEvent: ChangeEvent;
  readonly deleteEvent: DeleteEvent;
  readonly shareEvent: ShareEvent;
}

/**
 * The module's eight routes, each answered by its application service. The contract names an
 * event's times `start` and `end`; the domain `startLocal` and `endLocal`, mapped here.
 */
export function calendarRouteHandlers(
  services: CalendarServices,
  members: Pick<Members, "permissionOf">,
): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  return [
    moduleRoute(calendarRoutes.listCalendarOccurrences, async ({ query }, context) =>
      answeringProblems(() => {
        const occurrences = services.listOccurrences.execute(actor(context), {
          from: query.from,
          to: query.to,
          timeZone: query.timeZone,
          takingPart: query.takingPart === "true",
        });
        return { status: 200, body: { occurrences: occurrences.map(itemBody) } };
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
      answeringProblems(() => ({
        status: 201,
        body: eventBody(
          services.createEvent.execute(actor(context), {
            title: body.title,
            description: body.description,
            place: body.place,
            category: body.category,
            allDay: body.allDay,
            startLocal: body.start,
            endLocal: body.end,
            timeZone: body.timeZone,
            participantIds: body.participants,
            private: body.private,
            repeat: body.repeat,
            birthYear: body.birthYear,
          }),
        ),
      })),
    ),
    moduleRoute(calendarRoutes.getCalendarEvent, async ({ params, query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: eventBody(
          services.getEvent.execute(actor(context), params.eventId, query.occurrence),
        ),
      })),
    ),
    moduleRoute(calendarRoutes.changeCalendarEvent, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: eventBody(
          services.changeEvent.execute(actor(context), params.eventId, {
            scope: body.scope,
            occurrence: body.occurrence,
            changes: fieldChangesOf(body.changes),
          }),
        ),
      })),
    ),
    moduleRoute(calendarRoutes.deleteCalendarEvent, async ({ params, query }, context) =>
      answeringProblems(() => {
        services.deleteEvent.execute(actor(context), params.eventId, query.scope, query.occurrence);
        return { status: 204 };
      }),
    ),
    moduleRoute(calendarRoutes.shareCalendarEvent, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: eventBody(services.shareEvent.execute(actor(context), params.eventId)),
      })),
    ),
  ];
}

/**
 * The signed-in member a module route answers. The module guard refuses a signed-out caller before
 * any handler runs; the check stays so a mistake there fails closed.
 */
function callerOf(context: RequestContext): Omit<Actor, "permission"> {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

function fieldChangesOf(changes: CalendarEventChanges): FieldChanges {
  return {
    title: changes.title,
    description: changes.description,
    place: changes.place,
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

function eventBody(shown: ShownEvent): CalendarEventBody {
  const { event, occurrence } = shown;
  return {
    id: event.id,
    occurrence: occurrence.key,
    title: occurrence.title,
    description: occurrence.description,
    place: occurrence.place,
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
  };
}

function itemBody(item: CalendarItem): CalendarOccurrenceItem {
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
  const { occurrence } = item;
  return {
    kind: "event",
    eventId: occurrence.eventId,
    occurrence: occurrence.key,
    title: occurrence.title,
    place: occurrence.place,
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
    turns: item.turns,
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
