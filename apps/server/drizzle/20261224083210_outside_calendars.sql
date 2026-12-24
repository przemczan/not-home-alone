CREATE TABLE `calendar_outside_calendars` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`private` integer NOT NULL,
	`name` text NOT NULL,
	`colour` text NOT NULL,
	`sealed_link` blob NOT NULL,
	`etag` text,
	`last_modified` text,
	`last_attempt_at` integer,
	`last_updated_at` integer,
	`last_expanded_at` integer,
	`expanded_time_zone` text,
	`last_error` text,
	`skipped_events` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `calendar_outside_calendars_family_idx` ON `calendar_outside_calendars` (`family_id`);--> statement-breakpoint
CREATE TABLE `calendar_outside_hidden` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`calendar_id` text NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `calendar_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`calendar_id`) REFERENCES `calendar_outside_calendars`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `calendar_outside_hidden_calendar_idx` ON `calendar_outside_hidden` (`family_id`,`calendar_id`);--> statement-breakpoint
CREATE TABLE `calendar_outside_occurrences` (
	`id` integer PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`calendar_id` text NOT NULL,
	`title` text NOT NULL,
	`place` text NOT NULL,
	`description` text NOT NULL,
	`all_day` integer NOT NULL,
	`start_date` text,
	`end_date` text,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`calendar_id`) REFERENCES `calendar_outside_calendars`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "calendar_outside_occurrences_dates_check" CHECK("calendar_outside_occurrences"."all_day" = ("calendar_outside_occurrences"."start_date" IS NOT NULL) AND "calendar_outside_occurrences"."all_day" = ("calendar_outside_occurrences"."end_date" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX `calendar_outside_occurrences_range_idx` ON `calendar_outside_occurrences` (`family_id`,`calendar_id`,`starts_at`);