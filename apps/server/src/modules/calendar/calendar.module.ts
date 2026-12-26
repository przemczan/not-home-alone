import {
  CALENDAR_MODULE_KEY,
  calendarEvents,
  calendarRoutes,
  OCCURRENCE_RANGE_MAX_DAYS,
  OUTSIDE_CALENDARS_MAX,
  SEARCH_PAGE_SIZE,
} from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { eventAssistantActions, LISTED_DAYS_MAX } from "./adapters/assistant/event-actions.ts";
import { CryptoFeedSecrets } from "./adapters/crypto/feed-secret.ts";
import { calendarRouteHandlers } from "./adapters/http/calendar-handlers.ts";
import { feedRouteHandlers } from "./adapters/http/feed-handlers.ts";
import { outsideCalendarRouteHandlers } from "./adapters/http/outside-calendar-handlers.ts";
import { PlatformPlaceLinks } from "./adapters/links/platform-place-links.ts";
import { LiveCalendarChanges } from "./adapters/live-updates/live-calendar-changes.ts";
import { LiveOutsideCalendarChanges } from "./adapters/live-updates/live-outside-calendar-changes.ts";
import {
  MENTIONED,
  PlatformCommentNotifications,
} from "./adapters/notifications/platform-comment-notifications.ts";
import {
  BIRTHDAY_REMINDER,
  EVENT_REMINDER,
  PlatformReminderSchedule,
  reminderEntryOf,
} from "./adapters/notifications/platform-reminder-schedule.ts";
import { createWorkerOutsideFileReader } from "./adapters/outside-files/worker-outside-file-reader.ts";
import { SqliteCommentRepository } from "./adapters/sqlite/sqlite-comment-repository.ts";
import {
  deleteCalendarData,
  deleteMemberPrivateEvents,
  SqliteEventRepository,
} from "./adapters/sqlite/sqlite-event-repository.ts";
import {
  deleteFeedLinks,
  SqliteFeedLinkRepository,
} from "./adapters/sqlite/sqlite-feed-link-repository.ts";
import { memberNamesOf } from "./adapters/sqlite/sqlite-member-names.ts";
import {
  deleteMemberOutsideCalendars,
  deleteOutsideCalendars,
  SqliteOutsideCalendarRepository,
} from "./adapters/sqlite/sqlite-outside-calendar-repository.ts";
import {
  deleteMemberOwnReminders,
  SqliteOwnRemindersRepository,
} from "./adapters/sqlite/sqlite-own-reminders-repository.ts";
import {
  deleteMemberReminderSettings,
  SqliteReminderSettingsRepository,
} from "./adapters/sqlite/sqlite-reminder-settings-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { AddComment } from "./application/add-comment.ts";
import { ListUpcomingBirthdays } from "./application/birthdays.ts";
import { CalendarLinkTarget } from "./application/calendar-link-target.ts";
import { CalendarReminders } from "./application/calendar-reminders.ts";
import { ChangeEvent } from "./application/change-event.ts";
import { ChangeEventSafely } from "./application/change-event-safely.ts";
import { CreateEvent } from "./application/create-event.ts";
import { DeleteComment } from "./application/delete-comment.ts";
import { DeleteEvent } from "./application/delete-event.ts";
import { EventsSearch } from "./application/events-search.ts";
import { FeedLinks } from "./application/feed-links.ts";
import { FeedThrottle } from "./application/feed-throttle.ts";
import { FetchFeed } from "./application/fetch-feed.ts";
import { GetEvent } from "./application/get-event.ts";
import { ListComments } from "./application/list-comments.ts";
import { ListOccurrences } from "./application/list-occurrences.ts";
import { OutsideCalendarRefreshes } from "./application/outside-calendar-refreshes.ts";
import { OutsideCalendars } from "./application/outside-calendars.ts";
import { OutsideEvents } from "./application/outside-events.ts";
import { OwnReminders } from "./application/own-reminders.ts";
import { ListParticipants } from "./application/participants.ts";
import { GetReminderSettings, SetReminderSettings } from "./application/reminder-settings.ts";
import { SearchEvents } from "./application/search-events.ts";
import { ShareEvent } from "./application/share-event.ts";
import type { CalendarWriting } from "./application/writing.ts";
import { parseProfileBirthdayId } from "./domain/birthdays.ts";
import type { Members } from "./ports/members.ts";
import type { OutsideFileReader } from "./ports/outside-file-reader.ts";
import type { TimeZones } from "./ports/time-zones.ts";

