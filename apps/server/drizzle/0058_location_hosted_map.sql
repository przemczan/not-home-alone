ALTER TABLE `location_settings` ADD `hosted_map_provider` text;--> statement-breakpoint
ALTER TABLE `location_settings` ADD `hosted_map_api_key` text;--> statement-breakpoint
ALTER TABLE `location_settings` ADD `google_maps_in_play_app` integer DEFAULT false NOT NULL;