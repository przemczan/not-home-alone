CREATE TABLE `chat_conversation_members` (
	`family_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`member_id` text NOT NULL,
	`added_by` text NOT NULL,
	`added_at` integer NOT NULL,
	PRIMARY KEY(`conversation_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`conversation_id`) REFERENCES `chat_conversations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`added_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `chat_conversation_members_family_member_idx` ON `chat_conversation_members` (`family_id`,`member_id`);--> statement-breakpoint
CREATE TABLE `chat_conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text,
	`created_by` text,
	`direct_key` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`last_message_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "chat_conversations_kind_check" CHECK("chat_conversations"."kind" IN ('general', 'family-room', 'private-room', 'direct')),
	CONSTRAINT "chat_conversations_name_check" CHECK(("chat_conversations"."kind" IN ('family-room', 'private-room')) = ("chat_conversations"."name" IS NOT NULL) AND ("chat_conversations"."name" IS NULL OR length("chat_conversations"."name") BETWEEN 1 AND 80)),
	CONSTRAINT "chat_conversations_created_by_check" CHECK(("chat_conversations"."kind" = 'general') = ("chat_conversations"."created_by" IS NULL)),
	CONSTRAINT "chat_conversations_direct_key_check" CHECK(("chat_conversations"."kind" = 'direct') = ("chat_conversations"."direct_key" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_conversations_family_general_idx` ON `chat_conversations` (`family_id`) WHERE "chat_conversations"."kind" = 'general';--> statement-breakpoint
CREATE UNIQUE INDEX `chat_conversations_family_direct_key_idx` ON `chat_conversations` (`family_id`,`direct_key`) WHERE "chat_conversations"."direct_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `chat_conversations_family_kind_idx` ON `chat_conversations` (`family_id`,`kind`);--> statement-breakpoint
CREATE TABLE `chat_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`author_id` text NOT NULL,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	`edited_at` integer,
	`deleted_at` integer,
	`deleted_by` text,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`conversation_id`) REFERENCES `chat_conversations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`author_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`deleted_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "chat_messages_deleted_text_check" CHECK("chat_messages"."deleted_at" IS NULL OR "chat_messages"."text" = ''),
	CONSTRAINT "chat_messages_deleted_by_check" CHECK(("chat_messages"."deleted_at" IS NULL) = ("chat_messages"."deleted_by" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `chat_messages_family_conversation_created_idx` ON `chat_messages` (`family_id`,`conversation_id`,`created_at`,`id`);