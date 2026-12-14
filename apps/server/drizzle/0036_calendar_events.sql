CREATE TABLE `calendar_event_exclusions` (
	`event_id` text NOT NULL,
	`original_start` text NOT NULL,
	`family_id` text NOT NULL,
	PRIMARY KEY(`event_id`, `original_start`),
	FOREIGN KEY (`event_id`) REFERENCES `calendar_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `calendar_event_participants` (
	`event_id` text NOT NULL,
	`member_id` text NOT NULL,
	`family_id` text NOT NULL,
	PRIMARY KEY(`event_id`, `member_id`),
	FOREIGN KEY (`event_id`) REFERENCES `calendar_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `calendar_events` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`series_id` text,
	`original_start` text,
	`title` text NOT NULL,
	`description` text NOT NULL,
	`place` text NOT NULL,
	`category` text NOT NULL,
	`private` integer NOT NULL,
	`all_day` integer NOT NULL,
	`start_local` text NOT NULL,
	`end_local` text NOT NULL,
	`time_zone` text,
	`repeat` text,
	`starts_at_utc` integer NOT NULL,
	`ends_at_utc` integer NOT NULL,
	`repeat_ends_at_utc` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`series_id`) REFERENCES `calendar_events`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "calendar_events_changed_occurrence_check" CHECK(("calendar_events"."series_id" IS NULL) = ("calendar_events"."original_start" IS NULL) AND ("calendar_events"."series_id" IS NULL OR "calendar_events"."repeat" IS NULL)),
	CONSTRAINT "calendar_events_time_zone_check" CHECK(("calendar_events"."all_day" = 1) = ("calendar_events"."time_zone" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `calendar_events_family_starts_idx` ON `calendar_events` (`family_id`,`starts_at_utc`);--> statement-breakpoint
CREATE INDEX `calendar_events_family_series_idx` ON `calendar_events` (`family_id`,`series_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `calendar_events_series_original_start_idx` ON `calendar_events` (`series_id`,`original_start`);