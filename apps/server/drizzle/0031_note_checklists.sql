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
ALTER TABLE `notes` ADD `version` integer DEFAULT 1 NOT NULL;