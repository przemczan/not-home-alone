CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`at` integer NOT NULL,
	`type` text NOT NULL,
	`actor_kind` text NOT NULL,
	`actor_member_id` text,
	`target_member_id` text,
	`outcome` text NOT NULL,
	`ip` text,
	`user_agent` text,
	`details` text NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_log_family_id_at_idx` ON `audit_log` (`family_id`,`at`);--> statement-breakpoint
CREATE INDEX `audit_log_family_id_target_member_id_at_idx` ON `audit_log` (`family_id`,`target_member_id`,`at`);--> statement-breakpoint
CREATE TABLE `security_settings` (
	`family_id` text PRIMARY KEY NOT NULL,
	`audit_retention_days` integer NOT NULL,
	`sign_in_failures_per_minute` integer NOT NULL,
	`sign_in_failures_per_hour` integer NOT NULL,
	`changed_at` integer NOT NULL,
	`changed_by_member_id` text NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
