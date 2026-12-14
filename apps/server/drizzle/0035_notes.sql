CREATE TABLE `note_checklist_items` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`note_id` text NOT NULL,
	`text` text NOT NULL,
	`indent` integer DEFAULT 0 NOT NULL,
	`position` integer NOT NULL,
	`ticked_by` text,
	`ticked_at` integer,
	`added_by` text NOT NULL,
	`added_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`ticked_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`added_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "note_checklist_items_ticked_check" CHECK(("note_checklist_items"."ticked_by" IS NULL) = ("note_checklist_items"."ticked_at" IS NULL)),
	CONSTRAINT "note_checklist_items_indent_check" CHECK("note_checklist_items"."indent" BETWEEN 0 AND 1)
);
--> statement-breakpoint
CREATE INDEX `note_checklist_items_family_note_idx` ON `note_checklist_items` (`family_id`,`note_id`,`position`);--> statement-breakpoint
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
CREATE TABLE `note_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`note_id` text NOT NULL,
	`number` integer NOT NULL,
	`title` text NOT NULL,
	`text` text NOT NULL,
	`checklist_items` text NOT NULL,
	`saved_by` text NOT NULL,
	`first_saved_at` integer NOT NULL,
	`saved_at` integer NOT NULL,
	`kind` text NOT NULL,
	`restored_from_number` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`note_id`) REFERENCES `notes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`saved_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "note_versions_kind_check" CHECK("note_versions"."kind" IN ('save', 'restore')),
	CONSTRAINT "note_versions_restored_from_check" CHECK(("note_versions"."kind" = 'restore') = ("note_versions"."restored_from_number" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX `note_versions_family_note_idx` ON `note_versions` (`family_id`,`note_id`,`number`);--> statement-breakpoint
CREATE TABLE `notes` (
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
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`updated_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notes_colour_check" CHECK("notes"."colour" IS NULL OR "notes"."colour" IN ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink'))
);
--> statement-breakpoint
CREATE INDEX `notes_family_updated_idx` ON `notes` (`family_id`,`updated_at`);--> statement-breakpoint
CREATE INDEX `notes_family_owner_idx` ON `notes` (`family_id`,`owner_id`);