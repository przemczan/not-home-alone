CREATE TABLE `member_bars` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`module_keys` text NOT NULL,
	`changed_at` integer NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
