CREATE TABLE `reminders` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`module_key` text NOT NULL,
	`item_id` text NOT NULL,
	`member_id` text NOT NULL,
	`type` text NOT NULL,
	`moment` integer NOT NULL,
	`params` text,
	`link` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `reminders_family_id_moment_idx` ON `reminders` (`family_id`,`moment`);--> statement-breakpoint
CREATE INDEX `reminders_family_id_module_key_item_id_member_id_idx` ON `reminders` (`family_id`,`module_key`,`item_id`,`member_id`);