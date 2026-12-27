CREATE TABLE `location_own_latest` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`recorded_at` integer NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`accuracy_m` real NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_own_place_presence` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`place_id` text NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `place_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`place_id`) REFERENCES `location_places`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_own_reminder_consents` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`since` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_reminder_phones` (
	`family_id` text NOT NULL,
	`session_id` text NOT NULL,
	`member_id` text NOT NULL,
	`can_send` integer NOT NULL,
	`told_to_send` integer NOT NULL,
	PRIMARY KEY(`family_id`, `session_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `location_reminder_phones_family_member_idx` ON `location_reminder_phones` (`family_id`,`member_id`);--> statement-breakpoint
CREATE TABLE `location_reminders` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`subject_member_id` text NOT NULL,
	`text` text NOT NULL,
	`when_it_comes` text NOT NULL,
	`place_id` text,
	`any_place_icon` text,
	`repeat` text NOT NULL,
	`link_module` text,
	`link_item_id` text,
	`status` text DEFAULT 'set' NOT NULL,
	`set_at` integer NOT NULL,
	`last_came_at` integer,
	`not_yet_told_place_id` text,
	`deleted_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "location_reminders_place_check" CHECK(("location_reminders"."place_id" IS NULL) <> ("location_reminders"."any_place_icon" IS NULL)),
	CONSTRAINT "location_reminders_link_check" CHECK(("location_reminders"."link_module" IS NULL) = ("location_reminders"."link_item_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `location_reminders_family_member_idx` ON `location_reminders` (`family_id`,`member_id`);--> statement-breakpoint
CREATE INDEX `location_reminders_family_subject_idx` ON `location_reminders` (`family_id`,`subject_member_id`);