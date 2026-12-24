import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import type { OutsideCalendarColour, OutsideCalendarError } from "@nothomealone/contracts";
import { families } from "../../../../platform/database/schema.ts";
import type { Repeat } from "../../domain/event.ts";
import type { ReminderChoice as StoredReminderChoice } from "../../domain/reminder-choices.ts";

/**
 * Accounts' `members` table by its name and key alone, for the foreign keys below. Accounts owns
 * the table; not exported, so drizzle-kit never takes it for a table of this schema.
 */
const membersTable = sqliteTable("members", { id: text("id").primaryKey() });

// Times on an event's wall clock are text: an all-day event's `YYYY-MM-DD`, its end its last day;
// a timed event's `YYYY-MM-DDTHH:mm` in its IANA zone (docs/calendar/decisions/0004-time-zones.md).
// The `*_utc` columns are milliseconds since the epoch, kept only to find rows by range; the
// occurrences are always worked out from the wall-clock times. Every index starts with `family_id`
// (docs/architecture/decisions/0010-family-key.md). The member columns keep a removed member's id,
// as shared events stay under their name (docs/modules/decisions/0012-removed-member-handler.md).

/**
 * An event, a repeating event's series, or one occurrence of a series changed apart from it: a
 * row with `series_id` and `original_start`, a full copy of the occurrence's fields, which goes
 * with its series.
 */
export const calendarEvents = sqliteTable(
  "calendar_events",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The member who made the event; a changed occurrence's is its series'. */
    ownerId: text("owner_id")
      .notNull()
      .references(() => membersTable.id),
    /** A changed occurrence's series; null for an event or a series. */
    seriesId: text("series_id").references((): AnySQLiteColumn => calendarEvents.id, {
      onDelete: "cascade",
    }),
    /** A changed occurrence's key: its start on the series' schedule; null otherwise. */
    originalStart: text("original_start"),
    /** Trimmed, 1–120 characters. */
    title: text("title").notNull(),
    /** Trimmed, at most 2000 characters; empty for none. */
    description: text("description").notNull(),
    /** Trimmed, at most 200 characters; empty for none. */
    place: text("place").notNull(),
    /**
     * Its place as a link to another module's item, such as a family place
     * (docs/modules/decisions/0017-links-as-built.md): the module's key and the item's id, both set
     * or both null, and never with a `place` text. The rules are kept in code, not by a CHECK:
     * adding a table CHECK makes drizzle-kit rebuild the table, which its foreign key to itself
     * makes risky.
     */
    placeLinkModule: text("place_link_module"),
    placeLinkItemId: text("place_link_item_id"),
    /** One of the domain's fixed categories; a text, so the list can grow without a migration. */
    category: text("category").notNull(),
    /** Only its owner sees a private event; a changed occurrence's is its series'. */
    private: integer("private", { mode: "boolean" }).notNull(),
    allDay: integer("all_day", { mode: "boolean" }).notNull(),
    startLocal: text("start_local").notNull(),
    endLocal: text("end_local").notNull(),
    /** A timed event's IANA zone; null for an all-day event. */
    timeZone: text("time_zone"),
    /** How a series repeats, as JSON; null for an event that doesn't and a changed occurrence. */
    repeat: text("repeat", { mode: "json" }).$type<Repeat>(),
    /**
     * A Birthday's year of birth, for "Turns N"; a changed occurrence's is its series'
     * (docs/calendar/decisions/0010-birthdays-as-built.md).
     */
    birthYear: integer("birth_year"),
    /** When the row's own first occurrence starts; an all-day row's widened by 14 hours. */
    startsAtUtc: integer("starts_at_utc", { mode: "timestamp_ms" }).notNull(),
    /** When the row's own first occurrence ends; an all-day row's widened by 14 hours. */
    endsAtUtc: integer("ends_at_utc", { mode: "timestamp_ms" }).notNull(),
    /** When a series' last occurrence ends; null for one that never ends, or no series. */
    repeatEndsAtUtc: integer("repeat_ends_at_utc", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("calendar_events_family_starts_idx").on(table.familyId, table.startsAtUtc),
    index("calendar_events_family_series_idx").on(table.familyId, table.seriesId),
    uniqueIndex("calendar_events_series_original_start_idx").on(
      table.seriesId,
      table.originalStart,
    ),
    check(
      "calendar_events_changed_occurrence_check",
      sql`(${table.seriesId} IS NULL) = (${table.originalStart} IS NULL) AND (${table.seriesId} IS NULL OR ${table.repeat} IS NULL)`,
    ),
    check(
      "calendar_events_time_zone_check",
      sql`(${table.allDay} = 1) = (${table.timeZone} IS NULL)`,
    ),
  ],
);

