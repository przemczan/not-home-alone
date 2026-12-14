CREATE TABLE `free_space_alerts` (
	`family_id` text PRIMARY KEY NOT NULL,
	`twice_reserve_fired_at` integer,
	`reserve_fired_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
