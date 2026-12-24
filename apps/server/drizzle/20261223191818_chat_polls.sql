CREATE TABLE `chat_poll_options` (
	`id` text PRIMARY KEY NOT NULL,
	`family_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`message_id` text NOT NULL,
	`position` integer NOT NULL,
	`value` text NOT NULL,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`conversation_id`) REFERENCES `chat_conversations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`message_id`) REFERENCES `chat_polls`(`message_id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_poll_options_message_position_idx` ON `chat_poll_options` (`message_id`,`position`);--> statement-breakpoint
CREATE INDEX `chat_poll_options_family_message_idx` ON `chat_poll_options` (`family_id`,`message_id`);--> statement-breakpoint
CREATE TABLE `chat_poll_votes` (
	`family_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`message_id` text NOT NULL,
	`option_id` text NOT NULL,
	`member_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`option_id`, `member_id`),
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`conversation_id`) REFERENCES `chat_conversations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`message_id`) REFERENCES `chat_polls`(`message_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`option_id`) REFERENCES `chat_poll_options`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `chat_poll_votes_family_message_idx` ON `chat_poll_votes` (`family_id`,`message_id`);--> statement-breakpoint
CREATE TABLE `chat_polls` (
	`family_id` text NOT NULL,
	`conversation_id` text NOT NULL,
	`message_id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`several` integer NOT NULL,
	`closed_by` text,
	`closed_at` integer,
	FOREIGN KEY (`family_id`) REFERENCES `families`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`conversation_id`) REFERENCES `chat_conversations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`message_id`) REFERENCES `chat_messages`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`closed_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "chat_polls_kind_check" CHECK("chat_polls"."kind" IN ('text', 'days', 'days-with-times')),
	CONSTRAINT "chat_polls_closed_check" CHECK(("chat_polls"."closed_at" IS NULL) = ("chat_polls"."closed_by" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `chat_polls_family_message_idx` ON `chat_polls` (`family_id`,`message_id`);