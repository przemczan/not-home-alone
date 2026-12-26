import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { hostedMapProviders, placeIcons } from "@nothomealone/contracts";
import { families } from "../../../../platform/database/schema.ts";

/**
 * Accounts' `members` table by its name and key alone, for the foreign keys below. Accounts owns
 * the table; this module reaches accounts only through its index.ts. Not exported, so drizzle-kit
 * never takes it for a table of this schema.
 */
const membersTable = sqliteTable("members", { id: text("id").primaryKey() });

// Times are milliseconds since the epoch, read as a `Date`. Every table has a `family_id`, and
// every index starts with it (docs/architecture/decisions/0010-family-key.md). The rows of a
// removed member are deleted by the removed-member handler (docs/location/data.md#a-removed-member).

/** The history: every position a phone uploaded, kept for the family's history days. */
export const locationPositions = sqliteTable(
  "location_positions",
  {
    /** The phone's UUID, so a resent position is ignored. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** When the phone took the fix. */
    recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
    receivedAt: integer("received_at", { mode: "timestamp_ms" }).notNull(),
    latitude: real("latitude").notNull(),
    longitude: real("longitude").notNull(),
    accuracyM: real("accuracy_m").notNull(),
    mode: text("mode", { enum: ["still", "moving", "live"] }).notNull(),
    /** Whether the phone was moving then, also in live mode; null when it didn't say. */
    moving: integer("moving", { mode: "boolean" }),
    batteryPercent: integer("battery_percent"),
  },
  (table) => [
    index("location_positions_family_member_recorded_idx").on(
      table.familyId,
      table.memberId,
      table.recordedAt,
    ),
  ],
);

/** The newest position of each member, which stays past the history days. */
export const locationLatest = sqliteTable(
  "location_latest",
  {
    /** The id of the position this row holds. */
    id: text("id").notNull(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
    receivedAt: integer("received_at", { mode: "timestamp_ms" }).notNull(),
    latitude: real("latitude").notNull(),
    longitude: real("longitude").notNull(),
    accuracyM: real("accuracy_m").notNull(),
    mode: text("mode", { enum: ["still", "moving", "live"] }).notNull(),
    /** Whether the phone was moving then, also in live mode; null when it didn't say. */
    moving: integer("moving", { mode: "boolean" }),
    batteryPercent: integer("battery_percent"),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId] })],
);

/** One row per member who ever opened the module. */
export const locationSharing = sqliteTable(
  "location_sharing",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    pausedUntil: integer("paused_until", { mode: "timestamp_ms" }),
    stopped: integer("stopped", { mode: "boolean" }).notNull().default(false),
    /** A Child's "Decides about their own location". */
    decidesOwnLocation: integer("decides_own_location", { mode: "boolean" })
      .notNull()
      .default(false),
    noticeShownAt: integer("notice_shown_at", { mode: "timestamp_ms" }),
    /** The default check-in recipients' member ids, as a JSON array. */
    checkInRecipientIds: text("check_in_recipient_ids", { mode: "json" })
      .$type<readonly string[]>()
      .notNull()
      .default([]),
    /** The newest state the phone reported (location off, permission revoked); null for none. */
    phoneState: text("phone_state"),
    phoneStateAt: integer("phone_state_at", { mode: "timestamp_ms" }),
    /** "Connections may know when I'm home". */
    connectionsMayKnowWhenHome: integer("connections_may_know_when_home", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId] })],
);

/** The members each member chose to share with. */
export const locationSharingChoices = sqliteTable(
  "location_sharing_choices",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    viewerId: text("viewer_id")
      .notNull()
      .references(() => membersTable.id),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId, table.viewerId] })],
);

/** "Share my location for a while". */
export const locationTemporaryShares = sqliteTable(
  "location_temporary_shares",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** The viewers' member ids, as a JSON array. */
    viewerIds: text("viewer_ids", { mode: "json" }).$type<readonly string[]>().notNull(),
    startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(),
    /** Null for "until I stop". */
    endsAt: integer("ends_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("location_temporary_shares_family_member_idx").on(table.familyId, table.memberId),
  ],
);

/**
 * When each member shared with each viewer. `ended_at` is null while the period lasts. The columns
 * are not called `from` and `to`, which are SQL keywords.
 */
export const locationSharingPeriods = sqliteTable(
  "location_sharing_periods",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    viewerId: text("viewer_id")
      .notNull()
      .references(() => membersTable.id),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    endedAt: integer("ended_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("location_sharing_periods_family_member_viewer_started_idx").on(
      table.familyId,
      table.memberId,
      table.viewerId,
      table.startedAt,
    ),
    // For the removal of a viewer, who is deleted from every member's periods.
    index("location_sharing_periods_family_viewer_idx").on(table.familyId, table.viewerId),
  ],
);

/** The family's saved places. */
export const locationPlaces = sqliteTable(
  "location_places",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    name: text("name").notNull(),
    latitude: real("latitude").notNull(),
    longitude: real("longitude").notNull(),
    /** 50 to 1000 metres. */
    radiusM: integer("radius_m").notNull().default(150),
    /** One of the contract's place icons; `pin` by default. */
    icon: text("icon", { enum: placeIcons }).notNull().default("pin"),
    /** Kept when its creator is removed: a place is a shared item. */
    createdBy: text("created_by")
      .notNull()
      .references(() => membersTable.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** Marked by a Parent as the family's Home; at most one place of a family is. */
    isHome: integer("is_home", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    uniqueIndex("location_places_family_home_idx")
      .on(table.familyId)
      .where(sql`${table.isHome} = 1`),
  ],
);

/** Who is told when whom arrives at or leaves a place. */
export const locationPlaceAlerts = sqliteTable(
  "location_place_alerts",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** Who is told. */
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    placeId: text("place_id")
      .notNull()
      .references(() => locationPlaces.id),
    /** Who they are told about. */
    subjectMemberId: text("subject_member_id")
      .notNull()
      .references(() => membersTable.id),
    onArrive: integer("on_arrive", { mode: "boolean" }).notNull().default(false),
    onLeave: integer("on_leave", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    primaryKey({
      columns: [table.familyId, table.memberId, table.placeId, table.subjectMemberId],
    }),
  ],
);

/** The places a member is inside now, to tell an arrival and a leave apart. */
export const locationPlacePresence = sqliteTable(
  "location_place_presence",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    placeId: text("place_id")
      .notNull()
      .references(() => locationPlaces.id),
    since: integer("since", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId, table.placeId] })],
);

/**
 * The family's settings, set by admins. The map area and the hosted map's columns come with the
 * maps part of the module.
 */
export const locationSettings = sqliteTable("location_settings", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
  /** How many days of positions are kept: 0 for none (the newest position only), 1, 7, 14 or 30. */
  historyDays: integer("history_days").notNull().default(7),
  /**
   * The hosted map the web and both apps use instead of the map file: `openfreemap`, `maptiler` or
   * `stadia`; null for the map file (docs/location/maps.md#a-hosted-map).
   */
  hostedMapProvider: text("hosted_map_provider", { enum: hostedMapProviders }),
  /**
   * The family's own key for MapTiler or Stadia Maps. Not a secret from members, as it goes into
   * the style URL their apps load, but never logged.
   */
  hostedMapApiKey: text("hosted_map_api_key"),
  /** Whether the Play build's app shows Google Maps instead. */
  googleMapsInPlayApp: integer("google_maps_in_play_app", { mode: "boolean" })
    .notNull()
    .default(false),
});
