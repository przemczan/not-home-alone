CREATE TABLE `notification_quiet_hours` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`enabled` integer NOT NULL,
	`start_minute` integer NOT NULL,
	`end_minute` integer NOT NULL,
	`changed_at` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notification_quiet_hours_minutes_check" CHECK("notification_quiet_hours"."start_minute" BETWEEN 0 AND 1439 AND "notification_quiet_hours"."end_minute" BETWEEN 0 AND 1439 AND "notification_quiet_hours"."start_minute" <> "notification_quiet_hours"."end_minute")
);
--> statement-breakpoint
CREATE TABLE `notification_type_settings` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`type` text NOT NULL,
	`in_app` integer NOT NULL,
	`push` integer NOT NULL,
	`changed_at` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `type`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
ALTER TABLE `members` ADD `time_zone` text;