CREATE TABLE `made_through` (
	`family_id` text NOT NULL,
	`module_key` text NOT NULL,
	`item_id` text NOT NULL,
	`added_through` text,
	`changed_through` text,
	PRIMARY KEY(`family_id`, `module_key`, `item_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `connection_modules` (
	`family_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`module_key` text NOT NULL,
	`permission` text NOT NULL,
	PRIMARY KEY(`family_id`, `connection_id`, `module_key`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "connection_modules_permission_check" CHECK("connection_modules"."permission" IN ('edit', 'view', 'none'))
);
--> statement-breakpoint
CREATE TABLE `connection_tokens` (
	`token_hash` blob PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`connection_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`connection_id`) REFERENCES `connections`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "connection_tokens_kind_check" CHECK("connection_tokens"."kind" IN ('integration-session', 'assistant-access', 'assistant-refresh'))
);
--> statement-breakpoint
CREATE INDEX `connection_tokens_family_connection_idx` ON `connection_tokens` (`family_id`,`connection_id`);--> statement-breakpoint
CREATE TABLE `connections` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`made_by` text NOT NULL,
	`member_id` text,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	`ended_at` integer,
	`send_notifications` integer DEFAULT false NOT NULL,
	`create_tasks` integer DEFAULT false NOT NULL,
	`know_who_is_home` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`made_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "connections_kind_member_check" CHECK(("connections"."kind" = 'assistant' AND "connections"."member_id" IS NOT NULL) OR ("connections"."kind" = 'integration-session' AND "connections"."member_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `connections_family_member_idx` ON `connections` (`family_id`,`member_id`);