PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_push_subscriptions` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`session_id` text NOT NULL,
	`kind` text DEFAULT 'browser' NOT NULL,
	`endpoint` text NOT NULL,
	`p256dh` blob NOT NULL,
	`auth` blob NOT NULL,
	`created_at` integer NOT NULL,
	`last_sent_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "push_subscriptions_kind_check" CHECK("__new_push_subscriptions"."kind" IN ('browser', 'mobile-app'))
);
--> statement-breakpoint
INSERT INTO `__new_push_subscriptions`("id", "family_id", "member_id", "session_id", "kind", "endpoint", "p256dh", "auth", "created_at", "last_sent_at") SELECT "id", "family_id", "member_id", "session_id", 'browser', "endpoint", "p256dh", "auth", "created_at", "last_sent_at" FROM `push_subscriptions`;--> statement-breakpoint
DROP TABLE `push_subscriptions`;--> statement-breakpoint
ALTER TABLE `__new_push_subscriptions` RENAME TO `push_subscriptions`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_session_id_unique` ON `push_subscriptions` (`session_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `push_subscriptions_endpoint_unique` ON `push_subscriptions` (`endpoint`);--> statement-breakpoint
CREATE INDEX `push_subscriptions_family_id_member_id_idx` ON `push_subscriptions` (`family_id`,`member_id`);