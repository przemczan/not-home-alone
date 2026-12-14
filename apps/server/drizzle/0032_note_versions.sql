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
CREATE INDEX `note_versions_family_note_idx` ON `note_versions` (`family_id`,`note_id`,`number`);