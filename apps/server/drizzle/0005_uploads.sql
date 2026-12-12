CREATE TABLE `file_settings` (
	`family_id` text PRIMARY KEY NOT NULL,
	`size_limit_bytes` integer NOT NULL,
	`free_space_reserve_bytes` integer NOT NULL,
	`changed_at` integer NOT NULL,
	`changed_by_member_id` text NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `uploads` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`incoming_id` text NOT NULL,
	`upload_length` integer NOT NULL,
	`file_name` text NOT NULL,
	`media_type` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`file_id` text,
	`completed_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uploads_incoming_id_unique` ON `uploads` (`incoming_id`);--> statement-breakpoint
CREATE INDEX `uploads_family_id_member_id_idx` ON `uploads` (`family_id`,`member_id`);--> statement-breakpoint
CREATE INDEX `uploads_expires_at_idx` ON `uploads` (`expires_at`);