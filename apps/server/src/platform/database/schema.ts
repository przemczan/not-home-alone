import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import {
  aiProviderKinds,
  mailServerSecurities,
  type AiProviderAdminReason,
  type ReleaseCheckFailure,
} from "@nothomealone/contracts";
import type { UpdateReason, UpdateState, UpdateStep } from "@nothomealone/update-helper";
import type { RequestForm } from "../ai-provider/request-form.ts";
import { BACKUP_FAILED_CONTEXTS } from "../backups/backup-types.ts";
import { SNAPSHOT_KINDS } from "../backups/layout.ts";

/**
 * The families of the instance, which every module table points to with its `family_id`
 * (docs/architecture/decisions/0010-family-key.md). An instance holds one now.
 */
export const families = sqliteTable("families", {
  id: text("id").primaryKey(),
  /** Milliseconds since the epoch, read as a `Date`. */
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  /** The family's name (docs/product/decisions/0016-family-name.md); null for none. */
  name: text("name"),
  /**
   * The family's IANA time zone (docs/accounts-and-access/decisions/0021-family-time-zone.md); null
   * reads as the server's.
   */
  timeZone: text("time_zone"),
});

/**
 * Whether each module is switched on for a family (docs/modules/decisions/0003-switching-at-run-time.md).
 * No row means on, so a new instance and a module added later both start on (0005).
 */
export const moduleSwitches = sqliteTable(
  "module_switches",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    moduleKey: text("module_key").notNull(),
    switchedOn: integer("switched_on", { mode: "boolean" }).notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
    /** The admin who switched it last; no foreign key, as the platform sits below accounts. */
    changedByMemberId: text("changed_by_member_id").notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.moduleKey] })],
);

/**
 * A member's own permission on a module, where it differs from their role's default
 * (docs/accounts-and-access/decisions/0011-permissions-and-item-ownership.md). No row means the
 * role's default, so the member follows any later change to the defaults.
 */
export const memberModulePermissions = sqliteTable(
  "member_module_permissions",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** No foreign key, as the platform sits below accounts. */
    memberId: text("member_id").notNull(),
    moduleKey: text("module_key").notNull(),
    permission: text("permission", { enum: ["edit", "view", "none"] }).notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
    /** The Parent or admin who changed it last; no foreign key, like `member_id`. */
    changedByMemberId: text("changed_by_member_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.memberId, table.moduleKey] }),
    check(
      "member_module_permissions_permission_check",
      sql`${table.permission} IN ('edit', 'view', 'none')`,
    ),
  ],
);

/**
 * The modules a member picked for their bar in the mobile app, in order
 * (docs/mobile-app/decisions/0042-each-member-picks-their-bar.md). No row means they never chose,
 * so they follow any later change to the default.
 */
export const memberBars = sqliteTable(
  "member_bars",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** No foreign key, as the platform sits below accounts. */
    memberId: text("member_id").notNull(),
    moduleKeys: text("module_keys", { mode: "json" }).$type<readonly string[]>().notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId] })],
);

/**
 * The connection an item was added through and the one it was last changed through
 * (docs/integrations/spec.md#what-an-item-was-made-through); no row for an item made directly.
 */
export const madeThrough = sqliteTable(
  "made_through",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    moduleKey: text("module_key").notNull(),
    /** No foreign key, as the platform sits below the modules; each forgets an item it deletes. */
    itemId: text("item_id").notNull(),
    /** No foreign keys, as the platform sits below accounts, which keeps ended connections. */
    addedThrough: text("added_through"),
    changedThrough: text("changed_through"),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.moduleKey, table.itemId] })],
);

/**
 * What connections asked for with an `Idempotency-Key`, so a repeat within a day does nothing
 * (docs/integrations/home-assistant.md#creating-a-task).
 */
