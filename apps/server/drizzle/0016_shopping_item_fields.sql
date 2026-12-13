CREATE TABLE `shopping_category_order` (
	`family_id` text PRIMARY KEY NOT NULL,
	`categories` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_shopping_items` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`list_id` text NOT NULL,
	`name` text NOT NULL,
	`quantity_thousandths` integer DEFAULT 1000 NOT NULL,
	`unit` text,
	`category` text DEFAULT 'other' NOT NULL,
	`note` text,
	`added_by` text NOT NULL,
	`added_at` integer NOT NULL,
	`bought_by` text,
	`bought_at` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`list_id`) REFERENCES `shopping_lists`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`added_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`bought_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "shopping_items_bought_check" CHECK(("__new_shopping_items"."bought_by" IS NULL) = ("__new_shopping_items"."bought_at" IS NULL)),
	CONSTRAINT "shopping_items_quantity_check" CHECK("__new_shopping_items"."quantity_thousandths" > 0)
);
--> statement-breakpoint
-- Hand-edited: the items there are already take the defaults, quantity 1 with no unit, category
-- `other` and no note, as a new item does.
INSERT INTO `__new_shopping_items`("id", "family_id", "list_id", "name", "quantity_thousandths", "unit", "category", "note", "added_by", "added_at", "bought_by", "bought_at", "updated_at") SELECT "id", "family_id", "list_id", "name", 1000, NULL, 'other', NULL, "added_by", "added_at", "bought_by", "bought_at", "updated_at" FROM `shopping_items`;--> statement-breakpoint
DROP TABLE `shopping_items`;--> statement-breakpoint
ALTER TABLE `__new_shopping_items` RENAME TO `shopping_items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `shopping_items_family_list_idx` ON `shopping_items` (`family_id`,`list_id`);