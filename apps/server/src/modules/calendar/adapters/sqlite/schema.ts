import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import { families } from "../../../../platform/database/schema.ts";
import type { Repeat } from "../../domain/event.ts";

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