export const handledRequests = sqliteTable(
  "handled_requests",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** No foreign key, as the platform sits below accounts. */
    connectionId: text("connection_id").notNull(),
    /** The route's `operationId`: the same key on another route is another request. */
    operationId: text("operation_id").notNull(),
    key: text("key").notNull(),
    /** What a repeat is answered with, such as the made task's id; null for an answer without a body. */
    result: text("result"),
    /** Milliseconds since the epoch, read as a `Date`. */
    handledAt: integer("handled_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.familyId, table.connectionId, table.operationId, table.key],
    }),
    index("handled_requests_family_handled_idx").on(table.familyId, table.handledAt),
  ],
);

/**
 * The stored files' details, one row per file in `<data>/files/<id>`, which the storage port writes
 * once and never changes (docs/architecture/decisions/0017-write-once-storage-port.md).
 */
export const files = sqliteTable(
  "files",
  {
    /** A random UUID, also the file's name in `<data>/files/`. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The name the member gave it, such as `receipt.pdf`. */
    name: text("name").notNull(),
    mediaType: text("media_type").notNull(),
    /** Bytes, as read from the file on disk. */
    size: integer("size").notNull(),
    /** The member who stored it; no foreign key, as the platform sits below accounts. */
    ownerMemberId: text("owner_member_id").notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("files_family_id_idx").on(table.familyId)],
);

/**
 * Files whose row is deleted but which are still on disk: the storage port unlinks them later,
 * never while a snapshot holds it (0017). No foreign key to `files`, as that row is gone.
 */
