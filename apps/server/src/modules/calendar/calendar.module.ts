import {
  CALENDAR_MODULE_KEY,
  calendarEvents,
  OCCURRENCE_RANGE_MAX_DAYS,
} from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { calendarRouteHandlers } from "./adapters/http/calendar-handlers.ts";
import { LiveCalendarChanges } from "./adapters/live-updates/live-calendar-changes.ts";
import {
  BIRTHDAY_REMINDER,
  EVENT_REMINDER,
  PlatformReminderSchedule,
  reminderEntryOf,
} from "./adapters/notifications/platform-reminder-schedule.ts";
import {
  deleteCalendarData,
  deleteMemberPrivateEvents,
  SqliteEventRepository,
} from "./adapters/sqlite/sqlite-event-repository.ts";
import { memberNamesOf } from "./adapters/sqlite/sqlite-member-names.ts";
import {
  deleteMemberOwnReminders,
  SqliteOwnRemindersRepository,
} from "./adapters/sqlite/sqlite-own-reminders-repository.ts";
import {
  deleteMemberReminderSettings,
  SqliteReminderSettingsRepository,
} from "./adapters/sqlite/sqlite-reminder-settings-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { ListUpcomingBirthdays } from "./application/birthdays.ts";
import { CalendarReminders } from "./application/calendar-reminders.ts";
import { ChangeEvent } from "./application/change-event.ts";
import { CreateEvent } from "./application/create-event.ts";
import { DeleteEvent } from "./application/delete-event.ts";
import { GetEvent } from "./application/get-event.ts";
import { ListOccurrences } from "./application/list-occurrences.ts";
import { OwnReminders } from "./application/own-reminders.ts";
import { ListParticipants } from "./application/participants.ts";
import { GetReminderSettings, SetReminderSettings } from "./application/reminder-settings.ts";
import { ShareEvent } from "./application/share-event.ts";
import type { CalendarWriting } from "./application/writing.ts";
import { parseProfileBirthdayId } from "./domain/birthdays.ts";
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
  const timeZones: TimeZones = {
    family: () => platform.timeZones.family(platform.database.db),
    ofMember: (memberId) => platform.timeZones.ofMember(platform.database.db, memberId),
  };
  const transactions = new SqliteTransactionRunner(platform.database.sqlite);
  const reminderSettings = new SqliteReminderSettingsRepository(platform.database.db);
  const ownReminders = new SqliteOwnRemindersRepository(platform.database.db);
  // Read and written on the connection the repositories share, so inside a change's transaction.
  const reminders = new CalendarReminders({
    events,
    ownReminders,
    settings: reminderSettings,
    schedule: new PlatformReminderSchedule(platform),
    timeZones,
    members,
    clock: platform.clock,
  });
  const writing: CalendarWriting = {
    events,
    transactions,
    changes: new LiveCalendarChanges(platform.liveEvents),
    members,
    timeZones,
    clock: platform.clock,
    reminders,
  };

  /**
   * A reminder type of the calendar, its texts under `notifications.<keyName>`, its body's variant
   * picked by the reminder's `context`. An event's shows only while the member still sees it; a
   * profile birthday's always, to whoever sees the calendar. Only the next moment of each is
   * stored, so the timer asks for the one after once it fires
   * (docs/calendar/decisions/0011-reminders-as-built.md).
   */
  function reminderType(name: string, keyName: string): ModuleNotificationType {
    return {
      name,
      titleKey: `notifications.${keyName}.title`,
      bodyKey: `notifications.${keyName}.body`,
      settingsLabelKey: `notifications.${keyName}.settingsLabel`,
      audience: "members",
      itemVisibleTo: (itemId, member) =>
        parseProfileBirthdayId(itemId) !== undefined || events.visibleTo(itemId, member.memberId),
      nextReminders: ({ familyId, itemId, memberId, after }) =>
        reminders.nextOf(familyId, itemId, memberId, after).map(reminderEntryOf),
    };
  }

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
        getReminderSettings: new GetReminderSettings(reminderSettings),
        setReminderSettings: new SetReminderSettings({
          settings: reminderSettings,
          reminders,
          transactions,
          clock: platform.clock,
        }),
        ownReminders: new OwnReminders({
          events,
          ownReminders,
          settings: reminderSettings,
          reminders,
          transactions,
          clock: platform.clock,
        }),
      },
      members,
    ),
    eventTypes: calendarEvents,
    notificationTypes: [
      reminderType(EVENT_REMINDER, "eventReminder"),
      reminderType(BIRTHDAY_REMINDER, "birthdayReminder"),
    ],
    // A removed member's private events go; their shared events stay, still theirs, and so does
    // their taking part in any event, shown as removed
    // (docs/modules/decisions/0012-removed-member-handler.md). Their reminder settings and own
    // reminders go, and so do everyone's reminders of their profile birthday; the platform removes
    // their own reminders.
    memberRemoved: ({ tx, familyId, memberId }) => {
      deleteMemberPrivateEvents(tx, familyId, memberId);
      deleteMemberReminderSettings(tx, familyId, memberId);
      deleteMemberOwnReminders(tx, familyId, memberId);
      reminders.removeBirthday(memberId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteCalendarData(tx, familyId);
      return noFilesToRemove;
    },
    memberTimeZonesChanged: ({ familyId, memberIds }) => {
      for (const memberId of memberIds) reminders.syncMember(familyId, memberId);
    },
    // Idempotent: re-timed from the profiles as they are now. A member who joined gets reminders
    // of every event and birthday they see; everyone gets theirs of the member's birthday.
    memberProfilesChanged: ({ familyId, memberIds }) => {
      for (const memberId of memberIds) {
        reminders.syncBirthday(familyId, memberId);
        reminders.syncMember(familyId, memberId);
      }
    },
  };
}