/** The occurrences of a series deleted alone, by their key. */
export const calendarEventExclusions = sqliteTable(
  "calendar_event_exclusions",
  {
    eventId: text("event_id")
      .notNull()
      .references(() => calendarEvents.id, { onDelete: "cascade" }),
    /** The deleted occurrence's key: its start on the series' schedule. */
    originalStart: text("original_start").notNull(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.originalStart] })],
);

/** The members taking part in an event or in a changed occurrence, a removed one too. */
export const calendarEventParticipants = sqliteTable(
  "calendar_event_participants",
  {
    eventId: text("event_id")
      .notNull()
      .references(() => calendarEvents.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.memberId] })],
);

/**
 * A member's default reminders, a row only while they differ from the defaults
 * (docs/calendar/decisions/0011-reminders-as-built.md). A null `*_before` is None; its minute then
 * keeps the default's, so turning it back on starts from there.
 */
export const calendarReminderSettings = sqliteTable(
  "calendar_reminder_settings",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** How many minutes before a timed event's start; null for none. */
    timedMinutesBefore: integer("timed_minutes_before"),
    /** How many days before an all-day event's first day; null for none. */
    allDayDaysBefore: integer("all_day_days_before"),
    /** At what minute past midnight on the member's wall clock an all-day reminder fires. */
    allDayMinute: integer("all_day_minute").notNull(),
    /** How many days before a birthday; null for none. */
    birthdayDaysBefore: integer("birthday_days_before"),
    /** At what minute past midnight on the member's wall clock a birthday reminder fires. */
    birthdayMinute: integer("birthday_minute").notNull(),
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.memberId] }),
    check(
      "calendar_reminder_settings_timed_check",
      sql`${table.timedMinutesBefore} IS NULL OR ${table.timedMinutesBefore} IN (0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080)`,
    ),
    check(
      "calendar_reminder_settings_all_day_check",
      sql`${table.allDayDaysBefore} IS NULL OR ${table.allDayDaysBefore} IN (0, 1, 2, 7)`,
    ),
    check(
      "calendar_reminder_settings_birthday_check",
      sql`${table.birthdayDaysBefore} IS NULL OR ${table.birthdayDaysBefore} IN (0, 1, 2, 7)`,
    ),
    check(
      "calendar_reminder_settings_minutes_check",
      sql`${table.allDayMinute} BETWEEN 0 AND 1439 AND ${table.birthdayMinute} BETWEEN 0 AND 1439`,
    ),
  ],
);

/**
 * A member's own reminders on a series, for every occurrence of it; an empty list turns them off.
 * No row means the member's defaults. Only the member ever writes their row.
 */
export const calendarEventMemberReminders = sqliteTable(
  "calendar_event_member_reminders",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    eventId: text("event_id")
      .notNull()
      .references(() => calendarEvents.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** Up to 3 choices: `{ minutesBefore }` or `{ daysBefore, minute }`. */
    choices: text("choices", { mode: "json" }).$type<StoredReminderChoice[]>().notNull(),
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.memberId] }),
    index("calendar_event_member_reminders_member_idx").on(table.familyId, table.memberId),
  ],
);

/**
 * Comments on events (docs/calendar/spec.md, Comments): plain text, a mention stored as the token
 * `<@memberId>`. A comment is on the row that was opened: an event, a series, or a changed
 * occurrence's own row, and goes with that row, by the foreign key's cascade. It outlives its
 * author's removal, as accounts keeps the member's row; `deleteData` deletes them.
 */
export const calendarEventComments = sqliteTable(
  "calendar_event_comments",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    eventId: text("event_id")
      .notNull()
      .references(() => calendarEvents.id, { onDelete: "cascade" }),
    /** The member who wrote it. */
    authorId: text("author_id")
      .notNull()
      .references(() => membersTable.id),
    /** Trimmed, 1–2000 characters. */
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("calendar_event_comments_family_event_idx").on(
      table.familyId,
      table.eventId,
      table.createdAt,
    ),
  ],
);

