CREATE TABLE `member_module_permissions` (
	`family_id` text NOT NULL,
	`member_id` text NOT NULL,
	`module_key` text NOT NULL,
	`permission` text NOT NULL,
	`changed_at` integer NOT NULL,
	`changed_by_member_id` text NOT NULL,
	PRIMARY KEY(`family_id`, `member_id`, `module_key`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "member_module_permissions_permission_check" CHECK("member_module_permissions"."permission" IN ('edit', 'view', 'none'))
);
