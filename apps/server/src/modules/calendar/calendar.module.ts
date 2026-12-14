import {
  CALENDAR_MODULE_KEY,
  calendarEvents,
  OCCURRENCE_RANGE_MAX_DAYS,
} from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { calendarRouteHandlers } from "./adapters/http/calendar-handlers.ts";
import { LiveCalendarChanges } from "./adapters/live-updates/live-calendar-changes.ts";
import {
  deleteCalendarData,
  deleteMemberPrivateEvents,
  SqliteEventRepository,
} from "./adapters/sqlite/sqlite-event-repository.ts";
import { memberNamesOf } from "./adapters/sqlite/sqlite-member-names.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { ListUpcomingBirthdays } from "./application/birthdays.ts";
import { ChangeEvent } from "./application/change-event.ts";
import { CreateEvent } from "./application/create-event.ts";
import { DeleteEvent } from "./application/delete-event.ts";
import { GetEvent } from "./application/get-event.ts";
import { ListOccurrences } from "./application/list-occurrences.ts";
import { ListParticipants } from "./application/participants.ts";
import { ShareEvent } from "./application/share-event.ts";
import type { CalendarWriting } from "./application/writing.ts";
import type { Members } from "./ports/members.ts";
import type { TimeZones } from "./ports/time-zones.ts";

/**
 * The composition root of the calendar: events, repeats, time zones and who may do what
 * (docs/calendar/spec.md).
 */
export function createCalendarModule(platform: ModulePlatform): ModuleDefinition {
  const events = new SqliteEventRepository(platform.database.db);
  const members: Members = {
    find: (memberId) => platform.members.find(memberId),
    list: () => platform.members.list(),
    permissionOf: (member) => platform.members.permissionFor(member, CALENDAR_MODULE_KEY),
    namesOf: (familyId, memberIds) => memberNamesOf(platform.database.db, familyId, memberIds),
  };
  // Read on the connection the repository shares, so inside a change's transaction.
  const timeZones: TimeZones = { family: () => platform.timeZones.family(platform.database.db) };
  const writing: CalendarWriting = {
    events,
    transactions: new SqliteTransactionRunner(platform.database.sqlite),
    changes: new LiveCalendarChanges(platform.liveEvents),
    members,
    timeZones,
    clock: platform.clock,
  };

  return {
    key: CALENDAR_MODULE_KEY,
    nameKey: "name",
    // docs/calendar/spec.md, Who may do what: a Parent starts with edit, a Child with view.
    roleDefaults: { parent: "edit", child: "view" },
    routes: calendarRouteHandlers(
      {
        listOccurrences: new ListOccurrences(events, members, timeZones, OCCURRENCE_RANGE_MAX_DAYS),
        listUpcomingBirthdays: new ListUpcomingBirthdays(
          { events, members, timeZones },
          OCCURRENCE_RANGE_MAX_DAYS,
        ),
        listParticipants: new ListParticipants(members),
        createEvent: new CreateEvent(writing),
        getEvent: new GetEvent(events, members),
        changeEvent: new ChangeEvent(writing),
        deleteEvent: new DeleteEvent(writing),
        shareEvent: new ShareEvent(writing),
      },
      members,
    ),
    eventTypes: calendarEvents,
    // A removed member's private events go; their shared events stay, still theirs, and so does
    // their taking part in any event, shown as removed
    // (docs/modules/decisions/0012-removed-member-handler.md).
    memberRemoved: ({ tx, familyId, memberId }) => {
      deleteMemberPrivateEvents(tx, familyId, memberId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteCalendarData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