/**
 * Each member's iCal feed link, at most one (docs/calendar/decisions/0013-ical-feed-as-built.md).
 * The link's token is `<id>_<secret>`; only the secret's SHA-256 is kept, so the database alone
 * never opens a feed. A new link replaces the row, which ends the old one at once.
 */
export const calendarFeedLinks = sqliteTable(
  "calendar_feed_links",
  {
    /** The link's public id: 12 characters of `[a-z0-9]`, the part of the token logs may hold. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .unique()
      .references(() => membersTable.id),
    /** The SHA-256 of the secret, 32 bytes. */
    secretHash: blob("secret_hash", { mode: "buffer" }).notNull(),
    /** Only the events the member takes part in, and every profile birthday. */
    onlyTakingPart: integer("only_taking_part", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When a calendar last fetched it, written at most every 5 minutes; null if never. */
    lastFetchedAt: integer("last_fetched_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("calendar_feed_links_family_idx").on(table.familyId),
    check("calendar_feed_links_secret_hash_check", sql`length(${table.secretHash}) = 32`),
  ],
);

/**
 * Outside calendars, each shown by its iCal link (docs/calendar/decisions/0014-outside-calendars.md).
 * The link is sealed for the row's id, so the database alone doesn't give it away. A shared one
 * outlives its owner's removal, as a shared event does.
 */
export const calendarOutsideCalendars = sqliteTable(
  "calendar_outside_calendars",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The member who added it. */
    ownerId: text("owner_id")
      .notNull()
      .references(() => membersTable.id),
    private: integer("private", { mode: "boolean" }).notNull(),
    name: text("name").notNull(),
    /** One of the eight member colours, by its name. */
    colour: text("colour").$type<OutsideCalendarColour>().notNull(),
    sealedLink: blob("sealed_link", { mode: "buffer" }).notNull(),
    /** What the last good fetch answered, to ask only whether the file changed since. */
    etag: text("etag"),
    lastModified: text("last_modified"),
    /** When a refresh last started, whatever came of it; null before the first. */
    lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
    /** When a refresh last succeeded, the file changed or not. */
    lastUpdatedAt: integer("last_updated_at", { mode: "timestamp_ms" }),
    /** When the occurrences were last worked out, and the family's zone they were worked out in. */
    lastExpandedAt: integer("last_expanded_at", { mode: "timestamp_ms" }),
    expandedTimeZone: text("expanded_time_zone"),
    /** Why the last refresh failed, by its code; null when it succeeded. */
    lastError: text("last_error").$type<OutsideCalendarError>(),
    skippedEvents: integer("skipped_events").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("calendar_outside_calendars_family_idx").on(table.familyId)],
);

/**
 * The outside calendars' occurrences, worked out as each file is read and replaced whole by its next
 * good refresh. Kept apart from `calendar_events`, so nothing else of the calendar reaches them. An
 * all-day one has its dates, and its moments widened to where any zone's days lie, as events have.
 */
export const calendarOutsideOccurrences = sqliteTable(
  "calendar_outside_occurrences",
  {
    id: integer("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    calendarId: text("calendar_id")
      .notNull()
      .references(() => calendarOutsideCalendars.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    place: text("place").notNull(),
    description: text("description").notNull(),
    allDay: integer("all_day", { mode: "boolean" }).notNull(),
    startDate: text("start_date"),
    /** Its last day. */
    endDate: text("end_date"),
    startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(),
    endsAt: integer("ends_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("calendar_outside_occurrences_range_idx").on(
      table.familyId,
      table.calendarId,
      table.startsAt,
    ),
    check(
      "calendar_outside_occurrences_dates_check",
      sql`${table.allDay} = (${table.startDate} IS NOT NULL) AND ${table.allDay} = (${table.endDate} IS NOT NULL)`,
    ),
  ],
);

/** The outside calendars each member hides from themselves; no row means shown. */
export const calendarOutsideHidden = sqliteTable(
  "calendar_outside_hidden",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    calendarId: text("calendar_id")
      .notNull()
      .references(() => calendarOutsideCalendars.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.memberId, table.calendarId] }),
    index("calendar_outside_hidden_calendar_idx").on(table.familyId, table.calendarId),
  ],
);
