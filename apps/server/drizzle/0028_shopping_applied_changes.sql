CREATE TABLE `shopping_applied_changes` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`change_id` text NOT NULL,
	`applied_at` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `change_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `shopping_applied_changes_family_applied_idx` ON `shopping_applied_changes` (`family_id`,`applied_at`);