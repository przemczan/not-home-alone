CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`type` text NOT NULL,
	`module_key` text,
	`item_id` text,
	`namespace` text NOT NULL,
	`title_key` text NOT NULL,
	`body_key` text,
	`params` text DEFAULT '{}' NOT NULL,
	`link` text,
	`created_at` integer NOT NULL,
	`read_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `notifications_family_id_member_id_created_at_idx` ON `notifications` (`family_id`,`member_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_unread_idx` ON `notifications` (`family_id`,`member_id`) WHERE "notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE INDEX `notifications_family_id_module_key_item_id_idx` ON `notifications` (`family_id`,`module_key`,`item_id`);