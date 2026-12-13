PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_setup_links` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`token_hash` blob NOT NULL,
	`purpose` text NOT NULL,
	`member_id` text,
	`created_by` text,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "setup_links_purpose_check" CHECK("__new_setup_links"."purpose" IN ('first-admin', 'member', 'admin-reset')),
	CONSTRAINT "setup_links_member_check" CHECK(("__new_setup_links"."purpose" IN ('member', 'admin-reset')) = ("__new_setup_links"."member_id" IS NOT NULL))
);
--> statement-breakpoint
INSERT INTO `__new_setup_links`("id", "family_id", "token_hash", "purpose", "member_id", "created_by", "expires_at", "used_at") SELECT "id", "family_id", "token_hash", "purpose", "member_id", "created_by", "expires_at", "used_at" FROM `setup_links`;--> statement-breakpoint
DROP TABLE `setup_links`;--> statement-breakpoint
ALTER TABLE `__new_setup_links` RENAME TO `setup_links`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `setup_links_token_hash_unique` ON `setup_links` (`token_hash`);--> statement-breakpoint
CREATE INDEX `setup_links_family_purpose_idx` ON `setup_links` (`family_id`,`purpose`,`member_id`);--> statement-breakpoint
ALTER TABLE `families` ADD `name` text;--> statement-breakpoint
ALTER TABLE `families` ADD `time_zone` text;