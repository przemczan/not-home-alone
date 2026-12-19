CREATE TABLE `location_latest` (
	`id` text NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`recorded_at` integer NOT NULL,
	`received_at` integer NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`accuracy_m` real NOT NULL,
	`mode` text NOT NULL,
	`battery_percent` integer,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_place_alerts` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`place_id` text NOT NULL,
	`subject_member_id` text NOT NULL,
	`on_arrive` integer DEFAULT false NOT NULL,
	`on_leave` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `place_id`, `subject_member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`place_id`) REFERENCES `location_places`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`subject_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_place_presence` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`place_id` text NOT NULL,
	`since` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `place_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`place_id`) REFERENCES `location_places`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_places` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`name` text NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`radius_m` integer DEFAULT 150 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_positions` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`recorded_at` integer NOT NULL,
	`received_at` integer NOT NULL,
	`latitude` real NOT NULL,
	`longitude` real NOT NULL,
	`accuracy_m` real NOT NULL,
	`mode` text NOT NULL,
	`battery_percent` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `location_positions_family_member_recorded_idx` ON `location_positions` (`family_id`,`member_id`,`recorded_at`);--> statement-breakpoint
CREATE TABLE `location_settings` (
	`family_id` text PRIMARY KEY NOT NULL,
	`history_days` integer DEFAULT 7 NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_sharing` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`paused_until` integer,
	`stopped` integer DEFAULT false NOT NULL,
	`decides_own_location` integer DEFAULT false NOT NULL,
	`notice_shown_at` integer,
	`check_in_recipient_ids` text DEFAULT '[]' NOT NULL,
	`phone_state` text,
	`phone_state_at` integer,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_sharing_choices` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `viewer_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`viewer_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `location_sharing_periods` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`viewer_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `location_sharing_periods_family_member_viewer_started_idx` ON `location_sharing_periods` (`family_id`,`member_id`,`viewer_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `location_sharing_periods_family_viewer_idx` ON `location_sharing_periods` (`family_id`,`viewer_id`);--> statement-breakpoint
CREATE TABLE `location_temporary_shares` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`viewer_ids` text NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `location_temporary_shares_family_member_idx` ON `location_temporary_shares` (`family_id`,`member_id`);