export const fileDeletions = sqliteTable("file_deletions", {
  fileId: text("file_id").primaryKey(),
  familyId: text("family_id")
    .notNull()
    .references(() => families.id),
  /** Milliseconds since the epoch, read as a `Date`. */
  requestedAt: integer("requested_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * The family's file settings (docs/chat/decisions/0003-file-size-and-free-space-reserve.md). No row
 * means the defaults, which `FileSettings` holds.
 */
export const fileSettings = sqliteTable("file_settings", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
  /** The largest file a member may upload, in bytes. */
  sizeLimitBytes: integer("size_limit_bytes").notNull(),
  /** The free space uploads must leave on the data volume, in bytes. */
  freeSpaceReserveBytes: integer("free_space_reserve_bytes").notNull(),
  /** Milliseconds since the epoch, read as a `Date`. */
  changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  /** The admin who changed them last; no foreign key, as the platform sits below accounts. */
  changedByMemberId: text("changed_by_member_id").notNull(),
});

/**
 * The mail server the family's email goes through (docs/installation/decisions/0024-smtp-settings.md);
 * no row means email is off.
 */
export const emailSettings = sqliteTable(
  "email_settings",
  {
    familyId: text("family_id")
      .primaryKey()
      .references(() => families.id),
    host: text("host").notNull(),
    port: integer("port").notNull(),
    security: text("security", { enum: mailServerSecurities }).notNull(),
    /** Null to send without signing in. */
    username: text("username"),
    /** Sealed by `SealedBox` under `smtp-password`, bound to the family's id; null for none. */
    sealedPassword: blob("sealed_password", { mode: "buffer" }),
    senderAddress: text("sender_address").notNull(),
    senderName: text("sender_name"),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
    /** The admin who changed them last; no foreign key, as the platform sits below accounts. */
    changedByMemberId: text("changed_by_member_id").notNull(),
  },
  (table) => [
    check("email_settings_security_check", sql`${table.security} IN ('tls', 'starttls', 'none')`),
  ],
);

/**
 * The family's AI provider (docs/integrations/ai-provider.md); no row means none is connected. No
 * sentence, answer or suggestion is ever stored.
 */
export const aiProvider = sqliteTable(
  "ai_provider",
  {
    familyId: text("family_id")
      .primaryKey()
      .references(() => families.id),
    /** New at each change of the connection, so a call begun before it changes no newer state. */
    connectionVersion: text("connection_version").notNull(),
    kind: text("kind", { enum: aiProviderKinds }).notNull(),
    /** Null for Claude, whose address is fixed. */
    address: text("address"),
    homeNetwork: integer("home_network", { mode: "boolean" }).notNull(),
    /** Sealed by `SealedBox` under `ai-provider-key`, bound to the family's id; null for none. */
    sealedKey: blob("sealed_key", { mode: "buffer" }),
    model: text("model").notNull(),
    /** The form of request a passed test found, one of `RequestForm`; null until one passed. */
    requestForm: text("request_form").$type<RequestForm>(),
    on: integer("is_on", { mode: "boolean" }).notNull(),
    calendar: integer("calendar", { mode: "boolean" }).notNull(),
    shoppingList: integer("shopping_list", { mode: "boolean" }).notNull(),
    tasks: integer("tasks", { mode: "boolean" }).notNull(),
    childrenMayUse: integer("children_may_use", { mode: "boolean" }).notNull(),
    /** Why calls fail until an admin does something, and since when; null while they don't. */
    needsAdminReason: text("needs_admin_reason").$type<AiProviderAdminReason>(),
    needsAdminSince: integer("needs_admin_since", { mode: "timestamp_ms" }),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
    /** The admin who changed them last; no foreign key, as the platform sits below accounts. */
    changedByMemberId: text("changed_by_member_id").notNull(),
  },
  (table) => [
    check("ai_provider_kind_check", sql`${table.kind} IN ('openai-compatible', 'claude')`),
    check(
      "ai_provider_on_only_tested_check",
      sql`${table.on} = 0 OR ${table.requestForm} IS NOT NULL`,
    ),
  ],
);

/**
 * The security audit log (docs/accounts-and-access/decisions/0015-audit-log.md): security events
 * only, never a secret. Entries are never changed, only deleted once past the retention.
 */
export const auditLog = sqliteTable(
  "audit_log",
  {
    /** A random UUID; it orders entries of the same millisecond. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** Milliseconds since the epoch, read as a `Date`. */
    at: integer("at", { mode: "timestamp_ms" }).notNull(),
    /** One of the contracts' `auditEventTypes`. */
    type: text("type").notNull(),
    /** `member`, `server-command` or `anonymous`. */
    actorKind: text("actor_kind").notNull(),
    /** No foreign key, as the platform sits below accounts and entries outlive members. */
    actorMemberId: text("actor_member_id"),
    targetMemberId: text("target_member_id"),
    /** `succeeded`, `failed` or `refused`. */
    outcome: text("outcome").notNull(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    /** The event type's details, as JSON its contracts schema parses. */
    details: text("details").notNull(),
  },
  (table) => [
    index("audit_log_family_id_at_idx").on(table.familyId, table.at),
    index("audit_log_family_id_target_member_id_at_idx").on(
      table.familyId,
      table.targetMemberId,
      table.at,
    ),
  ],
);

/**
 * The family's security settings: the audit log's retention and the per-address sign-in limits
 * (docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md). No row means the defaults,
 * which `SecuritySettings` holds.
 */
export const securitySettings = sqliteTable("security_settings", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
  auditRetentionDays: integer("audit_retention_days").notNull(),
  signInFailuresPerMinute: integer("sign_in_failures_per_minute").notNull(),
  signInFailuresPerHour: integer("sign_in_failures_per_hour").notNull(),
  // Session lifetimes in minutes (docs/accounts-and-access/decisions/0008-session-lifetimes.md);
  // a row saved before they existed takes the defaults.
  ownIdleMinutes: integer("own_idle_minutes").notNull().default(43_200),
  ownMaxMinutes: integer("own_max_minutes").notNull().default(259_200),
  sharedIdleMinutes: integer("shared_idle_minutes").notNull().default(60),
  sharedMaxMinutes: integer("shared_max_minutes").notNull().default(720),
  /** Milliseconds since the epoch, read as a `Date`. */
  changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  /** The admin who changed them last; no foreign key, as the platform sits below accounts. */
  changedByMemberId: text("changed_by_member_id").notNull(),
});

/**
 * Members' tus uploads, each appending to one incoming file of the storage port. How many bytes an
 * upload holds is the incoming file's size alone, never stored here, so a dropped connection can't
 * put the two out of step.
 */
export const uploads = sqliteTable(
  "uploads",
  {
    /** A random UUID, the last part of the upload's URL. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The member uploading; no foreign key, as the platform sits below accounts. */
    memberId: text("member_id").notNull(),
    /** The storage port's incoming file the bytes go to. */
    incomingId: text("incoming_id").notNull().unique(),
    /** How many bytes the whole upload has, as the client declared. */
    uploadLength: integer("upload_length").notNull(),
    fileName: text("file_name").notNull(),
    mediaType: text("media_type").notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When an unfinished upload is forgotten; milliseconds since the epoch. */
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    /** The stored file, once the upload is finished. */
    fileId: text("file_id"),
    /** Milliseconds since the epoch, read as a `Date`; set with `fileId`. */
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("uploads_family_id_member_id_idx").on(table.familyId, table.memberId),
    index("uploads_expires_at_idx").on(table.expiresAt),
  ],
);

/**
 * Members' in-app notifications (docs/notifications/decisions/0004-delivery-as-built.md): stored as
 * translation keys and their params, never rendered text, so each reader sees one in their own
 * language. Deleted once older than the retention, read or not.
 */
export const notifications = sqliteTable(
  "notifications",
  {
    /** A random UUID, shared by every channel the notification went through. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The recipient; no foreign key, as the platform sits below accounts. */
    memberId: text("member_id").notNull(),
    /** The full type: `<moduleKey>.<name>`, or a platform type's name with no prefix. */
    type: text("type").notNull(),
    /** The module it belongs to; null for a platform type. */
    moduleKey: text("module_key"),
    /** The module's item it is about, which a withdrawal finds it by. */
    itemId: text("item_id"),
    /** The translation namespace its keys are in. */
    namespace: text("namespace").notNull(),
    titleKey: text("title_key").notNull(),
    bodyKey: text("body_key"),
    /** The keys' params, as a JSON object. */
    params: text("params").notNull().default("{}"),
    /** The app's path it opens, starting with `/`. */
    link: text("link"),
    /** Milliseconds since the epoch, read as a `Date`. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** Milliseconds since the epoch, read as a `Date`; null while unread. */
    readAt: integer("read_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("notifications_family_id_member_id_created_at_idx").on(
      table.familyId,
      table.memberId,
      table.createdAt,
    ),
    index("notifications_unread_idx")
      .on(table.familyId, table.memberId)
      .where(sql`${table.readAt} IS NULL`),
    index("notifications_family_id_module_key_item_id_idx").on(
      table.familyId,
      table.moduleKey,
      table.itemId,
    ),
  ],
);

/**
 * Members' reminders waiting for their moment (docs/notifications/decisions/0006-reminders-as-built.md):
 * a module replaces an item's rows in the transaction of its change, and the reminder timer deletes
 * each row as it fires. A repeating item has only its next occurrence's rows.
 */
export const reminders = sqliteTable(
  "reminders",
  {
    /** A random UUID. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The module whose item it is; no foreign key, as modules come and go in code. */
    moduleKey: text("module_key").notNull(),
    /** The module's item; no foreign key, as the platform never reads a module's tables. */
    itemId: text("item_id").notNull(),
    /** The member to remind; no foreign key, as the platform sits below accounts. */
    memberId: text("member_id").notNull(),
    /** The full notification type, `<moduleKey>.<name>`. */
    type: text("type").notNull(),
    /** When it is due: milliseconds since the epoch, UTC, read as a `Date`. */
    moment: integer("moment", { mode: "timestamp_ms" }).notNull(),
    /** The notification's params, as a JSON object; null for none. */
    params: text("params"),
    /** The app's path the notification opens, starting with `/`. */
    link: text("link"),
    /** Milliseconds since the epoch, read as a `Date`. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("reminders_family_id_moment_idx").on(table.familyId, table.moment),
    index("reminders_family_id_module_key_item_id_member_id_idx").on(
      table.familyId,
      table.moduleKey,
      table.itemId,
      table.memberId,
    ),
  ],
);

/**
 * Which free-space lines have fired (docs/installation/decisions/0017-free-space-alert.md), so a
 * restart doesn't alert again; a line's moment clears once free space recovers past it.
 */
export const freeSpaceAlerts = sqliteTable("free_space_alerts", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
  /** When free space fell under twice the reserve, in milliseconds since the epoch; null while armed. */
  twiceReserveFiredAt: integer("twice_reserve_fired_at", { mode: "timestamp_ms" }),
  /** When free space fell under the reserve, in milliseconds since the epoch; null while armed. */
  reserveFiredAt: integer("reserve_fired_at", { mode: "timestamp_ms" }),
});

/**
 * Devices' push subscriptions, a browser's (docs/notifications/decisions/0005-web-push.md) or the
 * mobile app's (0008-mobile-app-push.md): one per session, so a device has at most one, and it ends
 * with its session.
 */
export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    /** A random UUID. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** The subscribed member; no foreign key, as the platform sits below accounts. */
    memberId: text("member_id").notNull(),
    /** The session it was made in; no foreign key, as sessions are accounts'. */
    sessionId: text("session_id").notNull().unique(),
    /**
     * Made by a browser or the mobile app, from the session; it decides which endpoints are
     * accepted. Subscriptions before it are a browser's.
     */
    kind: text("kind", { enum: ["browser", "mobile-app"] })
      .notNull()
      .default("browser"),
    /** The push service's address, which identifies the browser's subscription. */
    endpoint: text("endpoint").notNull().unique(),
    /** The browser's P-256 public key, 65 bytes uncompressed. */
    p256dh: blob("p256dh", { mode: "buffer" }).notNull(),
    /** The browser's authentication secret, 16 bytes. */
    auth: blob("auth", { mode: "buffer" }).notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** When the push service last took a notification for it; null before the first. */
    lastSentAt: integer("last_sent_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("push_subscriptions_family_id_member_id_idx").on(table.familyId, table.memberId),
    check("push_subscriptions_kind_check", sql`${table.kind} IN ('browser', 'mobile-app')`),
  ],
);

/**
 * A member's notification settings for one type, where they differ from the default of in-app and
 * push both on (docs/notifications/decisions/0007-settings-as-built.md): setting both on again
 * deletes the row. A row for a type that no longer reaches the member, such as one of a switched-off
 * module, is kept and applies again once it does.
 */
export const notificationTypeSettings = sqliteTable(
  "notification_type_settings",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** No foreign key, as the platform sits below accounts. */
    memberId: text("member_id").notNull(),
    /** The full type: `<moduleKey>.<name>`, or a platform type's name. */
    type: text("type").notNull(),
    inApp: integer("in_app", { mode: "boolean" }).notNull(),
    push: integer("push", { mode: "boolean" }).notNull(),
    /** Off by default (docs/notifications/decisions/0009-email-channel.md). */
    email: integer("email", { mode: "boolean" }).notNull().default(false),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.familyId, table.memberId, table.type] })],
);

