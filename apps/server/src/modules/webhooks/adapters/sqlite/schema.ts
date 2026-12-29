import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { families } from "../../../../platform/database/schema.ts";
import type { EventChoice } from "../../domain/webhook.ts";
import type { TryFailure } from "../../ports/outbox.ts";

/**
 * Accounts' `members` table by its name and key alone, for the foreign keys below, as in documents'
 * schema. Not exported, so drizzle-kit never takes it for a table of this schema.
 */
const membersTable = sqliteTable("members", { id: text("id").primaryKey() });

// Times are milliseconds since the epoch, read as a `Date`. Every index but the unique ones starts
// with `family_id` (docs/architecture/decisions/0010-family-key.md).

export const webhooks = sqliteTable(
  "webhooks",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    name: text("name").notNull(),
    address: text("address").notNull(),
    inHomeNetwork: integer("in_home_network", { mode: "boolean" }).notNull(),
    /** The domain's choices, which it checks, so adding one needs no table rebuild. */
    events: text("events", { mode: "json" }).$type<readonly EventChoice[]>().notNull(),
    /** The signing secrets, sealed (docs/integrations/webhooks.md#making-one). */
    secret: blob("secret", { mode: "buffer" }).notNull(),
    /** The secret replaced last, set with until when it still signs. */
    previousSecret: blob("previous_secret", { mode: "buffer" }),
    previousSecretUntil: integer("previous_secret_until", { mode: "timestamp_ms" }),
    /** Keeps a removed member's id, as the webhook stays. */
    madeBy: text("made_by")
      .notNull()
      .references(() => membersTable.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    failingSince: integer("failing_since", { mode: "timestamp_ms" }),
    /** Null while it is on. */
    switchedOffBecause: text("switched_off_because", { enum: ["admin", "gone", "failing"] }),
    /** Set by the upgrade that ended home or away for a webhook told of it, until an admin acts. */
    setUpAgain: integer("set_up_again", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    index("webhooks_family_idx").on(table.familyId, table.createdAt),
    check(
      "webhooks_previous_secret_check",
      sql`(${table.previousSecret} IS NULL) = (${table.previousSecretUntil} IS NULL)`,
    ),
  ],
);

/** The events kept for webhooks, each once, written in the transaction of the change it tells of. */
export const webhookOutbox = sqliteTable(
  "webhook_outbox",
  {
    /** The request's `webhook-id`. */
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    eventType: text("event_type").notNull(),
    moduleKey: text("module_key").notNull(),
    /** The request's body, ids only. */
    body: text("body").notNull(),
    /** The member an event for connections tells of; empty for any other event. */
    about: text("about", { mode: "json" }).$type<readonly string[]>().notNull(),
    /** The place an event for connections tells of; null for any other event. */
    aboutPlaceId: text("about_place_id"),
    happenedAt: integer("happened_at", { mode: "timestamp_ms" }).notNull(),
    giveUpAt: integer("give_up_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("webhook_outbox_family_happened_idx").on(table.familyId, table.happenedAt)],
);

/** One row for each webhook an event goes to; deleted a week after it is delivered or given up. */
export const webhookDeliveries = sqliteTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    familyId: text("family_id")
      .notNull()
      .references(() => families.id),
    outboxId: text("outbox_id")
      .notNull()
      .references(() => webhookOutbox.id, { onDelete: "cascade" }),
    webhookId: text("webhook_id")
      .notNull()
      .references(() => webhooks.id, { onDelete: "cascade" }),
    state: text("state", { enum: ["waiting", "delivered", "given-up"] }).notNull(),
    tries: integer("tries").notNull(),
    /** What the last try was answered; null when nothing answered it. */
    status: integer("status"),
    failure: text("failure").$type<TryFailure>(),
    lastTriedAt: integer("last_tried_at", { mode: "timestamp_ms" }),
    /** Set only while it waits. */
    nextTryAt: integer("next_try_at", { mode: "timestamp_ms" }),
    /** When it was delivered or given up. */
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    /** When the event happened. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("webhook_deliveries_outbox_webhook_idx").on(table.outboxId, table.webhookId),
    index("webhook_deliveries_family_webhook_created_idx").on(
      table.familyId,
      table.webhookId,
      table.createdAt,
    ),
    index("webhook_deliveries_family_waiting_idx")
      .on(table.familyId, table.webhookId, table.nextTryAt)
      .where(sql`${table.state} = 'waiting'`),
    index("webhook_deliveries_family_finished_idx").on(table.familyId, table.finishedAt),
    check(
      "webhook_deliveries_state_check",
      sql`(${table.state} = 'waiting' AND ${table.nextTryAt} IS NOT NULL AND ${table.finishedAt} IS NULL)
        OR (${table.state} IN ('delivered', 'given-up') AND ${table.nextTryAt} IS NULL AND ${table.finishedAt} IS NOT NULL)`,
    ),
  ],
);
