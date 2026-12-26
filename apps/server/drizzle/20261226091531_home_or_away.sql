ALTER TABLE `location_places` ADD `is_home` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `location_places_family_home_idx` ON `location_places` (`family_id`) WHERE "location_places"."is_home" = 1;--> statement-breakpoint
ALTER TABLE `location_sharing` ADD `connections_may_know_when_home` integer DEFAULT false NOT NULL;