/**
 * A member's quiet hours, during which nothing is pushed to them
 * (docs/notifications/decisions/0007-settings-as-built.md), in minutes after midnight in their own
 * time zone; a range whose end is before its start crosses midnight. No row means off.
 */
export const notificationQuietHours = sqliteTable(
  "notification_quiet_hours",
  {
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    /** No foreign key, as the platform sits below accounts. */
    memberId: text("member_id").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull(),
    startMinute: integer("start_minute").notNull(),
    endMinute: integer("end_minute").notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.familyId, table.memberId] }),
    check(
      "notification_quiet_hours_minutes_check",
      sql`${table.startMinute} BETWEEN 0 AND 1439 AND ${table.endMinute} BETWEEN 0 AND 1439 AND ${table.startMinute} <> ${table.endMinute}`,
    ),
  ],
);

/**
 * The folder off the server that the daily backup copies an archive to
 * (docs/installation/updates-and-backups.md#backups), set by the `backup-target` command. One row
 * for the instance; no row means not set.
 */
export const backupTarget = sqliteTable(
  "backup_target",
  {
    /** Always 1: the instance has one target. */
    id: integer("id").primaryKey(),
    /** An absolute path. */
    folder: text("folder").notNull(),
    /** The folder's `st_dev` when it was set, so a later unmounted disk reads as not mounted. */
    device: integer("device").notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [check("backup_target_single_row_check", sql`${table.id} = 1`)],
);

/**
 * How many backups of each kind are kept (docs/installation/decisions/0028-backup-retention.md).
 * One row for the instance; no row means the defaults, which `BackupRetentionStore` holds.
 */
export const backupRetention = sqliteTable(
  "backup_retention",
  {
    /** Always 1: the instance has one setting. */
    id: integer("id").primaryKey(),
    /** Daily and manual snapshots, in one shared pool. */
    dailyAndManual: integer("daily_and_manual").notNull(),
    preUpdate: integer("pre_update").notNull(),
    preRestore: integer("pre_restore").notNull(),
    archives: integer("archives").notNull(),
    /** Milliseconds since the epoch, read as a `Date`. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
    /** The admin who changed them last; no foreign key, as the platform sits below accounts. */
    changedByMemberId: text("changed_by_member_id").notNull(),
  },
  (table) => [
    check("backup_retention_single_row_check", sql`${table.id} = 1`),
    // A count of 0 would delete every backup of its kind.
    check(
      "backup_retention_counts_check",
      sql`${table.dailyAndManual} >= 1 AND ${table.preUpdate} >= 1 AND ${table.preRestore} >= 1 AND ${table.archives} >= 1`,
    ),
  ],
);

/**
 * The backups' last results, which the daily alerts and Settings › Backups read
 * (docs/installation/decisions/0016-backup-alerts.md). One row for the instance; no row means no
 * backup ran yet.
 */
export const backupStatus = sqliteTable(
  "backup_status",
  {
    /** Always 1: the instance has one status. */
    id: integer("id").primaryKey(),
    /** Milliseconds since the epoch, read as a `Date`. */
    lastSnapshotAt: integer("last_snapshot_at", { mode: "timestamp_ms" }),
    lastSnapshotKind: text("last_snapshot_kind", { enum: SNAPSHOT_KINDS }),
    lastSnapshotOutcome: text("last_snapshot_outcome", { enum: ["ok", "failed"] }),
    /** Why the last snapshot failed, for the admin; null when it succeeded. */
    lastSnapshotReason: text("last_snapshot_reason"),
    /** The last snapshot's size: the database copy and the files it links. */
    lastSnapshotBytes: integer("last_snapshot_bytes"),
    /** Milliseconds since the epoch, read as a `Date`. */
    lastArchiveAt: integer("last_archive_at", { mode: "timestamp_ms" }),
    lastArchiveOutcome: text("last_archive_outcome", { enum: ["ok", "failed", "skipped"] }),
    /** A `backup-failed` context, or another reason, when the last archive failed or was skipped. */
    lastArchiveReason: text("last_archive_reason"),
    /** The last day the daily backup ran, `YYYY-MM-DD` in the family's time zone. */
    lastDailyDay: text("last_daily_day"),
    /**
     * Why the last daily backup failed, as the `backup-failed` alert's context names it, for
     * Settings › Backups; null when it succeeded. A failing day makes the next success send
     * `backups-work-again`.
     */
    dailyFailure: text("daily_failure", { enum: BACKUP_FAILED_CONTEXTS }),
    /** The last day `backup-failed` was sent for, so a day alerts once. */
    alertedDay: text("alerted_day"),
  },
  (table) => [check("backup_status_single_row_check", sql`${table.id} = 1`)],
);

/**
 * The lock a backup runs under, across the server and the `backup` command
 * (docs/architecture/decisions/0017-write-once-storage-port.md): one run at a time, and while its
 * phase is `snapshot`, the storage port unlinks nothing. A lock past `held_until` is a dead run's.
 */
export const backupLock = sqliteTable(
  "backup_lock",
  {
    /** Always 1: one backup at a time. */
    id: integer("id").primaryKey(),
    /** Who holds it, such as `server:1234` or `command:5678`, for the log. */
    holder: text("holder").notNull(),
    phase: text("phase", { enum: ["snapshot", "copy"] }).notNull(),
    /** Milliseconds since the epoch, read as a `Date`; the holder renews it while it runs. */
    heldUntil: integer("held_until", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("backup_lock_single_row_check", sql`${table.id} = 1`),
    check("backup_lock_phase_check", sql`${table.phase} IN ('snapshot', 'copy')`),
  ],
);

/**
 * Each update from Settings (docs/installation/updates-and-backups.md#the-helper-service): what the
 * app last knew of it, and whether its result is audited. A row is written before the helper's
 * pre-update snapshot, so a rollback that restores the database still has it to audit the result.
 */
export const updateRuns = sqliteTable(
  "update_runs",
  {
    /** A random UUID, the request file's `requestId`. */
    requestId: text("request_id").primaryKey(),
    /** The admin who asked; no foreign key, as the platform sits below accounts. */
    requestedByMemberId: text("requested_by_member_id").notNull(),
    fromVersion: text("from_version").notNull(),
    toVersion: text("to_version").notNull(),
    state: text("state").$type<UpdateState>().notNull(),
    step: text("step").$type<UpdateStep>().notNull(),
    reason: text("reason").$type<UpdateReason>(),
    /** Milliseconds since the epoch, read as a `Date`. */
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    /** When the app last changed the row; a run that stays quiet for long is interrupted. */
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    /** When `update.finished` was recorded; null until then, so it is recorded once. */
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("update_runs_started_at_idx").on(table.startedAt)],
);

/**
 * The release check's last answer (docs/installation/decisions/0020-release-check.md): the latest
 * release GitHub named, kept through failed checks, and when the last check failed and why.
 */
export const releaseChecks = sqliteTable("release_checks", {
  familyId: text("family_id")
    .primaryKey()
    .references(() => families.id),
  /** The latest release's `X.Y.Z`; null while GitHub has no release. */
  latestVersion: text("latest_version"),
  /**
   * The tag it is published under, which its files are downloaded by: `web-X.Y.Z_mobile-X.Y.Z`,
   * or `vX.Y.Z` for an older release. Null for a check kept before the tag was, whose release is
   * tagged `v<latestVersion>`.
   */
  latestTag: text("latest_tag"),
  /** Its page on GitHub, under `https://github.com/<repository>/releases/`. */
  latestUrl: text("latest_url"),
  /** Its notes as plain text, cut to `RELEASE_NOTES_MAX_LENGTH`. */
  latestNotes: text("latest_notes"),
  latestPublishedAt: integer("latest_published_at", { mode: "timestamp_ms" }),
  /** When the last good answer came; null before the first. */
  checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
  /** When the last check failed, if it failed after the last good answer; else null. */
  failedAt: integer("failed_at", { mode: "timestamp_ms" }),
  failure: text("failure").$type<ReleaseCheckFailure>(),
  /**
   * Settings › Updates' "Include beta versions": whether the check counts GitHub's pre-releases.
   * Off, a pre-release kept from a check made while it was on is not offered.
   */
  includeBetas: integer("include_betas", { mode: "boolean" }).notNull().default(false),
});
