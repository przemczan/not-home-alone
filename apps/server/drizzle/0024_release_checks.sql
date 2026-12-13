CREATE TABLE `release_checks` (
	`family_id` text PRIMARY KEY NOT NULL,
	`latest_version` text,
	`latest_url` text,
	`latest_notes` text,
	`latest_published_at` integer,
	`checked_at` integer,
	`failed_at` integer,
	`failure` text,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