/** The calendar's name in a phone that adds the feed, as X-WR-CALNAME. */
const FEED_CALENDAR_NAME = "NotHomeAlone";

/**
 * The composition root of the calendar: events, repeats, time zones and who may do what
 * (docs/calendar/spec.md). A test may read outside files its own way.
 */
export function createCalendarModule(
  platform: ModulePlatform,
  outsideFileReader: OutsideFileReader = createWorkerOutsideFileReader(),
): ModuleDefinition {
  const madeThrough = platform.madeThrough.of(CALENDAR_MODULE_KEY);
  const events = new SqliteEventRepository(platform.database.db, madeThrough);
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
  const comments = new SqliteCommentRepository(platform.database.db);
  const commentNotifications = new PlatformCommentNotifications(
    platform.notifications,
    platform.members,
  );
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
  const feedLinks = new SqliteFeedLinkRepository(platform.database.db);
  const feedSecrets = new CryptoFeedSecrets();
  // Resolved through the shared connection, so inside a change's transaction.
  const placeLinks = new PlatformPlaceLinks(platform.links);
  const writing: CalendarWriting = {
    events,
    transactions,
    changes: new LiveCalendarChanges(platform.liveEvents),
    members,
    timeZones,
    placeLinks,
    clock: platform.clock,
    reminders,
    comments,
    commentNotifications,
  };

  const outsideCalendars = new SqliteOutsideCalendarRepository(platform.database.db);
  const outsideCalendarChanges = new LiveOutsideCalendarChanges(platform.liveEvents);
  const outsideLinks = platform.seals.of(CALENDAR_MODULE_KEY);
  const outsideCalendarRefreshes = new OutsideCalendarRefreshes({
    calendars: outsideCalendars,
    transactions,
    links: outsideLinks,
    outgoingFetch: platform.outgoingFetch,
    reader: outsideFileReader,
    members,
    timeZones,
    changes: outsideCalendarChanges,
    calendarIsOn: () => platform.modules.isOn(CALENDAR_MODULE_KEY),
    clock: platform.clock,
    logger: platform.logger,
  });

  const outsideEvents = new OutsideEvents(outsideCalendars, platform.clock);
  const listOccurrencesUpTo = (maxDays: number): ListOccurrences =>
    new ListOccurrences(events, members, timeZones, outsideEvents, maxDays);
  const searchEvents = new SearchEvents(
    { events, placeLinks, timeZones, clock: platform.clock },
    SEARCH_PAGE_SIZE,
  );
  const createEvent = new CreateEvent(writing);
  const getEvent = new GetEvent(events, members);
  const changeEvent = new ChangeEvent(writing);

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

  /**
   * The notification type of a mention, its item the comment's id. It shows only while the comment
   * is there and the member sees its event (docs/calendar/spec.md, Comments).
   */
  const mentionedType: ModuleNotificationType = {
    name: MENTIONED,
    titleKey: "notifications.mentioned.title",
    bodyKey: "notifications.mentioned.body",
    settingsLabelKey: "notifications.mentioned.settingsLabel",
    audience: "members",
    itemVisibleTo: (commentId, member) => {
      const eventId = comments.eventOf(commentId, member.memberId);
      return eventId !== undefined && events.visibleTo(eventId, member.memberId);
    },
  };

  return {
    key: CALENDAR_MODULE_KEY,
    nameKey: "name",
    // docs/calendar/spec.md, Who may do what: a Parent starts with edit, a Child with view.
    roleDefaults: { parent: "edit", child: "view" },
    routes: [
      ...calendarRouteHandlers(
        {
          listOccurrences: listOccurrencesUpTo(OCCURRENCE_RANGE_MAX_DAYS),
          searchEvents,
          listUpcomingBirthdays: new ListUpcomingBirthdays(
            { events, members, timeZones },
            OCCURRENCE_RANGE_MAX_DAYS,
          ),
          listParticipants: new ListParticipants(members),
          createEvent,
          getEvent,
          changeEvent,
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
          listComments: new ListComments(events, comments),
          addComment: new AddComment(writing),
          deleteComment: new DeleteComment(writing),
          madeThrough,
        },
        members,
        placeLinks,
      ),
      ...feedRouteHandlers(
        {
          feedLinks: new FeedLinks({
            links: feedLinks,
            secrets: feedSecrets,
            members,
            transactions,
            clock: platform.clock,
            instanceOrigin: platform.instanceOrigin,
          }),
          fetchFeed: new FetchFeed({
            links: feedLinks,
            secrets: feedSecrets,
            events,
            members,
            placeLinks,
            throttle: new FeedThrottle(platform.clock),
            clock: platform.clock,
            calendarName: FEED_CALENDAR_NAME,
            host: new URL(platform.instanceOrigin).host,
          }),
        },
        members,
      ),
      ...outsideCalendarRouteHandlers(
        new OutsideCalendars({
          calendars: outsideCalendars,
          transactions,
          links: outsideLinks,
          outgoingFetch: platform.outgoingFetch,
          refreshes: outsideCalendarRefreshes,
          members,
          changes: outsideCalendarChanges,
          clock: platform.clock,
          most: OUTSIDE_CALENDARS_MAX,
        }),
        members,
      ),
    ],
    eventTypes: calendarEvents,
    notificationTypes: [
      reminderType(EVENT_REMINDER, "eventReminder"),
      reminderType(BIRTHDAY_REMINDER, "birthdayReminder"),
      mentionedType,
    ],
    // Today's events and the coming week's birthdays (docs/calendar/spec.md#today-card).
    todayCards: [
      {
        key: "today",
        reads: [calendarRoutes.listCalendarOccurrences, calendarRoutes.listUpcomingBirthdays],
      },
    ],
    linkTarget: new CalendarLinkTarget(events),
    search: new EventsSearch({
      searchEvents,
      outsideEvents,
      placeLinks,
      members,
      timeZones,
      madeThrough,
      clock: platform.clock,
    }),
    assistant: eventAssistantActions({
      listOccurrences: listOccurrencesUpTo(LISTED_DAYS_MAX),
      createEvent,
      getEvent,
      changeEvent: new ChangeEventSafely({ changeEvent, events, timeZones }),
      outsideEvents,
      placeLinks,
      members,
      timeZones,
      madeThrough,
    }),
    // A removed member's private events go; their shared events stay, still theirs, and so does
    // their taking part in any event, shown as removed
    // (docs/modules/decisions/0012-removed-member-handler.md). Their reminder settings and own
    // reminders go, and so do everyone's reminders of their profile birthday; the platform removes
    // their own reminders. The comments on their private events go with them, and so do those
    // comments' mentions. Their feed link ends. Outside calendars go and stay as events do, and what
    // the member hid goes.
    memberRemoved: ({ tx, familyId, memberId }) => {
      deleteFeedLinks(tx, familyId, memberId);
      const deleted = deleteMemberPrivateEvents(tx, familyId, memberId);
      madeThrough.removed(deleted.eventIds);
      commentNotifications.commentsDeleted(deleted.commentIds);
      deleteMemberReminderSettings(tx, familyId, memberId);
      deleteMemberOwnReminders(tx, familyId, memberId);
      deleteMemberOutsideCalendars(tx, familyId, memberId);
      reminders.removeBirthday(memberId);
      return noFilesToRemove;
    },
    deleteData: ({ tx, familyId }) => {
      deleteFeedLinks(tx, familyId, null);
      deleteCalendarData(tx, familyId);
      deleteOutsideCalendars(tx, familyId);
      return noFilesToRemove;
    },
    // A member who may no longer see the calendar loses their feed link, and switching the calendar
    // off ends everyone's, at once and for good: turning it back on doesn't bring a link back
    // (docs/calendar/decisions/0013-ical-feed-as-built.md).
    accessLost: ({ tx, familyId, memberId }) => {
      deleteFeedLinks(tx, familyId, memberId);
    },
    // It skips while the calendar is off, as chores run either way.
    hourlyChores: [
      { name: "outside calendars' refresh", run: () => outsideCalendarRefreshes.refreshDue() },
    ],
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
