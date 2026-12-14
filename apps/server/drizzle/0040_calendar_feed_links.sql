CREATE TABLE `calendar_feed_links` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`secret_hash` blob NOT NULL,
	`only_taking_part` integer NOT NULL,
	`created_at` integer NOT NULL,
	`last_fetched_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "calendar_feed_links_secret_hash_check" CHECK(length("calendar_feed_links"."secret_hash") = 32)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `calendar_feed_links_member_id_unique` ON `calendar_feed_links` (`member_id`);--> statement-breakpoint
CREATE INDEX `calendar_feed_links_family_idx` ON `calendar_feed_links` (`family_id`);