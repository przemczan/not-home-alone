CREATE TABLE `task_reminder_settings` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`day_minute` integer NOT NULL,
	`minutes_before` integer NOT NULL,
	`changed_at` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "task_reminder_settings_day_minute_check" CHECK("task_reminder_settings"."day_minute" BETWEEN 0 AND 1439),
	CONSTRAINT "task_reminder_settings_minutes_before_check" CHECK("task_reminder_settings"."minutes_before" IN (0, 5, 10, 15, 30, 60, 120, 180, 1440))
);
