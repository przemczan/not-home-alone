CREATE TABLE `shopping_list_pins` (
	`family_id` text NOT NULL,
	`list_id` text NOT NULL,
	`member_id` text NOT NULL,
	`pinned_at` integer NOT NULL,
	PRIMARY KEY(`list_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`list_id`) REFERENCES `shopping_lists`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `shopping_list_pins_family_member_idx` ON `shopping_list_pins` (`family_id`,`member_id`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_shopping_lists` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`name` text NOT NULL,
	`owner_id` text NOT NULL,
	`visibility` text DEFAULT 'shared' NOT NULL,
	`archived_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "shopping_lists_visibility_check" CHECK("__new_shopping_lists"."visibility" IN ('shared', 'private'))
);
--> statement-breakpoint
-- Hand-edited: the lists there are already were all shared and none archived.
INSERT INTO `__new_shopping_lists`("id", "family_id", "name", "owner_id", "visibility", "archived_at", "created_at", "updated_at") SELECT "id", "family_id", "name", "owner_id", 'shared', NULL, "created_at", "updated_at" FROM `shopping_lists`;--> statement-breakpoint
DROP TABLE `shopping_lists`;--> statement-breakpoint
ALTER TABLE `__new_shopping_lists` RENAME TO `shopping_lists`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `shopping_lists_family_idx` ON `shopping_lists` (`family_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `shopping_lists_family_owner_idx` ON `shopping_lists` (`family_id`,`owner_id`);