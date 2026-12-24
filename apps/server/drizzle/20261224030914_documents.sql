CREATE TABLE `document_files` (
	`file_id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`period_id` text NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`media_type` text NOT NULL,
	`size` integer NOT NULL,
	`added_by` text NOT NULL,
	`thumbnail_file_id` text,
	`display_file_id` text,
	`width` integer,
	`height` integer,
	FOREIGN KEY (`file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`period_id`) REFERENCES `document_periods`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`added_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`thumbnail_file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`display_file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "document_files_position_check" CHECK("document_files"."position" BETWEEN 0 AND 9)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `document_files_period_position_idx` ON `document_files` (`period_id`,`position`);--> statement-breakpoint
CREATE INDEX `document_files_family_period_idx` ON `document_files` (`family_id`,`period_id`);--> statement-breakpoint
CREATE INDEX `document_files_family_thumbnail_idx` ON `document_files` (`family_id`,`thumbnail_file_id`);--> statement-breakpoint
CREATE INDEX `document_files_family_display_idx` ON `document_files` (`family_id`,`display_file_id`);--> statement-breakpoint
CREATE TABLE `document_periods` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`document_id` text NOT NULL,
	`number` integer NOT NULL,
	`expires_on` text,
	`renewed_by` text,
	`renewed_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`renewed_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "document_periods_renewed_check" CHECK(("document_periods"."renewed_by" IS NULL) = ("document_periods"."renewed_at" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `document_periods_document_number_idx` ON `document_periods` (`document_id`,`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `document_periods_current_idx` ON `document_periods` (`document_id`) WHERE "document_periods"."renewed_at" IS NULL;--> statement-breakpoint
CREATE INDEX `document_periods_family_document_idx` ON `document_periods` (`family_id`,`document_id`);--> statement-breakpoint
CREATE TABLE `document_viewers` (
	`family_id` text NOT NULL,
	`document_id` text NOT NULL,
	`member_id` text NOT NULL,
	PRIMARY KEY(`document_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `document_viewers_family_document_idx` ON `document_viewers` (`family_id`,`document_id`);--> statement-breakpoint
CREATE TABLE `documents` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`note` text NOT NULL,
	`sharing` text NOT NULL,
	`version` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "documents_sharing_check" CHECK("documents"."sharing" IN ('private', 'family', 'chosen'))
);
--> statement-breakpoint
CREATE INDEX `documents_family_idx` ON `documents` (`family_id`);