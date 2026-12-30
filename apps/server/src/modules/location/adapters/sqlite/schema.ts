import { sql } from "drizzle-orm";
import {
  check,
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
    /** Whether the phone sends nothing more until it moves; null when it didn't say. */
    silentAtRest: integer("silent_at_rest", { mode: "boolean" }),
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
    /**
     * Since when location has been On (location 0012): the end of the pause while paused, null while
     * stopped.
     */
    onSince: integer("on_since", { mode: "timestamp_ms" }),
    /** On only for a "Share for a while" that an older app started: Off once none runs. */
    onForSharesOnly: integer("on_for_shares_only", { mode: "boolean" }).notNull().default(false),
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
    /** Since when they may; null for a yes from before location 0012. */
    connectionsMayKnowSince: integer("connections_may_know_since", { mode: "timestamp_ms" }),
    /**
     * Since when their phone may send for connections without sharing: no position taken before it,
     * while they didn't share, is used. Null while not allowed, as for every choice made before 0008.
     */
    connectionsWithoutSharingSince: integer("connections_without_sharing_since", {
      mode: "timestamp_ms",
    }),
    /**
     * Set for each yes that covers only times when someone sees the member, until they were asked
     * once to extend it (location 0012).
     */
    connectionsWithoutSharingToAsk: integer("connections_without_sharing_to_ask", {
      mode: "boolean",
    })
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
    // Home until server 1.30, which no code reads any more; kept with its index so that the server
    // before it still starts after a rollback (integrations 0008).
    isHome: integer("is_home", { mode: "boolean" }).notNull().default(false),
    /** Ticked by a Parent: connections may know who is at it (integrations 0008). */
    connectionsMayKnow: integer("connections_may_know", { mode: "boolean" })
      .notNull()
      .default(false),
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
 * Each member's own reminders at a place (docs/location/reminders.md, location 0011), which only
 * their owner reads.
 */
export const locationReminders = sqliteTable(
  "location_reminders",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** Whose reminder it is. */
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** Who arrives or leaves: the owner themselves, or someone who shares with them. */
    subjectMemberId: text("subject_member_id")
      .notNull()
      .references(() => membersTable.id),
    text: text("text").notNull(),
    when: text("when_it_comes", { enum: ["arrive", "leave"] }).notNull(),
    /**
     * The one place it is about, or null for any place with `any_place_icon`. No foreign key: the
     * reminder outlives its place, and says that the place was deleted.
     */
    placeId: text("place_id"),
    anyPlaceIcon: text("any_place_icon", { enum: placeIcons }),
    repeat: text("repeat", { enum: ["once", "every-time"] }).notNull(),
    /** The linked item's module and id; both null for no link. */
    linkModule: text("link_module"),
    linkItemId: text("link_item_id"),
    /** `came` for a one-time reminder that was used. */
    status: text("status", { enum: ["set", "came"] })
      .notNull()
      .default("set"),
    /** When it was set, set again, or changed in what makes it come. */
    setAt: integer("set_at", { mode: "timestamp_ms" }).notNull(),
    lastCameAt: integer("last_came_at", { mode: "timestamp_ms" }),
    /** The place of an arrival or a leave noticed but not yet told; null for none. */
    notYetToldPlaceId: text("not_yet_told_place_id"),
    /** Set while a deleted or cleared one can still be restored by Undo. */
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("location_reminders_family_member_idx").on(table.familyId, table.memberId),
    index("location_reminders_family_subject_idx").on(table.familyId, table.subjectMemberId),
    check(
      "location_reminders_place_check",
      sql`(${table.placeId} IS NULL) <> (${table.anyPlaceIcon} IS NULL)`,
    ),
    check(
      "location_reminders_link_check",
      sql`(${table.linkModule} IS NULL) = (${table.linkItemId} IS NULL)`,
    ),
  ],
);

/**
 * The own track's newest position of each member, read by nothing but their own reminders
 * (docs/location/decisions/0011-reminders-at-a-place.md).
 */
export const locationOwnLatest = sqliteTable(
  "location_own_latest",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
    latitude: real("latitude").notNull(),
    longitude: real("longitude").notNull(),
    accuracyM: real("accuracy_m").notNull(),
    /** As in `location_latest`. */
    silentAtRest: integer("silent_at_rest", { mode: "boolean" }),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId] })],
);

/** The places each member is inside by their own track, read by nothing but their own reminders. */
export const locationOwnPlacePresence = sqliteTable(
  "location_own_place_presence",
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
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId, table.placeId] })],
);

/**
 * What connections are told of each member who chose it comes from these two tables alone
 * (docs/integrations/decisions/0008-places-for-connections.md#the-own-track): their newest position
 * taken while they allowed that. No family member ever reads it. Apart from the reminders' tables,
 * so neither use reads what was allowed for the other.
 */
export const locationConnectionLatest = sqliteTable(
  "location_connection_latest",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
    latitude: real("latitude").notNull(),
    longitude: real("longitude").notNull(),
    accuracyM: real("accuracy_m").notNull(),
    /** As in `location_latest`. */
    silentAtRest: integer("silent_at_rest", { mode: "boolean" }),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId] })],
);

/** The places each member is inside by that position, ticked or not; only ticked ones are told. */
export const locationConnectionPlacePresence = sqliteTable(
  "location_connection_place_presence",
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
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId, table.placeId] })],
);

/** The families whose admins are still to be told, once, that home or away ended (0008). */
export const locationHomeOrAwayEndings = sqliteTable("location_home_or_away_endings", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
});

/** The families whose members' settings are still to be moved to the one switch (location 0012). */
export const locationSwitchUpgrades = sqliteTable("location_switch_upgrades", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
});

/** What each member is still to be told, once, of what that upgrade changed for them. */
export const locationSwitchNotices = sqliteTable(
  "location_switch_notices",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** `works` and `waits` are about their reminders alone. */
    news: text("news", { enum: ["stopped", "paused", "works", "waits"] }).notNull(),
    /** How many of their reminders about themselves it concerns. */
    reminders: integer("reminders").notNull(),
    /** Whether it concerns integrations too. */
    integrations: integer("integrations", { mode: "boolean" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId] })],
);

/**
 * The members with "Use my location for my own reminders" on; no row while it is off. Read only by
 * the upgrade to the one switch (location 0012), and kept for a return to the release before it.
 */
export const locationOwnReminderConsents = sqliteTable(
  "location_own_reminder_consents",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    /** Since when it is on: no position taken before it is used. */
    since: integer("since", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId] })],
);

/**
 * What each app session reported of sending for own reminders. A session with no row is of an app
 * that doesn't know them.
 */
export const locationReminderPhones = sqliteTable(
  "location_reminder_phones",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The app's session, which accounts owns; the hourly chore deletes the rows of ended ones. */
    sessionId: text("session_id").notNull(),
    memberId: text("member_id")
      .notNull()
      .references(() => membersTable.id),
    canSend: integer("can_send", { mode: "boolean" }).notNull(),
    /** Whether the server's last answer told the phone to send for own reminders. */
    toldToSend: integer("told_to_send", { mode: "boolean" }).notNull(),
    /** The same two for connections; false for an app that doesn't know that purpose. */
    canSendForConnections: integer("can_send_for_connections", { mode: "boolean" })
      .notNull()
      .default(false),
    toldToSendForConnections: integer("told_to_send_for_connections", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.sessionId] }),
    index("location_reminder_phones_family_member_idx").on(table.familyId, table.memberId),
  ],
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
