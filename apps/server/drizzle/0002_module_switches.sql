CREATE TABLE `module_switches` (
	`family_id` text NOT NULL,
	`module_key` text NOT NULL,
	`switched_on` integer NOT NULL,
	`changed_at` integer NOT NULL,
	`changed_by_member_id` text NOT NULL,
	PRIMARY KEY(`family_id`, `module_key`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
