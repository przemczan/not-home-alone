CREATE TABLE `shopping_favourites` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`name_key` text NOT NULL,
	`name` text NOT NULL,
	`starred_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shopping_favourites_family_name_key_unique` ON `shopping_favourites` (`family_id`,`name_key`);--> statement-breakpoint
CREATE TABLE `shopping_history` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`name_key` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`unit` text,
	`last_quantity_thousandths` integer NOT NULL,
	`times_bought` integer NOT NULL,
	`last_bought_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "shopping_history_times_bought_check" CHECK("shopping_history"."times_bought" >= 1),
	CONSTRAINT "shopping_history_quantity_check" CHECK("shopping_history"."last_quantity_thousandths" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shopping_history_family_name_key_unique` ON `shopping_history` (`family_id`,`name_key`);--> statement-breakpoint
CREATE INDEX `shopping_history_family_last_bought_idx` ON `shopping_history` (`family_id`,`last_bought_at`);--> statement-breakpoint
ALTER TABLE `shopping_items` ADD `counted_in_history` integer DEFAULT false NOT NULL;