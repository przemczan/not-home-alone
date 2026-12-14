CREATE TABLE `note_filings` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`note_id` text NOT NULL,
	`folder_id` text,
	`pinned_at` integer,
	`archived_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`folder_id`) REFERENCES `note_folders`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "note_filings_archived_unpinned_check" CHECK("note_filings"."archived_at" IS NULL OR "note_filings"."pinned_at" IS NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `note_filings_family_member_note_idx` ON `note_filings` (`family_id`,`member_id`,`note_id`);--> statement-breakpoint
CREATE INDEX `note_filings_family_note_idx` ON `note_filings` (`family_id`,`note_id`);--> statement-breakpoint
CREATE TABLE `note_folders` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`name` text NOT NULL,
	`colour` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "note_folders_colour_check" CHECK("note_folders"."colour" IN ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink'))
);
--> statement-breakpoint
CREATE INDEX `note_folders_family_member_idx` ON `note_folders` (`family_id`,`member_id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`text` text NOT NULL,
	`shared` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	`colour` text,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notes_colour_check" CHECK("__new_notes"."colour" IS NULL OR "__new_notes"."colour" IN ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink'))
);
--> statement-breakpoint
INSERT INTO `__new_notes`("id", "family_id", "owner_id", "title", "text", "shared", "created_at", "updated_at", "updated_by", "colour") SELECT "id", "family_id", "owner_id", "title", "text", "shared", "created_at", "updated_at", "updated_by", NULL FROM `notes`;--> statement-breakpoint
DROP TABLE `notes`;--> statement-breakpoint
ALTER TABLE `__new_notes` RENAME TO `notes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `notes_family_updated_idx` ON `notes` (`family_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `notes_family_owner_idx` ON `notes` (`family_id`,`owner_id`);