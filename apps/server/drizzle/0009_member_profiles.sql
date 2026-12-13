PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_members` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`username` text NOT NULL,
	`display_name` text NOT NULL,
	`role` text NOT NULL,
	`is_admin` integer NOT NULL,
	`password_hash` text,
	`password_change_required` integer DEFAULT false NOT NULL,
	`disabled_at` integer,
	`created_at` integer NOT NULL,
	`email` text,
	`language` text,
	`colour` text NOT NULL,
	`birthday_day` integer,
	`birthday_month` integer,
	`birthday_year` integer,
	`avatar_file_id` text,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`avatar_file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "members_role_check" CHECK("__new_members"."role" IN ('parent', 'child')),
	CONSTRAINT "members_admin_is_parent_check" CHECK("__new_members"."is_admin" = 0 OR "__new_members"."role" = 'parent'),
	CONSTRAINT "members_colour_check" CHECK("__new_members"."colour" IN ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink')),
	CONSTRAINT "members_birthday_check" CHECK(("__new_members"."birthday_day" IS NULL) = ("__new_members"."birthday_month" IS NULL) AND ("__new_members"."birthday_year" IS NULL OR "__new_members"."birthday_day" IS NOT NULL)),
	CONSTRAINT "members_birthday_day_check" CHECK("__new_members"."birthday_day" BETWEEN 1 AND 31),
	CONSTRAINT "members_birthday_month_check" CHECK("__new_members"."birthday_month" BETWEEN 1 AND 12),
	CONSTRAINT "members_birthday_year_check" CHECK("__new_members"."birthday_year" >= 1900)
);
--> statement-breakpoint
-- Hand-edited: the members there are already get the colours in the order they joined, per
-- family, repeating past eight (docs/design-system/decisions/0007-member-colours.md).
INSERT INTO `__new_members`("id", "family_id", "username", "display_name", "role", "is_admin", "password_hash", "password_change_required", "disabled_at", "created_at", "email", "language", "colour", "birthday_day", "birthday_month", "birthday_year", "avatar_file_id") SELECT "id", "family_id", "username", "display_name", "role", "is_admin", "password_hash", "password_change_required", "disabled_at", "created_at", NULL, NULL, CASE (ROW_NUMBER() OVER (PARTITION BY "family_id" ORDER BY "created_at", "id") - 1) % 8 WHEN 0 THEN 'red' WHEN 1 THEN 'orange' WHEN 2 THEN 'yellow' WHEN 3 THEN 'green' WHEN 4 THEN 'teal' WHEN 5 THEN 'blue' WHEN 6 THEN 'violet' ELSE 'pink' END, NULL, NULL, NULL, NULL FROM `members`;--> statement-breakpoint
DROP TABLE `members`;--> statement-breakpoint
ALTER TABLE `__new_members` RENAME TO `members`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `members_username_unique` ON `members` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `members_email_unique` ON `members` (`email`);--> statement-breakpoint
CREATE INDEX `members_family_idx` ON `members` (`family_id`,`created_at`);