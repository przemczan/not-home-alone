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
	`pending_email` text,
	`language` text,
	`time_zone` text,
	`webauthn_user_id` blob,
	`colour` text NOT NULL,
	`custom_colour` text,
	`birthday_day` integer,
	`birthday_month` integer,
	`birthday_year` integer,
	`avatar_file_id` text,
	`removed_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`avatar_file_id`) REFERENCES `files`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "members_role_check" CHECK("__new_members"."role" IN ('parent', 'child')),
	CONSTRAINT "members_admin_is_parent_check" CHECK("__new_members"."is_admin" = 0 OR "__new_members"."role" = 'parent'),
	CONSTRAINT "members_colour_check" CHECK("__new_members"."colour" IN ('red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink')),
	CONSTRAINT "members_custom_colour_check" CHECK("__new_members"."custom_colour" IS NULL OR (length("__new_members"."custom_colour") = 7 AND "__new_members"."custom_colour" GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]')),
	CONSTRAINT "members_birthday_check" CHECK(("__new_members"."birthday_day" IS NULL) = ("__new_members"."birthday_month" IS NULL) AND ("__new_members"."birthday_year" IS NULL OR "__new_members"."birthday_day" IS NOT NULL)),
	CONSTRAINT "members_birthday_day_check" CHECK("__new_members"."birthday_day" BETWEEN 1 AND 31),
	CONSTRAINT "members_birthday_month_check" CHECK("__new_members"."birthday_month" BETWEEN 1 AND 12),
	CONSTRAINT "members_birthday_year_check" CHECK("__new_members"."birthday_year" >= 1900)
);
--> statement-breakpoint
-- Hand-edited: the members there are already keep their colour and have no custom colour yet.
INSERT INTO `__new_members`("id", "family_id", "username", "display_name", "role", "is_admin", "password_hash", "password_change_required", "disabled_at", "created_at", "email", "pending_email", "language", "time_zone", "webauthn_user_id", "colour", "custom_colour", "birthday_day", "birthday_month", "birthday_year", "avatar_file_id", "removed_at") SELECT "id", "family_id", "username", "display_name", "role", "is_admin", "password_hash", "password_change_required", "disabled_at", "created_at", "email", "pending_email", "language", "time_zone", "webauthn_user_id", "colour", NULL, "birthday_day", "birthday_month", "birthday_year", "avatar_file_id", "removed_at" FROM `members`;--> statement-breakpoint
DROP TABLE `members`;--> statement-breakpoint
ALTER TABLE `__new_members` RENAME TO `members`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `members_username_unique` ON `members` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `members_email_unique` ON `members` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `members_webauthn_user_id_unique` ON `members` (`webauthn_user_id`);--> statement-breakpoint
CREATE INDEX `members_family_idx` ON `members` (`family_id`,`created_at`);