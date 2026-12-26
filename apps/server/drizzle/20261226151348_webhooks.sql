CREATE TABLE `webhook_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`outbox_id` text NOT NULL,
	`webhook_id` text NOT NULL,
	`state` text NOT NULL,
	`tries` integer NOT NULL,
	`status` integer,
	`failure` text,
	`last_tried_at` integer,
	`next_try_at` integer,
	`finished_at` integer,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`outbox_id`) REFERENCES `webhook_outbox`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`webhook_id`) REFERENCES `webhooks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "webhook_deliveries_state_check" CHECK(("webhook_deliveries"."state" = 'waiting' AND "webhook_deliveries"."next_try_at" IS NOT NULL AND "webhook_deliveries"."finished_at" IS NULL)
        OR ("webhook_deliveries"."state" IN ('delivered', 'given-up') AND "webhook_deliveries"."next_try_at" IS NULL AND "webhook_deliveries"."finished_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `webhook_deliveries_outbox_webhook_idx` ON `webhook_deliveries` (`outbox_id`,`webhook_id`);--> statement-breakpoint
CREATE INDEX `webhook_deliveries_family_webhook_created_idx` ON `webhook_deliveries` (`family_id`,`webhook_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `webhook_deliveries_family_waiting_idx` ON `webhook_deliveries` (`family_id`,`webhook_id`,`next_try_at`) WHERE "webhook_deliveries"."state" = 'waiting';--> statement-breakpoint
CREATE INDEX `webhook_deliveries_family_finished_idx` ON `webhook_deliveries` (`family_id`,`finished_at`);--> statement-breakpoint
CREATE TABLE `webhook_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`event_type` text NOT NULL,
	`module_key` text NOT NULL,
	`body` text NOT NULL,
	`about` text NOT NULL,
	`happened_at` integer NOT NULL,
	`give_up_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `webhook_outbox_family_happened_idx` ON `webhook_outbox` (`family_id`,`happened_at`);--> statement-breakpoint
CREATE TABLE `webhooks` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`name` text NOT NULL,
	`address` text NOT NULL,
	`in_home_network` integer NOT NULL,
	`events` text NOT NULL,
	`secret` blob NOT NULL,
	`previous_secret` blob,
	`previous_secret_until` integer,
	`made_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`failing_since` integer,
	`switched_off_because` text,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`made_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "webhooks_previous_secret_check" CHECK(("webhooks"."previous_secret" IS NULL) = ("webhooks"."previous_secret_until" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `webhooks_family_idx` ON `webhooks` (`family_id`,`created_at`);