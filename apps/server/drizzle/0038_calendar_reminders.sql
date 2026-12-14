CREATE TABLE `calendar_event_member_reminders` (
	`family_id` text NOT NULL,
	`event_id` text NOT NULL,
	`member_id` text NOT NULL,
	`choices` text NOT NULL,
	`changed_at` integer NOT NULL,
	PRIMARY KEY(`event_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`event_id`) REFERENCES `calendar_events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `calendar_event_member_reminders_member_idx` ON `calendar_event_member_reminders` (`family_id`,`member_id`);--> statement-breakpoint
CREATE TABLE `calendar_reminder_settings` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`timed_minutes_before` integer,
	`all_day_days_before` integer,
	`all_day_minute` integer NOT NULL,
	`birthday_days_before` integer,
	`birthday_minute` integer NOT NULL,
	`changed_at` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "calendar_reminder_settings_timed_check" CHECK("calendar_reminder_settings"."timed_minutes_before" IS NULL OR "calendar_reminder_settings"."timed_minutes_before" IN (0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080)),
	CONSTRAINT "calendar_reminder_settings_all_day_check" CHECK("calendar_reminder_settings"."all_day_days_before" IS NULL OR "calendar_reminder_settings"."all_day_days_before" IN (0, 1, 2, 7)),
	CONSTRAINT "calendar_reminder_settings_birthday_check" CHECK("calendar_reminder_settings"."birthday_days_before" IS NULL OR "calendar_reminder_settings"."birthday_days_before" IN (0, 1, 2, 7)),
	CONSTRAINT "calendar_reminder_settings_minutes_check" CHECK("calendar_reminder_settings"."all_day_minute" BETWEEN 0 AND 1439 AND "calendar_reminder_settings"."birthday_minute" BETWEEN 0 AND 1439)
);
